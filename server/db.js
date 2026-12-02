import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA, DEFAULT_SETTINGS } from './schema.js';

export { DEFAULT_SETTINGS };

function clean(params) {
  return params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
}

export function openDb(file) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;');
  raw.exec(SCHEMA);

  const cache = new Map();
  const prep = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = raw.prepare(sql)));
    return s;
  };

  const db = {
    raw,
    get: (sql, ...p) => prep(sql).get(...clean(p)),
    all: (sql, ...p) => prep(sql).all(...clean(p)),
    run: (sql, ...p) => prep(sql).run(...clean(p)),
    exec: (sql) => raw.exec(sql),
    tx(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const r = fn();
        raw.exec('COMMIT');
        return r;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    getSettings() {
      const out = { ...DEFAULT_SETTINGS };
      for (const row of db.all('SELECT key, value FROM settings')) {
        try { out[row.key] = JSON.parse(row.value); } catch { /* skip */ }
      }
      return out;
    },
    setSetting(key, value) {
      db.run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
    },
  };
  return db;
}
