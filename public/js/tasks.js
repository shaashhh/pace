// The to-do list, thinking only: reading a line, sorting, repeating. No screen here, so it can be tested.
// A to-do is a `dump` row: { text, tag, at, due?, time?, star?, steps?, notes?, note?, repeat?, today?, minutes?, done?, doneAt? }
import { addDays, diffDays, occursOn, today, toMin } from './time.js';
import { readText, sure } from './parse.js';
import { cleanRepeat } from './actions.js';
import { guessTag } from './tags.js';

/** "submit lab report friday 5pm!" and what it means. Several lines or plans give several. When unsure, the words are kept as they are. */
export function readTodo(line, t) {
  const star = /(?:^!+|\s!+$|!+$)/.test(line.trim()), text = line.trim().replace(/^!+\s*|\s*!+$/g, '').replace(/^(?:to-?do|task)\s*[:,-]\s*/i, '');
  if (!text) return [];
  const plain = { text: text[0].toUpperCase() + text.slice(1), tag: guessTag(text), ...(star ? { star } : {}) }, read = readText(text, t);
  if (!read.length || read.some((a) => !['add_event', 'add_dump'].includes(a.type)) || !sure(text, read)) return [plain];
  return read.map((a) => {
    if (a.type === 'add_dump') return { text: a.text, tag: guessTag(a.text), ...(a.minutes ? { minutes: a.minutes } : {}), ...(star ? { star } : {}) };
    const repeat = cleanRepeat(a.repeat), x = { text: a.title, tag: a.tag, due: a.date, ...(a.start ? { time: toMin(a.start) } : {}), ...(repeat ? { repeat } : {}), ...(star ? { star } : {}) };
    if (repeat?.freq === 'weekly' && repeat.days.length) x.due = nextOn(repeat, a.date, addDays(a.date, -1)) ?? a.date;
    return x;
  });
}
const nextOn = (repeat, from, after) => { for (let i = 1; i <= 800; i++) { const d = addDays(after, i); if (d >= from && occursOn({ date: from, repeat }, d)) return d; } return null; };
/** When a repeating to-do comes back after it is ticked: never in the past, never the same day. */
export function nextDue(x, t) { return x.repeat && x.due ? nextOn(x.repeat, x.due, x.due > t ? x.due : t) : null; }

/** Is this one for today? */
export const isToday = (x, t) => x.today === t || x.due === t;
const order = (a, b) => Number(Boolean(b.star)) - Number(Boolean(a.star)) || (a.due ?? '9') .localeCompare(b.due ?? '9') || (a.time ?? 1441) - (b.time ?? 1441) || (b.at ?? 0) - (a.at ?? 0);
/** [[key, name, items]], empty ones left out. */
export function group(list, t) {
  const open = list.filter((x) => !x.done), late = (x) => x.due && x.due < t && x.today !== t, week = addDays(t, 7);
  const g = [['late', 'Slipped by', open.filter(late)], ['today', 'Today', open.filter((x) => !late(x) && isToday(x, t))],
    ['week', 'Next seven days', open.filter((x) => x.due && x.due > t && x.due <= week && x.today !== t)], ['later', 'Later', open.filter((x) => x.due && x.due > week && x.today !== t)], ['any', 'Whenever', open.filter((x) => !x.due && x.today !== t)]];
  return g.map(([k, n, l]) => [k, n, l.sort(order)]).filter(([, , l]) => l.length);
}
/** The few that matter most now, for the widget. */
export const topOf = (list, t, n = 4) => group(list, t).sort((a, b) => ['today', 'late', 'week', 'any', 'later'].indexOf(a[0]) - ['today', 'late', 'week', 'any', 'later'].indexOf(b[0])).flatMap(([, , l]) => l).slice(0, n);
export const lately = (list, t) => list.filter((x) => x.done && (!x.doneAt || diffDays(today(new Date(x.doneAt)), t) <= 14)).sort((a, b) => (b.doneAt ?? b.at ?? 0) - (a.doneAt ?? a.at ?? 0));
