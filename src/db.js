// The database creates its own tables, so there is no setup step.
let ready;
export function db(env) {
  ready ??= env.DB.batch([
    `CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, mod INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS items_rev ON items (rev)`,
    `CREATE INDEX IF NOT EXISTS items_kind ON items (kind, deleted)`,
    `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS logins (token TEXT PRIMARY KEY, created INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, created INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, last INTEGER, code INTEGER)`,
    `CREATE TABLE IF NOT EXISTS nudges (key TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)`,
    `INSERT OR IGNORE INTO meta (k, v) VALUES ('rev', '0')`,
  ].map((q) => env.DB.prepare(q))).catch((e) => { ready = undefined; throw e; });
  return ready.then(() => env.DB);
}

export async function getMeta(d, k) {
  const row = await d.prepare('SELECT v FROM meta WHERE k = ?').bind(k).first();
  return row ? JSON.parse(row.v) : null;
}
export const setMeta = (d, k, v) =>
  d.prepare('INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET v = ?2').bind(k, JSON.stringify(v)).run();

export class Oops extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
