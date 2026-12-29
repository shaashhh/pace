// Dates are "YYYY-MM-DD" strings and times are minutes after midnight, always in
// the owner's local time. Shared by the browser and the server.

export const DAY = 86400000;
export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const pad = (n) => String(n).padStart(2, '0');
const utc = (d) => { const [y, m, x] = d.split('-').map(Number); return Date.UTC(y, m - 1, x); };
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

export const makeDate = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const today = (now = new Date()) => makeDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
export const nowMin = (now = new Date()) => now.getHours() * 60 + now.getMinutes();
/** Someone awake at 2am is still on yesterday. Habits and day colours turn over at 4am. */
export const ROLL = 240;
export const feltDay = (now = new Date()) => (nowMin(now) < ROLL ? addDays(today(now), -1) : today(now));
export const addDays = (d, n) => fromUtc(utc(d) + n * DAY);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
export const dow = (d) => new Date(utc(d)).getUTCDay();
export const parts = (d) => { const [y, m, x] = d.split('-').map(Number); return { y, m, d: x }; };
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const monthEnd = (d) => { const p = parts(d); return makeDate(p.y, p.m, daysInMonth(p.y, p.m)); };
export const weekStartOf = (d, first = 1) => addDays(d, -((dow(d) - first + 7) % 7));

export function addMonths(d, n) {
  const p = parts(d);
  const i = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(i / 12), m = (i % 12) + 1;
  return makeDate(y, m, Math.min(p.d, daysInMonth(y, m)));
}

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const p = parts(s);
  return p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= daysInMonth(p.y, p.m);
}

/** "16:30" -> 990. Returns null when it is not a time. "24:00" is allowed as an end. */
export function toMin(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const v = +m[1] * 60 + +m[2];
  return +m[2] < 60 && v <= 1440 ? v : null;
}
export const toHHMM = (min) => { const v = ((min % 1440) + 1440) % 1440; return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`; };

/** 990 -> "4:30pm" */
export function clock(min) {
  const v = ((min % 1440) + 1440) % 1440, h = Math.floor(v / 60), m = v % 60;
  return `${h % 12 || 12}${m ? ':' + pad(m) : ''}${h < 12 ? 'am' : 'pm'}`;
}
export function span(start, dur) {
  const a = clock(start), b = clock(start + dur);
  return a.slice(-2) === b.slice(-2) && dur < 720 ? `${a.slice(0, -2)}–${b}` : `${a}–${b}`;
}
export function length(min) {
  min = Math.max(0, Math.round(min));
  const h = Math.floor(min / 60), m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m} min`;
}
export function dayLabel(d, t = today()) {
  const n = diffDays(t, d);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  const p = parts(d);
  const short = `${DAY_NAMES[dow(d)].slice(0, 3)} ${p.d} ${MONTHS[p.m - 1].slice(0, 3)}`;
  return p.y === parts(t).y ? short : `${short} ${p.y}`;
}

/** Does this event happen on this date? */
export function occursOn(ev, date) {
  if (ev.except && ev.except.includes(date)) return false;
  const r = ev.repeat;
  if (!r) {
    if (date === ev.date) return true;
    return ev.start == null && ev.days > 1 && date > ev.date && diffDays(ev.date, date) < ev.days;
  }
  if (date < ev.date || (r.until && date > r.until)) return false;
  const every = Math.max(1, r.interval || 1);
  switch (r.freq) {
    case 'daily': return diffDays(ev.date, date) % every === 0;
    case 'weekly': {
      const days = r.days?.length ? r.days : [dow(ev.date)];
      if (!days.includes(dow(date))) return false;
      return (diffDays(weekStartOf(ev.date, 1), weekStartOf(date, 1)) / 7) % every === 0;
    }
    case 'monthly': {
      const a = parts(ev.date), b = parts(date);
      return a.d === b.d && ((b.y - a.y) * 12 + b.m - a.m) % every === 0;
    }
    case 'yearly': {
      const a = parts(ev.date), b = parts(date);
      return a.d === b.d && a.m === b.m && (b.y - a.y) % every === 0;
    }
  }
  return false;
}

/** One event as one line for the assistant. A repeating one is a single line, however often it happens. */
export function eventLine(ev) {
  const hm = (m) => `${pad(Math.floor((m % 1440) / 60))}:${pad(m % 60)}`, time = ev.start == null ? `all day${ev.days > 1 ? ` for ${ev.days} days` : ''}` : `${hm(ev.start)}-${hm(ev.start + ev.dur)}`, r = ev.repeat;
  if (!r) return `${ev.id} | ${ev.date} ${time} | ${ev.title} | ${ev.tag}`;
  const every = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.freq];
  return `${ev.id} | REPEATS every ${r.interval > 1 ? `${r.interval} ${every}s` : every}${r.freq === 'weekly' ? ` on ${(r.days?.length ? r.days : [dow(ev.date)]).map((d) => WEEKDAYS[d]).join(' ')}` : ''} ${time}, from ${ev.date}${r.until ? ` until ${r.until}` : ''}${ev.except?.length ? `, not on ${ev.except.slice(-6).join(' ')}` : ''} | ${ev.title} | ${ev.tag}`;
}

/** Every occurrence from `from` to `to` inclusive, all-day first, then by time. */
export function expand(events, from, to) {
  const out = [];
  for (const ev of events) {
    if (ev.date > to) continue;
    if (!ev.repeat && addDays(ev.date, Math.max(1, ev.days || 1) - 1) < from) continue;
    for (let d = ev.date > from ? ev.date : from; d <= to; d = addDays(d, 1)) {
      if (occursOn(ev, d)) out.push({ key: `${ev.id}|${d}`, id: ev.id, date: d, start: ev.start, dur: ev.dur || 0, ev });
      else if (!ev.repeat && d > addDays(ev.date, Math.max(1, ev.days || 1))) break;
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start ?? -1) - (b.start ?? -1) || b.dur - a.dur));
}

/** First gaps of `dur` minutes. Looks forward from (date, from) for `horizon` days. */
export function freeSlots(events, { date, from = 0, dur, dayStart, dayEnd, count = 3, horizon = 7, perDay = count, gap = 10 }) {
  const slots = [];
  const occ = expand(events, addDays(date, -1), addDays(date, horizon)).filter((o) => o.start != null);
  for (let i = 0; i <= horizon && slots.length < count; i++) {
    const d = addDays(date, i);
    const busy = occ
      .map((o) => { const off = diffDays(d, o.date) * 1440; return [o.start + off, o.start + o.dur + off]; })
      .filter(([a, b]) => b > 0 && a < 1440 * 2)
      .sort((a, b) => a[0] - b[0]);
    let t = Math.max(dayStart, i === 0 ? Math.ceil(from / 15) * 15 : 0), here = 0;
    const end = dayEnd <= dayStart ? dayEnd + 1440 : dayEnd;
    while (t + dur <= end && slots.length < count && here < perDay) {
      const hit = busy.find(([a, b]) => t < b + gap && t + dur + gap > a);
      if (hit) { t = Math.max(t + 15, Math.ceil((hit[1] + gap) / 15) * 15); continue; }
      slots.push(t >= 1440 ? { date: addDays(d, 1), start: t - 1440 } : { date: d, start: t });
      here++;
      t += Math.max(dur + gap, 120);
      t = Math.ceil(t / 15) * 15;
    }
  }
  return slots;
}
