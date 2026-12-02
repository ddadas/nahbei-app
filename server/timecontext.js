'use strict';
/**
 * Zeitkontext Stufe 1+2 — serverseitig, ohne IP-Ortung, ohne externen Aufruf.
 *
 * Eingebettete Tabelle der gesetzlichen Feiertage in Deutschland (bundeslandgenau)
 * plus Adventssonntage, Heiligabend, Silvester und Valentinstag.
 * Bewegliche Feiertage über den Oster-Computus (Gregorianisch, anonymer Algorithmus).
 * Quelle der Liste: die gesetzlichen Feiertage der Bundesländer, Stand 2026.
 */

// Bundesländer (Kürzel wie bei feiertage-api.de)
const STATES = {
  BW: 'Baden-Württemberg', BY: 'Bayern', BE: 'Berlin', BB: 'Brandenburg',
  HB: 'Bremen', HH: 'Hamburg', HE: 'Hessen', MV: 'Mecklenburg-Vorpommern',
  NI: 'Niedersachsen', NW: 'Nordrhein-Westfalen', RP: 'Rheinland-Pfalz',
  SL: 'Saarland', SN: 'Sachsen', ST: 'Sachsen-Anhalt', SH: 'Schleswig-Holstein',
  TH: 'Thüringen',
};

const ALL_STATES = Object.keys(STATES);

// Osterdatum (Ostersonntag) nach dem anonymen Gregorianischen Algorithmus.
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = März, 4 = April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function addDays(date, n) {
  const d = new Date(date.getTime());
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}

function keyOf(date) {
  return `${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

// Gesetzliche Feiertage je Bundesland, als Map "MM-DD" -> Name.
// Bewegliche Feiertage werden aus dem Osterdatum berechnet.
function statutoryHolidays(year) {
  const easter = easterSunday(year);
  const movable = {
    karfreitag: addDays(easter, -2),
    ostermontag: addDays(easter, 1),
    ostersonntag: easter,
    christiHimmelfahrt: addDays(easter, 39),
    pfingstsonntag: addDays(easter, 49),
    pfingstmontag: addDays(easter, 50),
    fronleichnam: addDays(easter, 60),
  };
  // Buß- und Bettag: der Mittwoch vor dem 23. November (Woche 16.-22. Nov.)
  const bb = new Date(Date.UTC(year, 10, 22));
  while (bb.getUTCDay() !== 3) bb.setUTCDate(bb.getUTCDate() - 1);

  const perState = {};
  for (const st of ALL_STATES) perState[st] = new Map();
  const add = (states, date, name) => {
    for (const st of states) perState[st].set(keyOf(date), name);
  };
  const fixed = (mm, dd) => new Date(Date.UTC(year, mm - 1, dd));

  add(ALL_STATES, fixed(1, 1), 'Neujahr');
  add(ALL_STATES, movable.karfreitag, 'Karfreitag');
  add(ALL_STATES, movable.ostermontag, 'Ostermontag');
  add(ALL_STATES, fixed(5, 1), 'Tag der Arbeit');
  add(ALL_STATES, movable.christiHimmelfahrt, 'Christi Himmelfahrt');
  add(ALL_STATES, movable.pfingstmontag, 'Pfingstmontag');
  add(ALL_STATES, fixed(10, 3), 'Tag der Deutschen Einheit');
  add(ALL_STATES, fixed(12, 25), '1. Weihnachtstag');
  add(ALL_STATES, fixed(12, 26), '2. Weihnachtstag');

  add(['BW', 'BY', 'ST'], fixed(1, 6), 'Heilige Drei Könige');
  add(['BE'], fixed(3, 8), 'Internationaler Frauentag');
  add(['BW', 'BY', 'HE', 'NW', 'RP', 'SL', 'TH'], movable.fronleichnam, 'Fronleichnam');
  add(['BY', 'SL'], fixed(8, 15), 'Mariä Himmelfahrt');
  add(['BB'], movable.ostersonntag, 'Ostersonntag');
  add(['BB'], movable.pfingstsonntag, 'Pfingstsonntag');
  add(['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH'], fixed(10, 31), 'Reformationstag');
  add(['BW', 'BY', 'NW', 'RP', 'SL'], fixed(11, 1), 'Allerheiligen');
  add(['SN'], bb, 'Buß- und Bettag');
  return perState;
}

// Adventssonntage: die vier Sonntage vor dem 25. Dezember.
function adventSundays(year) {
  const christmas = new Date(Date.UTC(year, 11, 25));
  // 4. Advent = der Sonntag vor Weihnachten (auf/ vor dem 24.12.)
  const fourth = new Date(christmas.getTime());
  while (fourth.getUTCDay() !== 0) fourth.setUTCDate(fourth.getUTCDate() - 1);
  if (fourth.getUTCDate() === 25) fourth.setUTCDate(18); // falls 25.12. selbst ein Sonntag ist
  return [addDays(fourth, -21), addDays(fourth, -14), addDays(fourth, -7), fourth];
}

const ADVENT_NAMES = ['1. Advent', '2. Advent', '3. Advent', '4. Advent'];

// Besondere Tage (keine gesetzlichen Feiertage, aber Gesprächsanlässe)
function specialDay(date) {
  const k = keyOf(date);
  if (k === '12-24') return 'Heiligabend';
  if (k === '12-31') return 'Silvester';
  if (k === '02-14') return 'Valentinstag';
  return null;
}

function holidayOn(date, state) {
  const year = date.getUTCFullYear();
  const perState = statutoryHolidays(year);
  if (state && perState[state]) {
    const name = perState[state].get(keyOf(date));
    if (name) return name;
  } else {
    // Ohne Bundesland: nur bundesweite Feiertage (Schnittmenge aller Länder)
    const nationwide = ['01-01', '05-01', '10-03', '12-25', '12-26'];
    const easter = easterSunday(year);
    const movableKeys = new Set([
      keyOf(addDays(easter, -2)), keyOf(addDays(easter, 1)),
      keyOf(addDays(easter, 39)), keyOf(addDays(easter, 50)),
    ]);
    if (nationwide.includes(keyOf(date)) || movableKeys.has(keyOf(date))) {
      return perState.HH.get(keyOf(date)) || 'Feiertag';
    }
  }
  const advents = adventSundays(year);
  for (let i = 0; i < advents.length; i++) {
    if (keyOf(advents[i]) === keyOf(date)) return ADVENT_NAMES[i];
  }
  return specialDay(date);
}

// Zeitzone prüfen (ungültige IANA-Namen abweisen)
function validTimeZone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat('de-DE', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const GERMAN_DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const GERMAN_MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

// "Jetzt" am Ort der Besucherin, in ihrer Zeitzone.
function nowInTimeZone(tz) {
  const zone = validTimeZone(tz) ? tz : 'Europe/Berlin';
  const now = new Date();
  const parts = new Intl.DateTimeFormat('de-DE', {
    timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  const weekday = get('weekday');
  const day = parseInt(get('day'), 10);
  const monthName = get('month');
  const month = GERMAN_MONTHS.indexOf(monthName) + 1;
  const year = parseInt(get('year'), 10);
  const hour = parseInt(get('hour'), 10);
  const minute = parseInt(get('minute'), 10);
  // Datum in ihrer Zeitzone als UTC-Datum für die Feiertagsprüfung
  const localDate = new Date(Date.UTC(year, month - 1, day));
  return {
    timeZone: zone,
    weekday,
    day, month, monthName, year,
    hour, minute,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    dateStr: `${weekday}, ${day}. ${monthName} ${year}`,
    date: localDate,
    dayPart: hour < 5 ? 'spät nachts' : hour < 11 ? 'morgens' : hour < 14 ? 'mittags' : hour < 18 ? 'nachmittags' : hour < 22 ? 'abends' : 'spät abends',
  };
}

// Zeitkontext-Block für den System-Prompt (eine Zeile Fakten + Regeln).
// tzInfo: { ort, bundesland, zeitzone } aus dem Memory (kann leer sein).
function buildTimeContextBlock(tzInfo) {
  const tz = tzInfo && validTimeZone(tzInfo.zeitzone) ? tzInfo.zeitzone : 'Europe/Berlin';
  const state = tzInfo && tzInfo.bundesland && STATES[tzInfo.bundesland] ? tzInfo.bundesland : null;
  const now = nowInTimeZone(tz);
  const lines = [];
  lines.push(`Heute ist ${now.dateStr}, ${now.timeStr} Uhr bei ihr (${tz}).`);
  const todayHoliday = holidayOn(now.date, state);
  if (todayHoliday) lines.push(`Heute ist ${todayHoliday}${state ? ` in ${STATES[state]}` : ''}.`);
  const tomorrow = addDays(now.date, 1);
  const tomorrowHoliday = holidayOn(tomorrow, state);
  if (tomorrowHoliday) lines.push(`Morgen ist ${tomorrowHoliday}${state ? ` in ${STATES[state]}` : ''}.`);
  return {
    block: `[Zeitkontext — nur diese Fakten, nie raten: ${lines.join(' ')}]`,
    now,
    todayHoliday,
    tomorrowHoliday,
  };
}

module.exports = {
  STATES, ALL_STATES, easterSunday, adventSundays, holidayOn, validTimeZone,
  nowInTimeZone, buildTimeContextBlock, GERMAN_DAYS, GERMAN_MONTHS,
};
