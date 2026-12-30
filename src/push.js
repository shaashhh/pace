// Notifications. A cron runs every minute, asks reminders.js what is due in the owner's
// timezone, and sends each one, sealed, to every device that said yes.
import { wakeUp } from '../public/js/alarms.js';
import { due, NOTIFY } from '../public/js/reminders.js';
import { nextDue } from '../public/js/tasks.js';
import { addDays } from '../public/js/time.js';
import { sync } from './sync.js';
import { getMeta, setMeta, Oops } from './db.js';
import { makeKeys, send } from './webpush.js';
export { due };
export { dodged, push } from '../public/js/reminders.js';
export { vapidHeader } from './webpush.js';

export async function keys(d) {
  let k = await getMeta(d, 'vapid');
  if (!k) { await d.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('vapid', ?)").bind(JSON.stringify(await makeKeys())).run(); k = await getMeta(d, 'vapid'); }
  return k;
}

/* ---------- the devices ---------- */
const PUSH_HOSTS = /(^|\.)(googleapis\.com|mozilla\.com|windows\.com|push\.apple\.com)$/;
/** Called when notifications are turned on, and again each time Pace opens, because browsers change these quietly. */
export async function subscribe(d, { endpoint, p256dh, auth, name, old }, url) {
  let u;
  try { u = new URL(endpoint); } catch { throw new Oops(400, 'Bad subscription.'); }
  if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname)) throw new Oops(400, 'Unknown push service.');
  if (!/^[\w-]{87}$/.test(p256dh ?? '') || !/^[\w-]{22}$/.test(auth ?? '')) throw new Oops(400, 'Bad subscription.');
  await setMeta(d, 'origin', url.origin);
  if (old && old !== endpoint) { name = (await d.prepare('SELECT name FROM devices WHERE endpoint = ?').bind(old).first())?.name ?? name; await unsubscribe(d, { endpoint: old }); }
  await d.batch([d.prepare('DELETE FROM subs WHERE endpoint = ?').bind(endpoint),
    d.prepare('INSERT INTO devices (endpoint, p256dh, auth, name, created) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (endpoint) DO UPDATE SET p256dh = ?2, auth = ?3, name = ?4').bind(endpoint, p256dh, auth, String(name ?? 'A device').slice(0, 60), Date.now())]);
}
export const unsubscribe = (d, { endpoint }) => d.batch(['subs', 'devices'].map((t) => d.prepare(`DELETE FROM ${t} WHERE endpoint = ?`).bind(String(endpoint))));
export const devices = async (d) => (await d.prepare('SELECT endpoint, name, created, last, code FROM devices ORDER BY created').all()).results;
/** The old kind of subscription has no keys yet: it gets an empty knock and fetches the words itself, until Pace is opened there once. */
const everyone = async (d) => (await d.prepare('SELECT endpoint, p256dh, auth FROM devices UNION ALL SELECT endpoint, NULL, NULL FROM subs').all()).results;

/** Sends these to every device, or to one. Returns how many devices were reached. */
export async function sendAll(d, list, only = null) {
  const to = (await everyone(d)).filter((x) => !only || x.endpoint === only);
  if (!to.length || !list.length) return 0;
  const k = await keys(d), subject = (await getMeta(d, 'origin')) ?? 'https://example.com';
  const reached = await Promise.all(to.map(async (x) => {
    let code = 0;
    for (const n of x.p256dh ? list : list.slice(0, 1)) code = await send(k, subject, x, { ...n, code: undefined });
    if (code === 404 || code === 410) await unsubscribe(d, x);
    else if (x.p256dh) await d.prepare('UPDATE devices SET code = ?2, last = CASE WHEN ?2 BETWEEN 200 AND 299 THEN ?3 ELSE last END WHERE endpoint = ?1').bind(x.endpoint, code, Date.now()).run();
    return code >= 200 && code < 300;
  }));
  return reached.filter(Boolean).length;
}

export async function addNudge(d, key, data) {
  const r = await d.prepare('INSERT OR IGNORE INTO nudges (key, data, at) VALUES (?, ?, ?)').bind(key, JSON.stringify(data), Date.now()).run();
  return r.meta.changes > 0;
}
export async function recent(d) {
  const { results } = await d.prepare('SELECT key, data FROM nudges WHERE at > ? ORDER BY at DESC LIMIT 4').bind(Date.now() - 900000).all();
  return results.map((r) => ({ key: r.key, ...JSON.parse(r.data) }));
}
/** A test now, or a minute from now so there is time to lock the phone. */
export async function test(d, { later, endpoint }) {
  if (later) { await setMeta(d, 'testAt', { at: Date.now() + 40000, endpoint: endpoint ?? null }); return { later: true }; }
  const n = { key: `test|${Date.now()}`, kind: 'test', ttl: 300, title: 'Pace', body: 'Good. I can reach you.' };
  await addNudge(d, n.key, n); return { sent: await sendAll(d, [n], endpoint) };
}

function localNow(tz, at) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
function nowIn(tz, at) { try { return localNow(tz || 'Asia/Kolkata', at); } catch { return localNow('Asia/Kolkata', at); } }

export async function tick(d, at = Date.now()) {
  const wait = await getMeta(d, 'testAt');
  if (wait && wait.at <= at + 20000) { await d.prepare("DELETE FROM meta WHERE k = 'testAt'").run(); if (at - wait.at < 600000) { const n = { key: `test|${at}`, kind: 'test', ttl: 600, title: 'Pace', body: 'Found you, screen off and all.' }; await addNudge(d, n.key, n); await sendAll(d, [n], wait.endpoint); } }
  const bell = await getMeta(d, 'bell');
  if (!bell?.on && !(await everyone(d)).length) return 0;
  const { results } = await d.prepare(
    "SELECT id, kind, data FROM items WHERE deleted = 0 AND (kind IN ('event', 'settings', 'habit', 'alarm', 'dump', 'goal') OR (kind IN ('session', 'mark', 'day', 'log', 'night') AND mod > ?))").bind(at - 6 * 86400000).all();
  const of = (kind) => results.filter((r) => r.kind === kind).map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  const settings = of('settings')[0] ?? {}, now = nowIn(settings.tz, at), fresh = [];
  for (const n of due({ events: of('event'), sessions: of('session'), habits: of('habit'), marks: of('mark'), days: of('day'), alarms: of('alarm'), logs: of('log'), nights: of('night'), todos: of('dump'), goals: of('goal'), settings, ...now, at })) {
    if (n.kind === 'alarm' && n.loud) n.code = secret();
    if (!(await addNudge(d, n.key, n))) continue;
    fresh.push(n);
    if (n.loud && bell?.on && { ...NOTIFY, ...settings.notify }.alarms) await ringBell(d, bell, n);
  }
  await sendAll(d, fresh);
  if (now.min === 240) await d.prepare('DELETE FROM nudges WHERE at < ?').bind(at - 3 * 86400000).run();
  return fresh.length;
}

/** A button pressed on the notification itself, without opening Pace. */
export async function act(d, { key, act: what }, at = Date.now()) {
  const row = await d.prepare('SELECT data FROM nudges WHERE key = ? AND at > ?').bind(String(key), at - 86400000).first(), n = row && JSON.parse(row.data);
  if (!n) throw new Oops(404, 'Too long ago.');
  const read = async (id) => { const r = await d.prepare('SELECT kind, data, mod FROM items WHERE id = ? AND deleted = 0').bind(id).first(); return r && { ...r, data: JSON.parse(r.data) }; };
  const write = (kind, id, data, was) => ({ kind, id, data, mod: Math.max(Date.now(), (was?.mod ?? 0) + 1) }), changes = [];
  if (n.kind === 'todo' && n.todo) {
    const x = await read(n.todo); if (!x || x.data.done) return;
    if (what === 'later') changes.push(write('dump', n.todo, { ...x.data, due: addDays(n.date, 1), today: null }, x));
    else if (what === 'done') {
      const back = nextDue(x.data, n.date), { done, doneAt, today, ...again } = x.data;
      changes.push(write('dump', n.todo, { ...x.data, done: true, doneAt: at }, x));
      if (back) changes.push(write('dump', crypto.randomUUID().slice(0, 18).replace(/-/g, ''), { ...again, due: back, at, ...(again.steps ? { steps: again.steps.map((s) => ({ ...s, done: false })) } : {}) }));
    }
  } else if (n.kind === 'habit' && what === 'done') {
    const h = await read(n.habit), id = `m-${n.habit}-${n.date}`; if (h) changes.push(write('mark', id, { habit: n.habit, date: n.date, n: h.data.target || 1 }, await read(id)));
  } else if (n.kind === 'day' && ['good', 'ok', 'bad'].includes(what)) {
    const id = `d-${n.date}`, was = await read(id); changes.push(write('day', id, { note: '', ...was?.data, date: n.date, mood: what }, was));
  }
  if (!changes.length) throw new Oops(400, 'Nothing to do with that.');
  await sync(d, { since: Number.MAX_SAFE_INTEGER, changes });
}

/* ---------- the loud one ----------
   A web page cannot ring a sleeping phone. The free ntfy app can: it keeps ringing for its
   highest priority until the alarm is dismissed. Its server sees the alarm's name, nothing else. */
const NTFY = 'https://ntfy.sh';
const secret = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
export async function getBell(d) {
  let b = await getMeta(d, 'bell');
  if (!b) { b = { topic: 'pace-' + secret(), on: false, token: '' }; await setMeta(d, 'bell', b); }
  return { topic: b.topic, on: b.on, token: Boolean(b.token) };
}
export async function setBell(d, body, url) {
  await getBell(d);
  const b = await getMeta(d, 'bell');
  if (typeof body.on === 'boolean') b.on = body.on;
  if (typeof body.token === 'string') { b.token = body.token.trim(); if (b.token && !/^tk_[a-z0-9]{10,60}$/i.test(b.token)) throw new Oops(400, 'An ntfy token starts with tk_.'); }
  await setMeta(d, 'bell', b); await setMeta(d, 'origin', url.origin);
  return getBell(d);
}
export async function ringBell(d, b, n) {
  const origin = (await getMeta(d, 'origin')) ?? '', go = encodeURIComponent(JSON.stringify({ kind: n.kind, alarm: n.alarm ?? null, event: n.event ?? null, date: n.date ?? null, action: 'open' }));
  // Buttons on the notification itself. The code only works for this one ring, and only to answer it.
  const button = (label, act) => ({ action: 'http', label, method: 'POST', url: `${origin}/api/bell/answer`, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: n.key, code: n.code, act }), clear: true });
  const actions = origin && n.code ? [button(n.alarm === 'wake' ? "I'm up" : 'Stop', 'up'), ...(n.alarm === 'wake' ? [button('Not today', 'off')] : [])] : null;
  const r = await fetch(NTFY, { method: 'POST', headers: { 'content-type': 'application/json', ...(b.token ? { authorization: `Bearer ${b.token}` } : {}) }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ topic: b.topic, title: n.title, message: n.body || 'Now.', priority: 5, tags: ['alarm_clock'], ...(actions ? { actions } : {}), ...(origin ? { click: `${origin}/#go=${go}` } : {}) }) }).catch(() => null);
  if (!r?.ok) console.warn('ntfy', r?.status ?? 'unreachable');
  return r?.status ?? 0;
}
export async function testBell(d) {
  await getBell(d);
  const code = await ringBell(d, await getMeta(d, 'bell'), { kind: 'test', title: 'Pace', body: 'This is how loud I get.' });
  if (code === 429) throw new Oops(502, 'ntfy is busy with other people on the same server. Make a free ntfy account and paste its token below.');
  if (code === 401 || code === 403) throw new Oops(502, 'ntfy refused that token.');
  if (code !== 200) throw new Oops(502, "ntfy didn't answer. Try again in a minute.");
}

/** "I'm up" pressed on the notification, without opening Pace. */
export async function answerBell(d, { key, code, act }, at = Date.now()) {
  const row = await d.prepare('SELECT data FROM nudges WHERE key = ? AND at > ?').bind(String(key), at - 3 * 3600000).first(), n = row && JSON.parse(row.data);
  if (!n?.code || typeof code !== 'string' || code !== n.code) throw new Oops(403, 'That button is too old.');
  const { results } = await d.prepare("SELECT id, kind, data, mod FROM items WHERE deleted = 0 AND (id IN (?, 'settings') OR kind = 'night')").bind(`l-${n.date}`).all();
  const rows = results.map((r) => ({ ...r, data: JSON.parse(r.data) })), log = rows.find((r) => r.kind === 'log'), nights = rows.filter((r) => r.kind === 'night').map((r) => ({ ...r.data, id: r.id }));
  const write = (kind, id, data) => ({ kind, id, data, mod: Math.max(Date.now(), (rows.find((r) => r.id === id)?.mod ?? 0) + 1) });
  if (act === 'off' || n.alarm !== 'wake') return void await sync(d, { since: Number.MAX_SAFE_INTEGER, changes: [write('log', `l-${n.date}`, { ...log?.data, date: n.date, answered: [...new Set([...(log?.data.answered ?? []), n.alarm])] })] });
  const now = nowIn(rows.find((r) => r.id === 'settings')?.data.tz, at);
  const w = wakeUp({ nights, log: log?.data ?? {}, at, date: n.date, min: now.min, alarm: n.alarm }), changes = [write('log', `l-${n.date}`, w.log)];
  if (w.night) { const { id, ...data } = w.night; changes.push(write('night', id, data)); }
  await sync(d, { since: Number.MAX_SAFE_INTEGER, changes });
}
