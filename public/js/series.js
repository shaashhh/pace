// Changing a repeating event from one day onwards, or all of it. Pure, so it can be tested.
import { addDays, diffDays } from './time.js';

/** scope 'all' or 'later'. `set` may move the day: { date, start, dur }. Returns { patch, create }. */
export function reseries(ev, date, set, scope) {
  const shift = set.date ? diffDays(date, set.date) : 0, { date: _, ...rest } = set;
  const repeat = { ...ev.repeat, ...(ev.repeat.days ? { days: ev.repeat.days.map((d) => (((d + shift) % 7) + 7) % 7).sort() } : {}), ...(ev.repeat.until ? { until: addDays(ev.repeat.until, shift) } : {}) };
  const except = (ev.except ?? []).map((d) => addDays(d, shift));
  if (scope === 'all' || date <= ev.date) return { patch: { ...rest, date: addDays(ev.date, shift), repeat, except }, create: null };
  const { id, ...copy } = ev, from = addDays(date, shift);
  return { patch: { repeat: { ...ev.repeat, until: addDays(date, -1) } }, create: { ...copy, ...rest, date: from, repeat, except: except.filter((d) => d >= from) } };
}

/** Puts bars on lanes so none overlap. items: [{ a, b }] as inclusive day numbers. Adds `lane`. */
export function lanes(items) {
  const rows = [];
  for (const it of items) { let l = 0; while (rows[l]?.some((x) => x.a <= it.b && x.b >= it.a)) l++; (rows[l] ??= []).push(it); it.lane = l; }
  return items;
}

/** Side by side columns for overlapping blocks; each then grows into any free room on its right. */
export function columns(items) {
  items.sort((x, y) => x.top - y.top || y.size - x.size);
  let group = [], end = -1;
  const hit = (x, y) => x.top < y.top + y.size && y.top < x.top + x.size;
  const close = () => { const n = Math.max(0, ...group.map((x) => x.col)) + 1; for (const x of group) { x.cols = n; x.wide = 1; while (x.col + x.wide < n && !group.some((y) => y !== x && y.col === x.col + x.wide && hit(x, y))) x.wide++; } group = []; };
  for (const it of items) { if (it.top >= end) { close(); end = -1; } let c = 0; while (group.some((x) => x.col === c && hit(x, it))) c++; it.col = c; group.push(it); end = Math.max(end, it.top + it.size); }
  close();
  return items;
}

/** Free stretches of at least `min` minutes between busy [from, to] pairs, inside [a, b]. */
export function gaps(busy, a, b, min = 30) {
  const out = []; let t = a;
  for (const [x, y] of [...busy].sort((p, q) => p[0] - q[0])) { if (x - t >= min) out.push([t, Math.min(x, b)]); t = Math.max(t, y); if (t >= b) break; }
  if (b - t >= min) out.push([t, b]);
  return out.filter(([x, y]) => y - x >= min);
}
