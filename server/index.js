'use strict';
/**
 * Nahbei — öffentlicher Chat-Server.
 *
 * Ablauf (Nutzer-Entscheid 2. Dez 2026):
 * - Sie wählt einen von vier Männern, chattet gratis.
 * - Nach 15 Gratis-Nachrichten: HARTER STOPP, serverseitig erzwungen.
 *   Ab Nachricht 16 gibt es keine Antwort und keinen LLM-Aufruf mehr —
 *   auch nicht nach der Wartelisten-Anmeldung (keine API-Kosten nach 15).
 * - Dann wählt sie zuerst ihre Option (Einzel 9,99 € / Pass 19,99 €/Monat /
 *   Paket 14,99 €, Klick wird für die Statistik gezählt).
 * - Danach fragt das Formular nur nach der E-Mail (+ optionaler Vorname),
 *   gewählte Option wird gespeichert — der Hinweis „Bezahlen kannst du
 *   noch nicht" kommt erst NACH der E-Mail-Angabe, auf der Endkarte
 *   „Kapitel 1 ist zu Ende — du bist auf der Warteliste", ohne Eingabefeld.
 *   (Nutzer-Entscheid 3. Dez 2026: Hinweis vorher schreckt ab, bevor sie
 *   ihre E-Mail hinterlässt.)
 * - Es gibt (noch) keine Bezahlseite / keinen Checkout.
 */
const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const { env, CHARACTERS, CHARACTER_IDS, FREE_LIMIT, GATE_OPTIONS, PRICES } = require('./config');
const { Db } = require('./db');
const { buildSystemPrompt } = require('./prompts');
const { callClaudeWithRetry } = require('./anthropic');
const { EMPTY_MEMORY, normalizeMemory, extractMemory, memoryItems } = require('./memory');
const { buildTimeContextBlock, nowInTimeZone } = require('./timecontext');
const voice = require('./voice');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

const db = new Db();

// ---- Helfer ----

function getVisitorId(req, res) {
  let id = req.cookies && req.cookies.nahbei_v;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    id = crypto.randomUUID();
    res.cookie('nahbei_v', id, {
      httpOnly: true, sameSite: 'lax', maxAge: 365 * 24 * 3600 * 1000, path: '/',
    });
  }
  return id;
}

// express.json() läuft vor dieser Middleware; Cookies manuell parsen (kein extra Paket).
app.use((req, res, next) => {
  const header = req.headers.cookie || '';
  req.cookies = {};
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k) req.cookies[k] = decodeURIComponent(v.join('='));
  }
  next();
});

function validCharacter(c) {
  return typeof c === 'string' && CHARACTER_IDS.includes(c);
}

function parseMemory(session) {
  try {
    return normalizeMemory(JSON.parse(session.memory_json || '{}'));
  } catch {
    return { ...EMPTY_MEMORY };
  }
}

function publicSessionState(session, messages) {
  const memory = parseMemory(session);
  const tc = buildTimeContextBlock(memory);
  return {
    character: session.character,
    sessionId: session.id,
    visitorLabel: `Besucherin #${session.id}`,
    userTurns: session.user_turns,
    freeLimit: FREE_LIMIT,
    chapterDone: Boolean(session.chapter_done),
    gateChoice: session.gate_choice || null,
    waitlisted: Boolean(session.waitlisted),
    messages: messages.map((m) => ({ role: m.role, content: m.content, at: m.created_at })),
    memory: memoryItems(memory),
    memoryRaw: memory,
    timeContext: {
      dateStr: tc.now.dateStr,
      timeStr: tc.now.timeStr,
      dayPart: tc.now.dayPart,
      timeZone: tc.now.timeZone,
      ort: memory.ort || null,
      bundesland: memory.bundesland || null,
      todayHoliday: tc.todayHoliday || null,
      tomorrowHoliday: tc.tomorrowHoliday || null,
    },
    voiceAvailable: voice.voiceAvailable(session.character),
  };
}

// Einfaches In-Memory-Rate-Limit (pro IP).
const rateBuckets = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const key = `${req.path}:${ip}`;
    let b = rateBuckets.get(key);
    if (!b || now > b.resetAt) { b = { count: 0, resetAt: now + windowMs }; rateBuckets.set(key, b); }
    b.count += 1;
    if (b.count > max) return res.status(429).json({ error: 'too_many_requests' });
    return next();
  };
}

// Operator-Authentifizierung (Timing-sicher). Ohne OPERATOR_CODE ist der
// Betreiber-Bereich deaktiviert.
function operatorAuth(req, res, next) {
  if (!env.operatorCode) {
    return res.status(503).json({ error: 'operator_disabled', message: 'Betreiber-Bereich ist nicht eingerichtet (OPERATOR_CODE fehlt).' });
  }
  const given = req.headers['x-operator-code'] || req.query.code || '';
  const a = Buffer.from(String(given));
  const b = Buffer.from(env.operatorCode);
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) return res.status(403).json({ error: 'forbidden' });
  return next();
}

// ---- Öffentliche Meta-Endpunkte ----

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.get('/api/config', (req, res) => {
  res.json({
    characters: CHARACTER_IDS.map((id) => {
      const c = CHARACTERS[id];
      return { id, name: c.name, full: c.full, age: c.age, role: c.role, quote: c.quote, why: c.why, intro: c.intro, greet: c.greet };
    }),
    prices: PRICES,
    gateOptions: GATE_OPTIONS,
    freeLimit: FREE_LIMIT,
    voices: voice.availableVoices(),
  });
});

// ---- Chat ----

app.post('/api/session', async (req, res) => {
  try {
    const { character } = req.body || {};
    if (!validCharacter(character)) return res.status(400).json({ error: 'invalid_character' });
    const visitorId = getVisitorId(req, res);
    const { session, created } = await db.getOrCreateSession(visitorId, character);
    if (created) {
      await db.addMessage(session.id, 'assistant', CHARACTERS[character].greet);
    }
    const messages = await db.listMessages(session.id);
    const fresh = await db.getSessionById(session.id);
    return res.json(publicSessionState(fresh, messages));
  } catch (err) {
    console.error('session error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

app.get('/api/state', async (req, res) => {
  try {
    const { character } = req.query;
    if (!validCharacter(character)) return res.status(400).json({ error: 'invalid_character' });
    const visitorId = getVisitorId(req, res);
    const session = await db.getSession(visitorId, character);
    if (!session) return res.json({ character, sessionId: null, userTurns: 0, freeLimit: FREE_LIMIT, chapterDone: false, gateChoice: null, waitlisted: false, messages: [], memory: [], memoryRaw: { ...EMPTY_MEMORY }, timeContext: null, voiceAvailable: voice.voiceAvailable(character) });
    const messages = await db.listMessages(session.id);
    return res.json(publicSessionState(session, messages));
  } catch (err) {
    console.error('state error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

const extracting = new Set();

app.post('/api/chat', rateLimit(60, 10 * 60 * 1000), async (req, res) => {
  try {
    const { character, message } = req.body || {};
    if (!validCharacter(character)) return res.status(400).json({ error: 'invalid_character' });
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      return res.status(400).json({ error: 'invalid_message' });
    }
    const text = message.trim();
    const visitorId = getVisitorId(req, res);
    const { session, created } = await db.getOrCreateSession(visitorId, character);
    if (created) {
      await db.addMessage(session.id, 'assistant', CHARACTERS[character].greet);
    }
    const fresh = await db.getSessionById(session.id);

    // HARTER STOPP: ab Nachricht 16 keine Antwort, kein LLM-Aufruf —
    // auch nicht nach Wartelisten-Anmeldung. Keine API-Kosten nach 15.
    if (fresh.user_turns >= FREE_LIMIT) {
      if (!fresh.chapter_done) await db.setChapterDone(session.id);
      return res.json({ blocked: true, chapterDone: true, userTurns: fresh.user_turns, freeLimit: FREE_LIMIT });
    }

    await db.addMessage(session.id, 'user', text);
    const userTurns = fresh.user_turns + 1;
    await db.setUserTurns(session.id, userTurns);

    const memory = parseMemory(fresh);
    const tc = buildTimeContextBlock(memory);
    const system = buildSystemPrompt(character, memory, tc.block);
    const history = await db.listMessages(session.id);
    const apiMessages = history.map((m) => ({ role: m.role, content: m.content }));

    let reply;
    try {
      const result = await callClaudeWithRetry({ system, messages: apiMessages });
      reply = result.text.trim();
    } catch (err) {
      console.error('llm error', err.message);
      return res.status(502).json({ error: 'llm_unavailable', userTurns, freeLimit: FREE_LIMIT });
    }
    if (!reply) {
      return res.status(502).json({ error: 'llm_empty', userTurns, freeLimit: FREE_LIMIT });
    }

    await db.addMessage(session.id, 'assistant', reply);
    let chapterDone = false;
    if (userTurns >= FREE_LIMIT) {
      await db.setChapterDone(session.id);
      chapterDone = true;
    }

    // Gedächtnis-Extraktion nach jedem Nutzer-Turn — sie ist das
    // Kernversprechen („Er merkt sich alles"). Sie wird abgewartet, damit
    // das Panel in der Antwort schon aktuell ist (vorher: nur jeder 5.
    // Turn, im Hintergrund, Panel bis zu 5 Turns veraltet).
    if (!extracting.has(session.id)) {
      extracting.add(session.id);
      try {
        const recent = (await db.listMessages(session.id)).slice(-12)
          .map((m) => ({ role: m.role, content: m.content }));
        const updated = await extractMemory(memory, recent);
        await db.updateMemory(session.id, updated);
      } catch (e) {
        console.error('memory extract error', e.message);
      } finally {
        extracting.delete(session.id);
      }
    }

    const done = await db.getSessionById(session.id);
    const messages = await db.listMessages(session.id);
    return res.json({ ...publicSessionState(done, messages), reply, chapterDone });
  } catch (err) {
    console.error('chat error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

// ---- Tor (Option wählen) + Warteliste ----

app.post('/api/gate', async (req, res) => {
  try {
    const { character, choice } = req.body || {};
    if (!validCharacter(character)) return res.status(400).json({ error: 'invalid_character' });
    if (!['einzel', 'pass', 'paket'].includes(choice)) return res.status(400).json({ error: 'invalid_choice' });
    const visitorId = getVisitorId(req, res);
    const session = await db.getSession(visitorId, character);
    if (!session) return res.status(404).json({ error: 'no_session' });
    if (session.user_turns < FREE_LIMIT) return res.status(400).json({ error: 'too_early' });
    await db.recordGateClick(session.id, choice);
    await db.setGateChoice(session.id, choice);
    return res.json({ ok: true, choice });
  } catch (err) {
    console.error('gate error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

app.post('/api/waitlist', rateLimit(10, 10 * 60 * 1000), async (req, res) => {
  try {
    const { character, email, vorname } = req.body || {};
    if (!validCharacter(character)) return res.status(400).json({ error: 'invalid_character' });
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      return res.status(400).json({ error: 'invalid_email' });
    }
    if (vorname !== undefined && (typeof vorname !== 'string' || vorname.length > 50)) {
      return res.status(400).json({ error: 'invalid_vorname' });
    }
    const visitorId = getVisitorId(req, res);
    const session = await db.getSession(visitorId, character);
    if (!session) return res.status(404).json({ error: 'no_session' });
    if (!session.gate_choice) return res.status(400).json({ error: 'choose_option_first' });
    if (session.waitlisted) return res.json({ ok: true, already: true, choice: session.gate_choice });
    await db.addWaitlist(session.id, email.trim(), (vorname || '').trim(), session.gate_choice);
    await db.setWaitlisted(session.id);
    return res.json({ ok: true, choice: session.gate_choice });
  } catch (err) {
    console.error('waitlist error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

// ---- Sprachnachricht ----

app.post('/api/voicenote', async (req, res) => {
  try {
    const { character } = req.body || {};
    if (!validCharacter(character)) return res.status(400).json({ error: 'invalid_character' });
    if (!voice.voiceAvailable(character)) {
      return res.json({ available: false });
    }
    const visitorId = getVisitorId(req, res);
    const session = await db.getSession(visitorId, character);
    const memory = session ? parseMemory(session) : { ...EMPTY_MEMORY };
    try {
      const result = await voice.synthesize(character, memory);
      return res.json({ available: true, audioBase64: result.audioBase64, transcript: result.transcript });
    } catch (err) {
      console.error('voice error', err.message);
      return res.status(502).json({ error: 'voice_unavailable' });
    }
  } catch (err) {
    console.error('voicenote error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

// ---- Betreiber (Admin) ----

app.get('/betreiber', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'betreiber.html'));
});

app.get('/api/stats', operatorAuth, async (req, res) => {
  try {
    return res.json(await db.getStats());
  } catch (err) {
    console.error('stats error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

app.get('/api/admin/sessions', operatorAuth, async (req, res) => {
  try {
    const { character, status, search } = req.query;
    const limit = Math.min(parseInt(req.query.limit || '50', 10) || 50, 200);
    const offset = parseInt(req.query.offset || '0', 10) || 0;
    const { rows, total } = await db.listSessions({
      character: validCharacter(character) ? character : undefined,
      status: typeof status === 'string' ? status : undefined,
      search: typeof search === 'string' ? search : undefined,
      limit, offset,
    });
    return res.json({
      total,
      sessions: rows.map((s) => ({
        id: s.id,
        label: `Besucherin #${s.id}`,
        character: s.character,
        createdAt: s.created_at,
        updatedAt: s.updated_at,
        userTurns: s.user_turns,
        chapterDone: Boolean(s.chapter_done),
        gateChoice: s.gate_choice,
        waitlisted: Boolean(s.waitlisted),
        reviewStatus: s.review_status,
        reviewNote: s.review_note,
      })),
    });
  } catch (err) {
    console.error('admin sessions error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

app.get('/api/admin/sessions/:id', operatorAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'invalid_id' });
    const session = await db.getSessionById(id);
    if (!session) return res.status(404).json({ error: 'not_found' });
    const messages = await db.listMessages(id);
    const waitlist = await db.query('SELECT email, vorname, choice, created_at FROM waitlist WHERE session_id = ?', [id]);
    return res.json({
      id: session.id,
      label: `Besucherin #${session.id}`,
      character: session.character,
      createdAt: session.created_at,
      updatedAt: session.updated_at,
      userTurns: session.user_turns,
      chapterDone: Boolean(session.chapter_done),
      gateChoice: session.gate_choice,
      waitlisted: Boolean(session.waitlisted),
      reviewStatus: session.review_status,
      reviewNote: session.review_note,
      memory: memoryItems(parseMemory(session)),
      memoryRaw: parseMemory(session),
      messages: messages.map((m) => ({ role: m.role, content: m.content, at: m.created_at })),
      waitlist: waitlist.rows[0] || null,
    });
  } catch (err) {
    console.error('admin session error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

app.post('/api/admin/sessions/:id/review', operatorAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { status, note } = req.body || {};
    if (!id) return res.status(400).json({ error: 'invalid_id' });
    if (!['geprüft', 'fehler', null, ''].includes(status)) return res.status(400).json({ error: 'invalid_status' });
    if (note !== undefined && (typeof note !== 'string' || note.length > 1000)) return res.status(400).json({ error: 'invalid_note' });
    const session = await db.getSessionById(id);
    if (!session) return res.status(404).json({ error: 'not_found' });
    await db.setReview(id, status || null, note || null);
    return res.json({ ok: true });
  } catch (err) {
    console.error('admin review error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

// ---- Start ----

async function main() {
  if (!env.anthropicApiKey) {
    console.error('FEHLT: ANTHROPIC_API_KEY ist nicht gesetzt. Der Chat kann keine Antworten geben.');
  }
  await db.init();
  app.listen(env.port, () => {
    console.log(`Nahbei läuft auf Port ${env.port} (DB: ${db.type})`);
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { app, db };
