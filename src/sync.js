// Every device keeps a full copy and sends only what changed. If two devices edit
// the same thing, the later edit wins.
import { Oops } from './db.js';
import { KINDS as LIST } from '../public/js/tags.js';

const KINDS = new Set(LIST);

export async function sync(d, body) {
  const since = Math.max(0, Number(body.since) || 0);
  const changes = Array.isArray(body.changes) ? body.changes : [];
  if (changes.length > 500) throw new Oops(413, 'Too many changes at once.');
  const limit = Date.now() + 86400000; // a device with a broken clock must not win forever
  const rows = changes.map((c) => {
    const data = JSON.stringify(c.data ?? {});
    if (!KINDS.has(c.kind) || typeof c.id !== 'string' || !/^[\w-]{1,64}$/.test(c.id) || !Number.isFinite(c.mod) || data.length > 60000)
      throw new Oops(400, 'A change could not be read.');
    return [c.id, c.kind, data, Math.min(Math.round(c.mod), limit), c.deleted ? 1 : 0];
  });
  if (rows.length) {
    await d.batch([
      d.prepare("UPDATE meta SET v = CAST(v AS INTEGER) + 1 WHERE k = 'rev'"),
      ...rows.map((r) => d.prepare(
        `INSERT INTO items (id, kind, data, mod, deleted, rev)
         VALUES (?1, ?2, ?3, ?4, ?5, (SELECT CAST(v AS INTEGER) FROM meta WHERE k = 'rev'))
         ON CONFLICT (id) DO UPDATE SET data = excluded.data, mod = excluded.mod, deleted = excluded.deleted, rev = excluded.rev
         WHERE excluded.mod >= items.mod`).bind(...r)),
    ]);
  }
  const [rev, news] = await d.batch([
    d.prepare("SELECT CAST(v AS INTEGER) AS v FROM meta WHERE k = 'rev'"),
    d.prepare('SELECT id, kind, data, mod, deleted FROM items WHERE rev > ? ORDER BY rev').bind(since),
  ]);
  return {
    rev: rev.results[0].v,
    changes: news.results.map((r) => ({ id: r.id, kind: r.kind, data: JSON.parse(r.data), mod: r.mod, deleted: Boolean(r.deleted) })),
  };
}
