// Reading and writing .ics files, the format Google Calendar and colleges use.
import { addDays, diffDays, dow, isDate, makeDate, nowMin, occursOn, today } from './time.js';
import { guessTag, SELF_START } from './tags.js';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const plain = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
const hash = (s) => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { a = (a * 33) ^ s.charCodeAt(i); b = (b * 33) ^ s.charCodeAt(i); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

/** "20270111T083000Z" -> { date, min } in this device's time. min is null for a whole day. */
function when(v) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(v.trim());
  if (!m) return null;
  if (!m[4]) { const date = makeDate(+m[1], +m[2], +m[3]); return isDate(date) ? { date, min: null } : null; }
  if (m[7]) { const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])); return { date: today(d), min: nowMin(d) }; }
  return { date: makeDate(+m[1], +m[2], +m[3]), min: +m[4] * 60 + +m[5] };
}
function rule(v, date) {
  const r = Object.fromEntries(v.split(';').map((x) => x.split('='))), freq = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' }[r.FREQ];
  if (!freq) return null;
  const out = { freq, interval: Math.max(1, +r.INTERVAL || 1) };
  if (freq === 'weekly') out.days = r.BYDAY ? r.BYDAY.split(',').map((d) => DAYS.indexOf(d.slice(-2))).filter((d) => d >= 0).sort() : [dow(date)];
  if (r.UNTIL) out.until = when(r.UNTIL)?.date;
  else if (+r.COUNT) { let n = +r.COUNT, d = date; for (let i = 0; i < 4000; i++, d = addDays(d, 1)) if (occursOn({ date, start: 0, repeat: out }, d) && !--n) { out.until = d; break; } }
  if (!out.until) delete out.until;
  return out;
}

/** Text of an .ics file -> [{ id, data }]. The same file twice gives the same ids. */
export function readIcs(text) {
  const out = []; let ev = null, depth = 0;
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') { ev = { ex: [] }; depth = 0; continue; }
    if (!ev) continue;
    if (line.startsWith('BEGIN:')) { depth++; continue; }
    if (line === 'END:VEVENT') { const e = finish(ev); if (e) out.push(e); ev = null; continue; }
    if (line.startsWith('END:')) { depth--; continue; }
    if (depth) continue;
    const i = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/), key = line.slice(0, i).split(';')[0].toUpperCase(), v = line.slice(i + 1);
    if (key === 'EXDATE') ev.ex.push(...v.split(',')); else ev[key] ??= v;
  }
  return out;
}
function finish(e) {
  const a = when(e.DTSTART ?? ''); if (!a || e.STATUS === 'CANCELLED') return null;
  const b = when(e.DTEND ?? ''), title = plain(e.SUMMARY ?? '').slice(0, 200) || 'Untitled', tag = guessTag(title), p = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(e.DURATION ?? '');
  const mins = b && b.min != null ? diffDays(a.date, b.date) * 1440 + b.min - a.min : p ? (+(p[1] ?? 0) * 7 + +(p[2] ?? 0)) * 1440 + +(p[3] ?? 0) * 60 + +(p[4] ?? 0) : 60;
  const single = Boolean(e['RECURRENCE-ID']);
  return { id: `ics-${hash((e.UID ?? title + e.DTSTART) + (single ? e['RECURRENCE-ID'] : ''))}`, data: {
    title, date: a.date, start: a.min, dur: a.min == null ? 0 : Math.min(1440, Math.max(5, mins)), days: a.min == null && b ? Math.max(1, Math.min(60, diffDays(a.date, b.date))) : 1, tag, self: SELF_START.has(tag), step: '',
    notes: [plain(e.LOCATION ?? ''), plain(e.DESCRIPTION ?? '')].filter(Boolean).join('\n').slice(0, 2000), repeat: e.RRULE && !single ? rule(e.RRULE, a.date) : null, except: e.ex.map((x) => when(x)?.date).filter(Boolean) } };
}

export function writeIcs(events) {
  const d = (s) => s.replace(/-/g, ''), t = (date, min) => { const x = addDays(date, Math.floor(min / 1440)), m = min % 1440; return `${d(x)}T${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}00`; }, esc = (s) => String(s ?? '').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
  const fold = (l) => l.replace(/(.{70})(?=.)/gu, '$1\r\n '), out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pace//Pace//EN'];
  for (const e of events) {
    out.push('BEGIN:VEVENT', `UID:${e.id}@pace`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `SUMMARY:${esc(e.title)}`);
    if (e.start == null) out.push(`DTSTART;VALUE=DATE:${d(e.date)}`, `DTEND;VALUE=DATE:${d(addDays(e.date, e.days || 1))}`); else out.push(`DTSTART:${t(e.date, e.start)}`, `DTEND:${t(e.date, e.start + e.dur)}`);
    if (e.notes) out.push(`DESCRIPTION:${esc(e.notes)}`);
    if (e.repeat) out.push(`RRULE:FREQ=${e.repeat.freq.toUpperCase()};INTERVAL=${e.repeat.interval || 1}${e.repeat.freq === 'weekly' && e.repeat.days?.length ? `;BYDAY=${e.repeat.days.map((x) => DAYS[x]).join()}` : ''}${e.repeat.until ? `;UNTIL=${d(e.repeat.until)}T235959` : ''}`);
    for (const x of e.except ?? []) out.push(e.start == null ? `EXDATE;VALUE=DATE:${d(x)}` : `EXDATE:${t(x, e.start)}`);
    out.push('END:VEVENT');
  }
  return [...out, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
