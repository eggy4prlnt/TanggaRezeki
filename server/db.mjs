// db.mjs — simpanan room di SQLite (node:sqlite bawaan Node, Ruling R42). Satu baris per room: snapshot JSON dari
// HostSession.snapshot() — berisi sidik SHA-256 token sesi dan password room, tidak pernah nilai mentahnya (R22/R36).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );`);
  const put = db.prepare(`INSERT INTO rooms (code, data, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`);
  const del = db.prepare('DELETE FROM rooms WHERE code = ?');
  const all = db.prepare('SELECT code, data, updated_at FROM rooms');
  const has = db.prepare('SELECT 1 FROM rooms WHERE code = ?');
  return {
    save(code, snap, now) { put.run(code, JSON.stringify(snap), now); },
    remove(code) { del.run(code); },
    has(code) { return !!has.get(code); },
    // [{ code, snap|null (JSON rusak), updatedAt }]
    loadAll() {
      return all.all().map(r => {
        let snap = null;
        try { snap = JSON.parse(r.data); } catch {}
        return { code: r.code, snap, updatedAt: r.updated_at };
      });
    },
    close() { try { db.close(); } catch {} },
  };
}
