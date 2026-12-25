import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let BetterSqlite;
try { BetterSqlite = require('better-sqlite3'); } catch { /* Use node:sqlite when available. */ }
let DatabaseSync;
if (!BetterSqlite) {
  try { ({ DatabaseSync } = await import('node:sqlite')); } catch { /* Node 20 uses better-sqlite3. */ }
}

export const DEFAULT_DB_PATH = process.env.QTPI_MEMORY_DB || path.join(os.homedir(), '.qtpi', 'memory.db');

export function open(db = DEFAULT_DB_PATH) {
  let handle = db;
  if (typeof db === 'string' || db instanceof URL) {
    const filename = db instanceof URL ? db.pathname : db;
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    if (BetterSqlite) handle = new BetterSqlite(filename);
    else if (DatabaseSync) handle = new DatabaseSync(filename);
    else throw new Error('SQLite support requires Node 22.5+ or the better-sqlite3 package.');
  }
  handle.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS facts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      value TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'user',
      confidence REAL NOT NULL DEFAULT 1,
      updatedAt TEXT NOT NULL,
      ttl INTEGER
    );
    CREATE TABLE IF NOT EXISTS summaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sessionId TEXT NOT NULL,
      text TEXT NOT NULL,
      tokens INTEGER NOT NULL,
      createdAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS summaries_session_created ON summaries(sessionId, createdAt);
  `);
  return handle;
}

let defaultDb;
let defaultDbPath;
export function getDatabase() {
  const filename = process.env.QTPI_MEMORY_DB || DEFAULT_DB_PATH;
  if (!defaultDb || defaultDbPath !== filename) {
    try { defaultDb?.close(); } catch { /* best effort */ }
    defaultDb = open(filename);
    defaultDbPath = filename;
  }
  return defaultDb;
}
export function setDatabase(db, filename = '<injected>') {
  try { if (defaultDb && defaultDb !== db) defaultDb.close(); } catch { /* best effort */ }
  defaultDb = db;
  defaultDbPath = filename;
  return db;
}
export function close() {
  try { defaultDb?.close(); } finally { defaultDb = undefined; defaultDbPath = undefined; }
}

export function insertSummary(summary, db = getDatabase()) {
  const createdAt = summary.createdAt || new Date().toISOString();
  const result = db.prepare('INSERT INTO summaries (sessionId, text, tokens, createdAt) VALUES (?, ?, ?, ?)')
    .run(summary.sessionId, summary.text, summary.tokens, createdAt);
  return { id: Number(result.lastInsertRowid), ...summary, createdAt };
}
export function listSummaries(db = getDatabase()) {
  return db.prepare('SELECT id, sessionId, text, tokens, createdAt FROM summaries ORDER BY createdAt DESC, id DESC').all();
}
