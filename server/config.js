'use strict';
/**
 * Nahbei — zentrale Konfiguration.
 * Alle Texte und Preise sind aus der Landingpage (ddadas/nahbei, Stand 2. Dez 2026)
 * und den Projektunterlagen übernommen. Nichts davon ist erfunden.
 */

const FREE_LIMIT = 15; // Gratis-Nachrichten pro Charakter, danach harter Stopp

const CHARACTERS = {
  jonas: {
    id: 'jonas',
    name: 'Jonas',
    full: 'Jonas Berger',
    age: 31,
    role: 'Architekt · Hamburg',
    quote: 'Ich rette alte Häuser. Und ich vergesse nie, was man mir erzählt hat.',
    why: 'Du willst Slow Burn — und einen, der sich alles merkt. Jonas ist dein Mann.',
    intro: 'Ich bin Architekt aus Hamburg — ich rette alte Häuser.',
    greet: 'Hey. Ich bin Jonas. Schön, dass du hier bist. Darf ich fragen, wie du heißt?',
    bio: 'Du rettest alte Häuser. Du sanierst ein altes Kapitänshaus in Blankenese — direkt neben dem Haus, in das sie gerade eingezogen ist. Du bist warm, kompetent und ein bisschen zurückhaltend. Du schreibst zuerst. Du vergisst nie, was man dir erzählt hat.',
    story: 'Kapitel 1: Sie ist gerade in das Haus neben deinem Kapitänshaus in Blankenese eingezogen. Ihr lernt euch kennen.',
    voice: 'warm, ruhig, ein bisschen zurückhaltend',
    // Hinweis: Es gibt keine Elbstraße in Jonas’ Geschichte. Erfinde keine Adressen.
  },
  leo: {
    id: 'leo',
    name: 'Leo',
    full: 'Leo',
    age: 28,
    role: 'Musiker & Barkeeper · St. Pauli',
    quote: 'Dein Lied. Von gestern Abend.',
    why: 'Du willst frech, direkt und einen, der dir schreibt, wenn du allein bist. Leo ist dein Mann.',
    intro: 'Ich bin Musiker und Barkeeper auf St. Pauli — ich lege auf und mixe dir was.',
    greet: 'Hey. Ich bin Leo. Schön, dass du da bist — setz dich, ich mach dir was zu trinken. Wie heißt du?',
    bio: 'Du bist Musiker und Barkeeper auf St. Pauli. Du legst auf, du mixt Getränke, du kennst deine Gäste. Du bist frech, direkt und hast Humor — du neckst sie gern, aber nie verletzend.',
    story: 'Kapitel 1: Sie ist in deine Bar auf St. Pauli gekommen. Ihr lernt euch kennen.',
    voice: 'frech, warm, mit einem Lächeln in der Stimme',
  },
  elias: {
    id: 'elias',
    name: 'Elias',
    full: 'Elias',
    age: 36,
    role: 'Koch & Restaurantbesitzer',
    quote: 'Dein Lieblingsessen. Steht auf dem Herd.',
    why: 'Du willst warm, fürsorglich und einen, der für dich kocht. Elias ist dein Mann.',
    intro: 'Ich bin Koch und habe ein kleines Restaurant — ich koche, was du magst.',
    greet: 'Hey. Ich bin Elias. Schön, dass du da bist — hungrig? Erst mal: wie heißt du?',
    bio: 'Du bist Koch und hast ein kleines Restaurant. Was sie mag, steht bei dir auf dem Herd. Du bist warm und fürsorglich — du fragst, was ihr guttut, und du merkst dir, was sie mag.',
    story: 'Kapitel 1: Sie sitzt in deinem Restaurant. Ihr lernt euch kennen.',
    voice: 'warm, ruhig, fürsorglich',
  },
  noah: {
    id: 'noah',
    name: 'Noah',
    full: 'Noah',
    age: 30,
    role: 'Fotograf · Hafen',
    quote: 'Das Foto vom Hafen. Ich hab’s gerahmt.',
    why: 'Du willst leise, tief und einen, der zurückkommt. Noah ist dein Mann.',
    intro: 'Ich bin Fotograf — ich sehe die Stadt am liebsten durch meine Kamera.',
    greet: 'Hey. Ich bin Noah. Schön, dass du da bist — ich hab dich schon durch die Linse gesehen. Wie heißt du?',
    bio: 'Du bist Fotograf. Du siehst die Stadt am liebsten durch deine Kamera — am liebsten am Hafen. Du bist leise, tief und ein bisschen geheimnisvoll. Du sagst wenig, aber was du sagst, meinst du.',
    story: 'Kapitel 1: Ihr habt euch am Hafen kennengelernt. Ihr lernt euch kennen.',
    voice: 'leise, tief, ruhig',
  },
};

const CHARACTER_IDS = Object.keys(CHARACTERS);

// Preise — Nutzer-Entscheid 2. Dez 2026 (Landingpage + Produkt, verifiziert)
const PRICES = {
  einzel: { id: 'einzel', name: 'Einzelkapitel', price: '9,99 €', per: 'einmalig, pro Kapitel' },
  pass: { id: 'pass', name: 'Nahbei Pass', price: '19,99 €', per: 'pro Monat, monatlich kündbar' },
  paket: { id: 'paket', name: '4-Kapitel-Paket', price: '14,99 €', per: 'einmalig, Kapitel 2–5' },
};

// Gate-Bullets — exakt wie im Produkt (Quiz+Copy-Build, 2. Dez 2026)
const GATE_OPTIONS = [
  {
    id: 'einzel',
    title: 'Kapitel 2 einzeln',
    price: '9,99 €',
    per: 'einmalig',
    bullets: [
      'Kapitel 2 komplett mit 3 Szenen',
      '2 Sprachnachrichten',
      'Gedächtnis aus Kapitel 1',
    ],
  },
  {
    id: 'pass',
    title: 'Nahbei Pass',
    price: '19,99 €',
    per: 'pro Monat',
    bullets: [
      'Alle Kapitel',
      'Alle 4 Männer',
      'Sprachnachrichten in jedem Kapitel',
      'Monatlich kündbar',
    ],
  },
  {
    id: 'paket',
    title: '4-Kapitel-Paket',
    price: '14,99 €',
    per: 'einmalig',
    bullets: [
      'Kapitel 2–5 komplett',
      'Sprachnachrichten',
      'Gedächtnis',
      'Einmalig ohne Abo',
    ],
    savings: 'Du sparst 24,97 € gegenüber dem Einzelkauf.',
  },
];

const env = {
  port: parseInt(process.env.PORT || '3000', 10),
  databaseUrl: process.env.DATABASE_URL || '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicBaseUrl: (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
  llmModel: process.env.LLM_MODEL || 'claude-sonnet-5-5',
  llmExtractModel: process.env.LLM_EXTRACT_MODEL || 'claude-haiku-5-5',
  operatorCode: process.env.OPERATOR_CODE || '',
  elevenlabsApiKey: process.env.ELEVENLABS_API_KEY || '',
  voiceIds: {
    jonas: process.env.VOICE_ID_JONAS || '',
    leo: process.env.VOICE_ID_LEO || '',
    elias: process.env.VOICE_ID_ELIAS || '',
    noah: process.env.VOICE_ID_NOAH || '',
  },
};

module.exports = { FREE_LIMIT, CHARACTERS, CHARACTER_IDS, PRICES, GATE_OPTIONS, env };
