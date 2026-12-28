// Alarms and nights. Used by the server every minute and by the app while it is open.
import { addDays, dow } from './time.js';

/** A loud alarm comes back until it is answered. There is still no snooze. */
export const AGAIN = [0, 2, 5, 9, 14];
export const alarmOn = (a, date) => a.on !== false && (a.date ? a.date === date : !a.days?.length || a.days.includes(dow(date)));
/** When it rings on this date, or null. `only` holds single days that differ: { '2027-01-11': 420 }, or null to skip that day. */
export const changed = (a, date) => a.only?.[date] !== undefined;
export function timeOn(a, date) {
  if (a.on === false) return null;
  if (changed(a, date)) return a.only[date];
  return alarmOn(a, date) ? a.time : null;
}
/** The next time it rings, and the next day it would have if that day was not skipped. */
export function nextRing(a, date, min) {
  for (let i = 0; i <= 370; i++) {
    const d = addDays(date, i), t = timeOn(a, d), skipped = a.on !== false && changed(a, d) && t == null && alarmOn(a, d);
    if (t != null && (i || t > min)) return { date: d, time: t, moved: changed(a, d) && t !== a.time };
    if (skipped && (i || a.time > min)) return { date: d, time: null, skipped: true };
    if (a.date && a.date < d) return null;
  }
  return null;
}
/** a.only with one day set, or put back to normal with undefined. Days gone by are dropped. */
export function onlyOn(a, date, time, now) {
  const only = Object.fromEntries(Object.entries({ ...a.only, [date]: time }).filter(([d, t]) => d >= now && t !== undefined));
  if (time !== undefined && time === (alarmOn(a, date) ? a.time : null)) delete only[date];
  return only;
}
const answered = (logs, id, date) => logs.some((l) => l.id === `l-${date}` && l.answered?.includes(id));

export function ringing({ alarms = [], logs = [], settings = {}, date, min }) {
  const out = [], on = (t) => min - t >= 0 && min - t <= 1;
  if (settings.alarmsOff) return out;
  for (const a of alarms) {
    const at = timeOn(a, date), base = { alarm: a.id, kind: 'alarm', date, loud: Boolean(a.loud), title: a.title || 'Alarm' };
    if (a.id === 'bed') {
      if (at == null || answered(logs, a.id, date)) continue;
      if (on((at + 1410) % 1440)) out.push({ ...base, key: `r|bed|${date}|soon`, title: 'Half an hour', body: 'Finish the episode. Then the phone sleeps somewhere else.' });
      if (on(at)) out.push({ ...base, key: `r|bed|${date}`, title: 'Phone down', body: 'Press Going to sleep, then put it across the room.' });
      continue;
    }
    if (at == null || answered(logs, a.id, date)) continue;
    (a.loud ? AGAIN : [0]).forEach((wait, i) => {
      if (on(at + wait)) out.push({ ...base, key: `r|${a.id}|${date}|${at}|${i}`, body: a.id === 'wake' ? wake(i, settings.name) : '' });
    });
  }
  return out;
}
const wake = (i, name) => [`Morning${name ? `, ${name}` : ''}. Feet on the floor.`, 'Still here. Feet, floor.', 'Sit up. That is the whole task.', 'I can do this all morning.', 'Last one. Up now, or explain it to yourself later.'][i];

/* ---------- nights ---------- */
const HOUR = 3600000;
export const slept = (n) => Math.round(((n.up - n.bed) / HOUR) * 4) / 4;
/** The night still going on. After 16 hours somebody forgot to press the button. */
export const asleep = (nights, at) => nights.filter((n) => !n.up && at - n.bed < 16 * HOUR && at >= n.bed).sort((a, b) => b.bed - a.bed)[0] ?? null;
/** Waking up: what to write in the day's log, and in the night if one was started. */
export function wakeUp({ nights, log, at, date, min, alarm = null }) {
  const n = asleep(nights, at), night = n && { ...n, up: at, date }, out = { ...log, date, up: min };
  if (alarm) out.answered = [...new Set([...(log.answered ?? []), alarm])];
  if (night) out.sleep = slept(night) + nights.filter((x) => x.up && x.date === date && x.id !== n.id).reduce((s, x) => s + slept(x), 0);
  return { night, log: out };
}
