// Nudges. A cron runs every minute, works out what is due in the owner's timezone,
// and sends an empty push. The device then fetches the text, so nothing about the
// plan passes through Google's or Mozilla's push servers.
import { asleep, ringing, wakeUp } from '../public/js/alarms.js';
import { sync } from './sync.js';
import { getMeta, setMeta, Oops } from './db.js';
import { clock, expand, addDays, diffDays, dow, length } from '../public/js/time.js';

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (o) => new TextEncoder().encode(JSON.stringify(o));
const EC = { name: 'ECDSA', namedCurve: 'P-256' };

export async function keys(d) {
  let k = await getMeta(d, 'vapid');
  if (!k) {
    const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
    const fresh = { pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)), jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) };
    await d.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('vapid', ?)").bind(JSON.stringify(fresh)).run();
    k = await getMeta(d, 'vapid');
  }
  return k;
}

const PUSH_HOSTS = /(^|\.)(googleapis\.com|mozilla\.com|windows\.com|push\.apple\.com)$/;
export async function subscribe(d, { endpoint }, url) {
  let u;
  try { u = new URL(endpoint); } catch { throw new Oops(400, 'Bad subscription.'); }
  if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname)) throw new Oops(400, 'Unknown push service.');
  await setMeta(d, 'origin', url.origin);
  await d.prepare('INSERT OR REPLACE INTO subs (endpoint, created) VALUES (?, ?)').bind(endpoint, Date.now()).run();
}
export const unsubscribe = (d, { endpoint }) => d.prepare('DELETE FROM subs WHERE endpoint = ?').bind(String(endpoint)).run();

export async function vapidHeader(k, endpoint, subject) {
  const key = await crypto.subtle.importKey('jwk', k.jwk, EC, false, ['sign']);
  const body = `${b64(text({ typ: 'JWT', alg: 'ES256' }))}.${b64(text({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: subject }))}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `vapid t=${body}.${b64(sig)}, k=${k.pub}`;
}

export async function sendAll(d) {
  const { results } = await d.prepare('SELECT endpoint FROM subs').all();
  if (!results.length) return 0;
  const k = await keys(d), subject = (await getMeta(d, 'origin')) ?? 'https://example.com';
  const done = await Promise.all(results.map(async ({ endpoint }) => {
    const r = await fetch(endpoint, { method: 'POST', headers: { authorization: await vapidHeader(k, endpoint, subject), ttl: '600', urgency: 'high' } }).catch(() => null);
    if (r && (r.status === 404 || r.status === 410)) await unsubscribe(d, { endpoint });
    return Boolean(r?.ok);
  }));
  return done.filter(Boolean).length;
}

export async function addNudge(d, key, data) {
  const r = await d.prepare('INSERT OR IGNORE INTO nudges (key, data, at) VALUES (?, ?, ?)').bind(key, JSON.stringify(data), Date.now()).run();
  return r.meta.changes > 0;
}
export async function recent(d) {
  const { results } = await d.prepare('SELECT key, data FROM nudges WHERE at > ? ORDER BY at DESC LIMIT 4').bind(Date.now() - 180000).all();
  return results.map((r) => ({ key: r.key, ...JSON.parse(r.data) }));
}

function localNow(tz, at) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}

/** How many times lately they had this kind of block and never began it. */
export function dodged(events, sessions, e, date, min) {
  const began = new Set(sessions.map((s) => `${s.eventId}|${s.date}`));
  return expand(events.filter((x) => x.self && x.tag === e.tag && !x.let), addDays(date, -4), date).filter((o) => o.start != null && (o.date < date || o.start + o.dur <= min) && !began.has(o.key)).length;
}
/** Calm first. With 'mix' it gets blunter each time the same thing is dodged. */
export function push(style, n, e) {
  const level = style === 'blunt' ? Math.min(3, n + 1) : style === 'mix' ? Math.min(3, n) : 0, first = e.step || 'Open it. Just open it.';
  return [e.step || 'Five minutes. Then you can quit.', `You slid past the last one. Smaller this time: ${first}`, `That's ${Math.max(2, n)} dodged. You're not tired, you're avoiding it. Five minutes.`, `${Math.max(3, n)} times now. The phone isn't more interesting, it's just closer. ${first} Now.`][level];
}

/** What should buzz between two minutes ago and now? Pure, so it can be tested. */
export function due({ events = [], sessions = [], habits = [], marks = [], days = [], alarms = [], logs = [], nights = [], todos = [], settings = {}, date, min, at }) {
  const out = [];
  out.push(...ringing({ alarms, logs, settings, date, min })); // alarms ring even when nudges are off
  if (settings.nudges === false || asleep(nights, at)) return out; // nothing but alarms while they sleep
  const on = (late) => late >= 0 && late <= 2;
  const started = new Set(sessions.map((s) => `${s.eventId}|${s.date}`));
  const tomorrow = addDays(date, 1);
  for (const o of expand(events, date, tomorrow)) {
    const e = o.ev, base = { event: o.id, date: o.date, title: e.title };
    if (started.has(o.key) || (e.alert === -1 && !e.self)) continue;
    if (o.start == null) { // all day: a word the evening before
      if (o.date === tomorrow && !(e.date < o.date && !e.repeat) && on(min - 1200)) out.push({ ...base, key: `a|${o.key}`, kind: 'heads-up', loud: Boolean(e.loud), title: `Tomorrow: ${e.title}`, body: e.tag === 'exam' ? 'Pack your bag tonight. Then sleep.' : 'All day.' });
      continue;
    }
    const late = min - (o.start + diffDays(date, o.date) * 1440);
    if (e.self && on(late) && e.alert !== -1) out.push({ ...base, key: `s|${o.key}|${o.start}`, kind: 'start', loud: Boolean(e.loud), body: push(settings.push ?? 'calm', dodged(events, sessions, e, date, min), e) });
    const lead = e.alert ?? (e.self ? 0 : e.tag === 'exam' ? 120 : 15);
    if (lead < 0 || (e.self && lead === 0) || !on(late + lead)) continue;
    out.push({ ...base, key: `f|${o.key}|${o.start}`, kind: 'heads-up', loud: Boolean(e.loud), body: lead === 0 ? 'Now.' : `${clock(o.start)}. In ${length(lead)}.${e.tag === 'exam' && lead === 120 ? ' Pack your things, eat something.' : ''}` });
  }
  for (const h of habits) {
    if (h.time == null || h.paused || !on(min - h.time) || (h.days?.length && !h.days.includes(dow(date)))) continue;
    if (marks.some((m) => m.habit === h.id && m.date === date && m.n >= (h.target || 1))) continue;
    out.push({ key: `h|${h.id}|${date}`, kind: 'habit', habit: h.id, date, title: h.name, body: h.step || 'The small version counts.' });
  }
  const owed = todos.filter((x) => !x.done && x.due === date), loose = owed.filter((x) => x.time == null);
  for (const x of owed) if (x.time != null && on(min - x.time)) out.push({ key: `t|${x.id}|${date}|${x.time}`, kind: 'todo', date, title: x.text, body: 'Due now.' });
  if (loose.length && on(min - (settings.dayStart ?? 540))) out.push({ key: `td|${date}`, kind: 'todo', date, title: loose.length === 1 ? `Due today: ${loose[0].text}` : `${loose.length} due today`, body: loose.length === 1 ? 'Start small.' : loose.slice(0, 4).map((x) => x.text).join(', ') });
  const ask = settings.eveningAt ?? 1320, about = ask < 240 ? addDays(date, -1) : date; // asked after midnight, it is about the day that just ended
  if (settings.evening !== false && on(min - ask) && !days.some((d) => d.id === `d-${about}` && d.mood))
    out.push({ key: `d|${about}`, kind: 'day', date: about, title: about === date ? 'How was today?' : 'How was yesterday?', body: 'One tap. Honest is fine.' });
  for (const s of sessions) {
    if (s.ended || s.kept) continue;
    if (on((at - s.started) / 60000 - 5)) out.push({ key: `five|${s.id}`, kind: 'five', event: s.eventId ?? null, date: s.date, title: "That's five.", body: `${s.title}. You can stop now. Or not.` });
  }
  return out;
}

export async function tick(d, at = Date.now()) {
  const bell = await getMeta(d, 'bell');
  if (!bell?.on && !(await d.prepare('SELECT 1 FROM subs LIMIT 1').first())) return 0;
  const { results } = await d.prepare(
    "SELECT id, kind, data FROM items WHERE deleted = 0 AND (kind IN ('event', 'settings', 'habit', 'alarm', 'dump') OR (kind IN ('session', 'mark', 'day', 'log', 'night') AND mod > ?))").bind(at - 6 * 86400000).all();
  const of = (kind) => results.filter((r) => r.kind === kind).map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  const settings = of('settings')[0] ?? {};
  let now;
  try { now = localNow(settings.tz || 'Asia/Kolkata', at); } catch { now = localNow('Asia/Kolkata', at); }
  let fresh = 0;
  for (const n of due({ events: of('event'), sessions: of('session'), habits: of('habit'), marks: of('mark'), days: of('day'), alarms: of('alarm'), logs: of('log'), nights: of('night'), todos: of('dump'), settings, ...now, at })) if (await addNudge(d, n.key, n.kind === 'alarm' && n.loud ? (n.code = secret(), n) : n)) { fresh++; if (n.loud && bell?.on) await ringBell(d, bell, n); }
  if (fresh) await sendAll(d);
  if (now.min === 240) await d.prepare('DELETE FROM nudges WHERE at < ?').bind(at - 3 * 86400000).run();
  return fresh;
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
  let now; try { now = localNow(rows.find((r) => r.id === 'settings')?.data.tz || 'Asia/Kolkata', at); } catch { now = localNow('Asia/Kolkata', at); }
  const w = wakeUp({ nights, log: log?.data ?? {}, at, date: n.date, min: now.min, alarm: n.alarm }), changes = [write('log', `l-${n.date}`, w.log)];
  if (w.night) { const { id, ...data } = w.night; changes.push(write('night', id, data)); }
  await sync(d, { since: Number.MAX_SAFE_INTEGER, changes });
}
