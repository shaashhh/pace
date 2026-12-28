// Nudges. A cron runs every minute, works out what is due in the owner's timezone,
// and sends an empty push. The device then fetches the text, so nothing about the
// plan passes through Google's or Mozilla's push servers.
import { getMeta, setMeta, Oops } from './db.js';
import { clock, expand, addDays, diffDays, dow, length, ROLL } from '../public/js/time.js';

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

/** What should buzz between two minutes ago and now? Pure, so it can be tested. */
export function due({ events = [], sessions = [], habits = [], marks = [], days = [], settings = {}, date, min, at }) {
  const out = [];
  if (settings.nudges === false) return out;
  const on = (late) => late >= 0 && late <= 2;
  const started = new Set(sessions.map((s) => `${s.eventId}|${s.date}`));
  const tomorrow = addDays(date, 1);
  for (const o of expand(events, date, tomorrow)) {
    const e = o.ev, base = { event: o.id, date: o.date, title: e.title };
    if (started.has(o.key) || (e.alert === -1 && !e.self)) continue;
    if (o.start == null) { // all day: a word the evening before
      if (o.date === tomorrow && !(e.date < o.date && !e.repeat) && on(min - 1200)) out.push({ ...base, key: `a|${o.key}`, kind: 'heads-up', title: `Tomorrow: ${e.title}`, body: e.tag === 'exam' ? 'Pack your bag tonight. Then sleep.' : 'All day.' });
      continue;
    }
    const late = min - (o.start + diffDays(date, o.date) * 1440);
    if (e.self && on(late) && e.alert !== -1) out.push({ ...base, key: `s|${o.key}|${o.start}`, kind: 'start', body: e.step || 'Five minutes. Then you can quit.' });
    const lead = e.alert ?? (e.self ? 0 : e.tag === 'exam' ? 120 : 15);
    if (lead < 0 || (e.self && lead === 0) || !on(late + lead)) continue;
    out.push({ ...base, key: `f|${o.key}|${o.start}`, kind: 'heads-up', body: lead === 0 ? 'Now.' : `${clock(o.start)}. In ${length(lead)}.${e.tag === 'exam' && lead === 120 ? ' Pack your things, eat something.' : ''}` });
  }
  const felt = min < ROLL ? addDays(date, -1) : date; // 2am still belongs to yesterday
  for (const h of habits) {
    if (h.time == null || h.paused || !on(min - h.time) || (h.days?.length && !h.days.includes(dow(felt)))) continue;
    if (marks.some((m) => m.habit === h.id && m.date === felt && m.n >= (h.target || 1))) continue;
    out.push({ key: `h|${h.id}|${felt}`, kind: 'habit', habit: h.id, date: felt, title: h.name, body: h.step || 'The small version counts.' });
  }
  if (settings.evening !== false && on(min - (settings.eveningAt ?? 1320)) && !days.some((d) => d.id === `d-${felt}` && d.mood))
    out.push({ key: `d|${felt}`, kind: 'day', date: felt, title: 'How was today?', body: 'One tap. Honest is fine.' });
  for (const s of sessions) {
    if (s.ended || s.kept) continue;
    if (on((at - s.started) / 60000 - 5)) out.push({ key: `five|${s.id}`, kind: 'five', event: s.eventId ?? null, date: s.date, title: "That's five.", body: `${s.title}. You can stop now. Or not.` });
  }
  return out;
}

export async function tick(d, at = Date.now()) {
  if (!(await d.prepare('SELECT 1 FROM subs LIMIT 1').first())) return 0;
  const { results } = await d.prepare(
    "SELECT id, kind, data FROM items WHERE deleted = 0 AND (kind IN ('event', 'settings', 'habit') OR (kind IN ('session', 'mark', 'day') AND mod > ?))").bind(at - 2 * 86400000).all();
  const of = (kind) => results.filter((r) => r.kind === kind).map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  const settings = of('settings')[0] ?? {};
  let now;
  try { now = localNow(settings.tz || 'Asia/Kolkata', at); } catch { now = localNow('Asia/Kolkata', at); }
  let fresh = 0;
  for (const n of due({ events: of('event'), sessions: of('session'), habits: of('habit'), marks: of('mark'), days: of('day'), settings, ...now, at })) if (await addNudge(d, n.key, n)) fresh++;
  if (fresh) await sendAll(d);
  if (now.min === 240) await d.prepare('DELETE FROM nudges WHERE at < ?').bind(at - 3 * 86400000).run();
  return fresh;
}
