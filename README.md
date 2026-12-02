# Nahbei — eigenständige öffentliche Version

Die interaktive Liebesgeschichte auf Deutsch. Vier Männer, ein Chat pro Mann,
Kapitel 1 gratis (15 Nachrichten), danach Tor + Warteliste. Kein Checkout
(noch) — nach der Options-Wahl kommt der Hinweis „Bezahlen kannst du noch
nicht" und die Wartelisten-Anmeldung.

Diese App ist die öffentliche Version des Produkts, das bisher nur als
Muse-Artefakt (`nahbei-kapitel-1`) lief. Sie wurde aus der Produktspezifikation
neu aufgebaut (gleiches Verhalten, gleiche Texte, gleiche Regeln) und läuft
auf einem eigenen Server — GitHub Pages kann das nicht (nur statische Dateien).

## Stack

- Node 22+ / Express 5, kein Build-Schritt (plain HTML/CSS/JS-Frontend)
- LLM: Claude Sonnet 5.5 (`claude-sonnet-5-5`), max. 250 Tokens pro Antwort,
  **kein `temperature`** (für Sonnet 5.5 deprecated)
- Datenbank: PostgreSQL, wenn `DATABASE_URL` gesetzt ist (Railway-Plugin),
  sonst lokale SQLite-Datei (`nahbei.db`, via `node:sqlite`, keine nativen Module)
- Sprachnachrichten: ElevenLabs (optional; ohne Schlüssel/Voice-IDs deaktiviert)

## Start (lokal, SQLite)

```bash
npm install
cp .env.example .env   # ANTHROPIC_API_KEY + OPERATOR_CODE eintragen
npm start              # http://localhost:3000
```

## Ablauf (Produktregeln, Nutzer-Entscheide 29. Nov – 2. Dez 2026)

- Sie wählt einen von vier Männern (Jonas, Leo, Elias, Noah), jeder mit eigenem
  Chat, eigenem Gedächtnis, eigener Session. Wechsel behält den Fortschritt.
- Jede Antwort endet mit einer Frage oder offenen Schleife (nie derselbe
  Abschluss zweimal); mindestens jede 3. Antwort verrät der Charakter etwas
  Persönliches; Anti-Loop-Regel.
- Gedächtnis („Was er sich merkt") speichert NUR, was SIE selbst erzählt hat;
  jeder Fakt wird höchstens einmal wiedergebracht. „Vergiss das" löscht den Fakt.
- Zeitkontext (Stufe 1+2): Der Server injiziert Wochentag/Datum/Uhrzeit am Ort
  der Besucherin in jede Antwort. Zeitzone/Bundesland fragt der Charakter
  einmal im Chat; gespeichert als `ort`/`bundesland`/`zeitzone`, Fallback
  Europe/Berlin. Feiertage aus einer eingebetteten Tabelle (fixe Daten +
  Oster-Computus), bundeslandgenau, für heute/morgen, plus Advent, Heiligabend,
  Silvester, Valentinstag. Max. 1 Zeit-/Feiertagsbezug pro Antwort. Keine
  IP-Ortung. Sichtbar im Chat-Kopf und im Memory-Panel; erklärt in FAQ und
  Datenschutzerklärung.
- **Harter Stopp nach 15 Gratis-Nachrichten**, serverseitig: Ab Nachricht 16
  gibt es keine Antwort und keinen LLM-Aufruf mehr — auch nicht nach der
  Wartelisten-Anmeldung (keine API-Kosten nach 15).
- Tor: Sie wählt zuerst ihre Option (Klick wird gezählt): Einzelkapitel
  9,99 € / Nahbei Pass 19,99 €/Monat / 4-Kapitel-Paket 14,99 € (spart 24,97 €).
- Dann der Hinweis „Bezahlen kannst du noch nicht" + Wartelisten-Formular
  (E-Mail + optionaler Vorname), gewählte Option wird gespeichert.
- Danach die Endkarte „Kapitel 1 ist zu Ende — du bist auf der Warteliste",
  ohne Eingabefeld.
- Kein „18+" nirgendwo, keine Altersabfrage (Nutzer-Entscheid 2. Dez 2026).
  Das Verb „ausprobieren" kommt in CTAs/Copy nicht vor.
- Fiktive-KI-Figur-Hinweis ist im Produkt sichtbar (Hero, Chat, Footer).

## Preise

| Option | Preis |
|---|---|
| Kapitel 1 | gratis (15 Nachrichten) |
| Einzelkapitel (Kapitel 2) | 9,99 € einmalig |
| Nahbei Pass | 19,99 €/Monat, monatlich kündbar |
| 4-Kapitel-Paket (Kapitel 2–5) | 14,99 € einmalig (spart 24,97 €) |

## Umgebungsvariablen

| Variable | Pflicht | Wozu |
|---|---|---|
| `ANTHROPIC_API_KEY` | ja | Claude API-Schlüssel (Nutzer trägt ihn in Railway ein) |
| `OPERATOR_CODE` | ja (für /betreiber) | Langer Zufalls-Code für den Betreiber-Bereich |
| `DATABASE_URL` | nein | PostgreSQL (Railway-Plugin setzt sie); ohne sie: SQLite |
| `LLM_MODEL` | nein | Standard `claude-sonnet-5-5` |
| `LLM_EXTRACT_MODEL` | nein | Standard `claude-haiku-5-5` (Gedächtnis-Extraktion) |
| `ELEVENLABS_API_KEY` | nein | Sprachnachrichten (sonst deaktiviert) |
| `VOICE_ID_JONAS/LEO/ELIAS/NOAH` | nein | ElevenLabs-Voice-IDs je Charakter |
| `PORT` | nein | Standard 3000 (Railway setzt ihn selbst) |

## Deploy auf Railway

1. Neues Projekt → „Deploy from GitHub repo" → `ddadas/nahbei-app` wählen.
2. Postgres-Plugin hinzufügen (Datenbank → Add PostgreSQL). `DATABASE_URL`
   wird automatisch gesetzt.
3. Variables setzen: `ANTHROPIC_API_KEY` (vom Nutzer), `OPERATOR_CODE`
   (erzeugter Wert aus dem Build-Bericht).
4. Optional: `ELEVENLABS_API_KEY` + `VOICE_ID_*` (sonst keine Sprachnachrichten).
5. Deploy abwarten. Healthcheck: `/healthz` muss `{"ok":true}` liefern.
6. Domain: Railway-Domain nutzen oder eigene Domain (z. B. nahbei.de) verbinden.

## Betreiber-Bereich

`/betreiber` (Link im Footer): Code aus `OPERATOR_CODE` eingeben. Statistik
(Sessions, Nachrichten, Tor-Klicks, Warteliste je Option, beendet bei 15),
Session-Liste mit Filtern (Charakter, Status, Suche), vollständiger Verlauf,
Gedächtnis-Zusammenfassung, „Als geprüft markieren" / „Als Fehler markieren" +
Fehler-Notiz. Besucherinnen sind pseudonymisiert („Besucherin #n").

## Dateien

```
server/
  index.js        Express-App, alle Routen (Chat, Tor, Warteliste, Stimme, Admin)
  config.js       Charaktere, Preise, Tor-Optionen, Env
  db.js           Postgres/SQLite, Schema, Sessions, Statistik
  anthropic.js    Direkter Claude-Client (kein temperature)
  prompts.js      System-Prompts je Charakter + Extraktions-Prompt
  memory.js       Gedächtnis-Extraktion (Haiku 5.5, Fallback Sonnet)
  timecontext.js  Eingebettete Feiertage + Oster-Computus + Zeitzonen
  voice.js        ElevenLabs TTS (deaktiviert ohne Key/Voice-ID)
public/
  index.html      Seite (Hero, Charaktere, Quiz, Chat, Preise, FAQ, Rechtliches)
  app.js          Frontend-Logik
  style.css       Design (Landingpage-Palette)
  portraits.js    Porträts (base64, 480×600-Ausschnitte der Launch-Slides)
  betreiber.html  Betreiber-UI
railway.json      Railway-Deploy (Nixpacks, Healthcheck /healthz)
Procfile          web: node server/index.js
```

## Bekannte Lücken (aus dem Build)

- **Voice-IDs:** Die ElevenLabs-Voice-IDs der vier Charaktere lagen in keiner
  Projektdatei vor. Die Sprachnachricht ist verdrahtet, aber deaktiviert, bis
  `VOICE_ID_JONAS` / `VOICE_ID_LEO` / `VOICE_ID_ELIAS` / `VOICE_ID_NOAH`
  gesetzt sind. Jonas' feste Demo-Audiozeile von der Landingpage wird nicht
  verwendet (die App-Sprachnachricht ist kontextbezogen, aus dem Live-Chat).
- **EU-Verarbeitung:** Die App ruft die direkte Anthropic-API
  (`api.anthropic.com`, Inference-Geografie „global"/„US"). Der LLM-Report
  empfiehlt für EU-Verarbeitung den Weg über AWS Bedrock (EU Inference
  Profile) oder Vertex AI (EU). Das ist eine bewusste, dokumentierte
  Abweichung für den Test — vor einem offiziellen Start mit einem
  deutschen Medien-/IT-Anwalt klären (DPA, Art. 27 EU-Vertreter, Art. 50
  KI-Kennzeichnung).
- **Rechtliches:** Impressum/Datenschutz/AGB enthalten Platzhalter
  (Betreiberangaben, EU-Vertreter) — vor dem offiziellen Start vervollständigen.
- **Jonas-Porträt:** Der Ausschnitt zeigt das Straßenschild „ELBSTR. 14" nicht
  mehr (der Crop 300–780 schneidet es weg). Die Biografie bleibt: Kapitänshaus
  in Blankenese, keine Elbstraße.
- **Zahlung:** Es gibt keinen Checkout. „Bezahlen kannst du noch nicht" ist
  der ehrliche Stand (Stripe wurde vom Nutzer am 2. Dez 2026 abgelehnt).
