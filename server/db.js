'use strict';
/**
 * Datenbank — zwei Engines, ein Schema.
 * - DATABASE_URL gesetzt: PostgreSQL (Railway-Plugin).
 * - sonst: lokale SQLite-Datei (nahbei.db, via node:sqlite, keine nativen Module).
 * Frische Datenbank = alle Zähler bei null (die Testdaten des alten Produkts
 * werden NICHT übernommen).
 */
const fs = require('node:fs');
const path = require('node:path');
const { env } = require('./config');

const SQLITE_PATH = process.env.SQLITE_PATH || path.join(__dirname, '..', 'nahbei.db');

const DDL_SQLITE = `
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  character TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  user_turns INTEGER NOT NULL DEFAULT 0,
  chapter_done INTEGER NOT NULL DEFAULT 0,
  gate_choice TEXT,
  waitlisted INTEGER NOT NULL DEFAULT 0,
  review_status TEXT,
  review_note TEXT,
  memory_json TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_visitor_character ON sessions (visitor_id, character);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages (session_id, id);
CREATE TABLE IF NOT EXISTS gate_clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  choice TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  email TEXT NOT NULL,
  vorname TEXT,
  choice TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

const DDL_PG = `
CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  character TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_turns INTEGER NOT NULL DEFAULT 0,
  chapter_done INTEGER NOT NULL DEFAULT 0,
  gate_choice TEXT,
  waitlisted INTEGER NOT NULL DEFAULT 0,
  review_status TEXT,
  review_note TEXT,
  memory_json TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_visitor_character ON sessions (visitor_id, character);
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages (session_id, id);
CREATE TABLE IF NOT EXISTS gate_clicks (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  choice TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS waitlist (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  email TEXT NOT NULL,
  vorname TEXT,
  choice TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

class Db {
  constructor() {
    this.type = env.databaseUrl ? 'pg' : 'sqlite';
    this.pool = null;
    this.sqlite = null;
  }

  async init() {
    if (this.type === 'pg') {
      const { Pool } = require('pg');
      this.pool = new Pool({ connectionString: env.databaseUrl, max: 5 });
      await this.pool.query(DDL_PG);
    } else {
      const { DatabaseSync } = require('node:sqlite');
      fs.mkdirSync(path.dirname(SQLITE_PATH), { recursive: true });
      this.sqlite = new DatabaseSync(SQLITE_PATH);
      this.sqlite.exec(DDL_SQLITE);
    }
  }

  // SQL mit ?-Platzhaltern; für Postgres nach $1..$n übersetzt.
  async query(sql, params = []) {
    if (this.type === 'pg') {
      let i = 0;
      const pgSql = sql.replace(/\?/g, () => `$${++i}`);
      const res = await this.pool.query(pgSql, params);
      return { rows: res.rows };
    }
    const stmt = this.sqlite.prepare(sql);
    if (/^\s*SELECT/i.test(sql) || /RETURNING/i.test(sql)) {
      return { rows: stmt.all(...params) };
    }
    const info = stmt.run(...params);
    return { rows: [], lastInsertRowid: info.lastInsertRowid, changes: info.changes };
  }

  async getSession(visitorId, character) {
    const { rows } = await this.query(
      'SELECT * FROM sessions WHERE visitor_id = ? AND character = ?',
      [visitorId, character],
    );
    return rows[0] || null;
  }

  async getSessionById(id) {
    const { rows } = await this.query('SELECT * FROM sessions WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async createSession(visitorId, character) {
    const now = new Date().toISOString();
    if (this.type === 'pg') {
      const { rows } = await this.query(
        'INSERT INTO sessions (visitor_id, character, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING *',
        [visitorId, character, now, now],
      );
      return rows[0];
    }
    const info = await this.query(
      'INSERT INTO sessions (visitor_id, character, created_at, updated_at) VALUES (?, ?, ?, ?)',
      [visitorId, character, now, now],
    );
    return this.getSessionById(info.lastInsertRowid);
  }

  async getOrCreateSession(visitorId, character) {
    const existing = await this.getSession(visitorId, character);
    if (existing) return { session: existing, created: false };
    const session = await this.createSession(visitorId, character);
    return { session, created: true };
  }

  async touchSession(id) {
    const now = new Date().toISOString();
    await this.query('UPDATE sessions SET updated_at = ? WHERE id = ?', [now, id]);
  }

  async addMessage(sessionId, role, content) {
    const now = new Date().toISOString();
    await this.query(
      'INSERT INTO messages (session_id, role, content, created_at) VALUES (?, ?, ?, ?)',
      [sessionId, role, content, now],
    );
    await this.touchSession(sessionId);
  }

  async listMessages(sessionId) {
    const { rows } = await this.query(
      'SELECT role, content, created_at FROM messages WHERE session_id = ? ORDER BY id ASC',
      [sessionId],
    );
    return rows;
  }

  async setUserTurns(sessionId, n) {
    await this.query('UPDATE sessions SET user_turns = ? WHERE id = ?', [n, sessionId]);
  }

  async setChapterDone(sessionId) {
    await this.query('UPDATE sessions SET chapter_done = 1 WHERE id = ?', [sessionId]);
  }

  async setGateChoice(sessionId, choice) {
    await this.query('UPDATE sessions SET gate_choice = ? WHERE id = ?', [choice, sessionId]);
  }

  async setWaitlisted(sessionId) {
    await this.query('UPDATE sessions SET waitlisted = 1 WHERE id = ?', [sessionId]);
  }

  async updateMemory(sessionId, memory) {
    await this.query('UPDATE sessions SET memory_json = ? WHERE id = ?', [
      JSON.stringify(memory),
      sessionId,
    ]);
  }

  async recordGateClick(sessionId, choice) {
    const now = new Date().toISOString();
    await this.query(
      'INSERT INTO gate_clicks (session_id, choice, created_at) VALUES (?, ?, ?)',
      [sessionId, choice, now],
    );
  }

  async addWaitlist(sessionId, email, vorname, choice) {
    const now = new Date().toISOString();
    await this.query(
      'INSERT INTO waitlist (session_id, email, vorname, choice, created_at) VALUES (?, ?, ?, ?, ?)',
      [sessionId, email, vorname || null, choice, now],
    );
  }

  async getStats() {
    const one = async (sql, params = []) => {
      const { rows } = await this.query(sql, params);
      return rows[0] ? Number(Object.values(rows[0])[0]) : 0;
    };
    const sessions = await one('SELECT COUNT(*) AS c FROM sessions');
    const messages = await one('SELECT COUNT(*) AS c FROM messages');
    const beendet = await one('SELECT COUNT(*) AS c FROM sessions WHERE chapter_done = 1');
    const waitlisted = await one('SELECT COUNT(*) AS c FROM sessions WHERE waitlisted = 1');
    const gateRows = await this.query(
      'SELECT choice, COUNT(*) AS c FROM gate_clicks GROUP BY choice',
    );
    const waitRows = await this.query(
      'SELECT choice, COUNT(*) AS c FROM waitlist GROUP BY choice',
    );
    const byCharRows = await this.query(
      'SELECT character, COUNT(*) AS c FROM sessions GROUP BY character',
    );
    const byChoice = (rows) => {
      const out = { einzel: 0, pass: 0, paket: 0 };
      for (const r of rows) if (out[r.choice] !== undefined) out[r.choice] = Number(r.c);
      return out;
    };
    const byCharacter = {};
    for (const r of byCharRows.rows) byCharacter[r.character] = Number(r.c);
    return {
      sessions, messages, beendet, waitlisted,
      gateClicks: byChoice(gateRows.rows),
      waitlistByChoice: byChoice(waitRows.rows),
      byCharacter,
    };
  }

  async listSessions({ character, status, search, limit = 50, offset = 0 } = {}) {
    const where = [];
    const params = [];
    if (character) { where.push('character = ?'); params.push(character); }
    if (status === 'beendet') where.push('chapter_done = 1');
    if (status === 'offen') where.push('chapter_done = 0');
    if (status === 'warteliste') where.push('waitlisted = 1');
    if (status === 'fehler') where.push("review_status = 'fehler'");
    if (status === 'geprüft') where.push("review_status = 'geprüft'");
    if (search) { where.push('CAST(id AS TEXT) LIKE ?'); params.push(`%${search}%`); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { rows } = await this.query(
      `SELECT id, character, created_at, updated_at, user_turns, chapter_done, gate_choice, waitlisted, review_status, review_note FROM sessions ${whereSql} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const total = await this.query(`SELECT COUNT(*) AS c FROM sessions ${whereSql}`, params);
    return { rows, total: Number(Object.values(total.rows[0])[0]) };
  }

  async setReview(id, status, note) {
    await this.query(
      'UPDATE sessions SET review_status = ?, review_note = ? WHERE id = ?',
      [status, note || null, id],
    );
  }

  async close() {
    if (this.pool) await this.pool.end();
    if (this.sqlite) this.sqlite.close();
  }
}

module.exports = { Db, SQLITE_PATH };
