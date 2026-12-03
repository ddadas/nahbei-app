'use strict';
/**
 * Gedächtnis-Extraktion: nach jedem Nutzer-Turn fasst ein kleiner LLM-Call
 * die letzten Nachrichten zu strukturiertem Gedächtnis zusammen. Gespeichert
 * wird NUR, was SIE selbst gesagt hat.
 * Modell: claude-haiku-5-5 (günstig, laut LLM-Report für Zusammenfassungen
 * vorgesehen); fällt der Call aus, bleibt das bisherige Gedächtnis bestehen.
 */
const { env } = require('./config');
const { callClaude } = require('./anthropic');
const { buildExtractPrompt } = require('./prompts');

const EMPTY_MEMORY = {
  name: null, drinks: null, today_best: null, facts: [], open_threads: [],
  ort: null, bundesland: null, zeitzone: null,
};

function normalizeMemory(raw) {
  const m = { ...EMPTY_MEMORY };
  if (!raw || typeof raw !== 'object') return m;
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 5) : []);
  m.name = str(raw.name);
  m.drinks = str(raw.drinks);
  m.today_best = str(raw.today_best);
  m.facts = list(raw.facts);
  m.open_threads = list(raw.open_threads).slice(0, 3);
  m.ort = str(raw.ort);
  const st = str(raw.bundesland);
  m.bundesland = st && /^[A-Z]{2}$/.test(st) ? st : null;
  m.zeitzone = str(raw.zeitzone);
  return m;
}

// Führt alte und neue Fakten zusammen: Neue Angaben gewinnen, fehlende
// Angaben bleiben aus dem bisherigen Gedächtnis bestehen (die Extraktion
// sieht nur die letzten 12 Nachrichten — ohne Merge würde alles Ältere
// bei jeder Extraktion verloren gehen). Fakten werden vereinigt, neue zuerst.
// Ausnahme: Sagt sie „vergiss das" o. Ä., gilt die LLM-Antwort als Ganzes
// (der Extraktions-Prompt weist den LLM dann an, den Fakt zu entfernen).
// Offene Fragen ersetzt der Extraktor als Ganzes: Was sie inzwischen
// beantwortet hat, führt er nicht mehr auf — ein Vereinigen würde
// beantwortete Fragen für immer im Panel lassen.
function mergeMemory(oldMem, newMem) {
  const old = oldMem || { ...EMPTY_MEMORY };
  const m = { ...EMPTY_MEMORY };
  const scalar = (k) => (newMem[k] != null ? newMem[k] : old[k]);
  m.name = scalar('name');
  m.drinks = scalar('drinks');
  m.today_best = scalar('today_best');
  m.ort = scalar('ort');
  m.bundesland = scalar('bundesland');
  m.zeitzone = scalar('zeitzone');
  const union = (a, b, cap) => {
    const seen = new Set();
    const out = [];
    for (const v of [...(a || []), ...(b || [])]) {
      const s = String(v).trim();
      if (!s) continue;
      const key = s.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s);
      if (out.length >= cap) break;
    }
    return out;
  };
  // Neue Fakten zuerst: sonst verdrängen alte Fakten neue, sobald 5 erreicht sind.
  m.facts = union(newMem.facts, old.facts, 5);
  // Der Extraktor führt nur noch offene Fragen auf (beantwortete streicht er).
  m.open_threads = union(newMem.open_threads, [], 3);
  return m;
}

// Führt die Extraktion aus; wirft nie (Fehler -> altes Gedächtnis bleibt).
async function extractMemory(previousMemory, recentTurns) {
  const prompt = buildExtractPrompt(previousMemory, recentTurns);
  // „Vergiss das" gilt nur, wenn SIE es sagt — nicht, wenn der Charakter
  // (oder seine Standardtexte) „vergessen" erwähnen („Ich vergesse nie …").
  const userText = (recentTurns || []).filter((m) => m.role === 'user').map((m) => m.content).join('\n');
  const forgetRequested = /vergiss|vergiß|lösch|streich/i.test(userText);
  const parse = (text) => {
    const jsonStart = text.indexOf('{');
    const jsonEnd = text.lastIndexOf('}');
    if (jsonStart < 0 || jsonEnd <= jsonStart) return null;
    return normalizeMemory(JSON.parse(text.slice(jsonStart, jsonEnd + 1)));
  };
  const apply = (parsed) => {
    if (!parsed) return previousMemory || { ...EMPTY_MEMORY };
    return forgetRequested ? parsed : mergeMemory(previousMemory, parsed);
  };
  try {
    const { text } = await callClaude({
      system: 'Du bist ein Gedächtnis-Extraktor. Antworte nur mit JSON.',
      messages: [{ role: 'user', content: prompt }],
      model: env.llmExtractModel,
      maxTokens: 400,
    });
    return apply(parse(text));
  } catch (err) {
    // Fallback: denselben Extraktions-Call mit dem Hauptmodell versuchen.
    try {
      const { text } = await callClaude({
        system: 'Du bist ein Gedächtnis-Extraktor. Antworte nur mit JSON.',
        messages: [{ role: 'user', content: prompt }],
        model: env.llmModel,
        maxTokens: 400,
      });
      return apply(parse(text));
    } catch {
      return previousMemory || { ...EMPTY_MEMORY };
    }
  }
}

// Lesbare Fassung für das Memory-Panel („Was er sich merkt").
function memoryItems(memory) {
  if (!memory) return [];
  const items = [];
  if (memory.name) items.push({ label: 'Name', value: memory.name });
  if (memory.drinks) items.push({ label: 'Trinkt', value: memory.drinks });
  if (memory.today_best) items.push({ label: 'Schönster Moment', value: memory.today_best });
  for (const f of memory.facts || []) items.push({ label: 'Merkt sich', value: f });
  for (const t of memory.open_threads || []) items.push({ label: 'Offen', value: t });
  return items;
}

module.exports = { EMPTY_MEMORY, normalizeMemory, mergeMemory, extractMemory, memoryItems };
