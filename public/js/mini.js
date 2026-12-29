// A small month. Used beside the calendar, in the year view and on Today.
import { h, icon } from './ui.js';
import { settings } from './store.js';
import { events } from './plan.js';
import { addDays, addMonths, dayLabel, DAY_NAMES, daysInMonth, dow, expand, makeDate, MONTHS, parts, today, weekStartOf } from './time.js';
import { TAGS } from './tags.js';

/** month: any day in it. from/to: a stretch to mark. pick(date), turn(n) and name(date) are what clicks do. */
export function mini(month, { from, to, pick, turn, name, list }) {
  const p = parts(month), first = makeDate(p.y, p.m, 1), n = daysInMonth(p.y, p.m), start = weekStartOf(first, settings().weekStart), last = addDays(first, n - 1), t = today(), busy = new Map();
  for (const o of list ?? expand(events(), first, last)) { const b = busy.get(o.date) ?? { n: 0, tag: null }; b.n++; if (o.ev.tag === 'exam') b.tag = 'exam'; busy.set(o.date, b); }
  const cells = Math.ceil((((dow(first) - settings().weekStart + 7) % 7) + n) / 7) * 7;
  return h('div.minical', {}, h('header', {}, h('button.mname', { onclick: () => name?.(first) }, MONTHS[p.m - 1], !turn ? '' : h('span', {}, ` ${p.y}`)), turn && h('button.round.small', { 'aria-label': 'Month before', onclick: () => turn(addMonths(first, -1)) }, icon('left')), turn && h('button.round.small', { 'aria-label': 'Month after', onclick: () => turn(addMonths(first, 1)) }, icon('right'))),
    h('div.mdays', {}, Array.from({ length: 7 }, (_, i) => h('span', {}, DAY_NAMES[(i + settings().weekStart) % 7][0])), Array.from({ length: cells }, (_, i) => {
      const d = addDays(start, i), b = busy.get(d); if (d < first || d > last) return h('span');
      return h('button', { class: `${d === t ? 'now' : d < t ? 'gone' : ''} ${from && d >= from && d <= to ? 'inside' : ''}`, 'data-date': d, 'aria-label': `${dayLabel(d)}${b ? `, ${b.n} planned` : ''}`, onclick: () => pick(d) }, String(parts(d).d), b && h('i', { style: { '--k': Math.min(4, b.n), ...(b.tag ? { background: TAGS.exam.color } : {}) } }));
    })));
}
