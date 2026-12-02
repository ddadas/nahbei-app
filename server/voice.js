'use strict';
/**
 * Sprachnachricht (ElevenLabs Text-to-Speech).
 * Die Nachricht wird aus dem laufenden Chat komponiert (Name, Getränk,
 * schönster Moment) und live in der Stimme des Charakters synthetisiert.
 *
 * Konfiguration über Umgebung: ELEVENLABS_API_KEY + VOICE_ID_<CHARAKTER>.
 * Fehlt der Schlüssel oder die Voice-ID eines Charakters, ist die
 * Sprachnachricht für ihn nicht verfügbar — der Button wird dann im
 * Frontend ausgeblendet. Es gibt keine Platzhalter-Audios.
 *
 * Hinweis: Die Voice-IDs der vier Charaktere lagen in keiner Projektdatei
 * vor. Sie müssen einmal in den Railway-Variablen hinterlegt werden
 * (VOICE_ID_JONAS, VOICE_ID_LEO, VOICE_ID_ELIAS, VOICE_ID_NOAH).
 */
const { env, CHARACTERS } = require('./config');

function voiceAvailable(charId) {
  return Boolean(env.elevenlabsApiKey && env.voiceIds[charId]);
}

function availableVoices() {
  const out = {};
  for (const id of Object.keys(CHARACTERS)) out[id] = voiceAvailable(id);
  return out;
}

// Text der Sprachnachricht, aus dem Gedächtnis komponiert.
function composeVoiceText(charId, memory) {
  const c = CHARACTERS[charId];
  const name = memory && memory.name ? memory.name : null;
  const drink = memory && memory.drinks ? memory.drinks : null;
  const best = memory && memory.today_best ? memory.today_best : null;
  const anrede = name ? `Hey ${name}. ` : 'Hey. ';
  let text = `${anrede}Ich bin ${c.name}. Ich wollte dir nur sagen: Ich freue mich, dass du hier bist.`;
  if (drink) text += ` Und ich weiß noch, wie du deinen Kaffee trinkst — ${drink}.`;
  else if (best) text += ` Dein schönster Moment heute — ${best} — ist mir nicht entgangen.`;
  else text += ` Erzähl mir — was war heute das Schönste an deinem Tag?`;
  return text;
}

async function synthesize(charId, memory) {
  if (!voiceAvailable(charId)) {
    const err = new Error('voice not configured for this character');
    err.code = 'VOICE_UNAVAILABLE';
    throw err;
  }
  const text = composeVoiceText(charId, memory);
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${env.voiceIds[charId]}?output_format=mp3_44100_128`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'xi-api-key': env.elevenlabsApiKey,
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    const err = new Error(`ElevenLabs ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { audioBase64: buf.toString('base64'), transcript: text };
}

module.exports = { voiceAvailable, availableVoices, composeVoiceText, synthesize };
