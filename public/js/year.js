// The colour of a day, and the wall of them.
import { closeSheet, embers, fill, h, icon, sheet, toast } from './ui.js';
import { all, settings, undoable } from './store.js';
import { dayCount, dayOf, setDay } from './plan.js';
import { addDays, dayLabel, DAY_NAMES, daysInMonth, diffDays, dow, today, makeDate, MONTHS, parts } from './time.js';
import { MOODS } from './tags.js';
import { hideTip, showTip } from './charts.js';
import { nav, openWindow, register } from './nav.js';
import { go } from './calendar.js';

/* ---------- the three dots at the top of every window ---------- */
export function colorDay(date, mood, from) {
  const was = dayOf(date)?.mood, next = was === mood ? null : mood;
  const undo = undoable(() => setDay(date, { mood: next }));
  if (next) embers(from, MOODS[mood].color);
  toast(next ? { good: 'Good. Kept.', ok: "So-so is most days. Kept.", bad: 'Rough. Kept. Tomorrow is a clean square.' }[mood] : 'Unmarked.', undo);
}
export function drawMood() {
  const el = document.querySelector('#mood');
  if (!el) return;
  const d = today(), now = dayOf(d)?.mood, c = nav.at === 'today' && dayCount(), how = c && (c.all ? `${c.done} of ${c.all} done today` : 'Nothing asked of today');
  fill(el, c && [h('button.piebtn', { 'aria-label': how, title: how, onclick: () => toast(`${how}.`) }, h('span.pie', { style: { '--p': c.all ? c.done / c.all : 0 } })), h('button.pen', { 'aria-label': 'Edit this page', title: 'Edit this page', 'aria-pressed': String(Boolean(nav.editing)), onclick: () => nav.edit?.() }, icon('pencil'))],
    Object.entries(MOODS).map(([k, m]) => h('button', { style: { '--c': m.color }, 'aria-pressed': String(now === k), 'aria-label': `Today was ${m.name.toLowerCase()}`, title: m.name, onclick: (e) => colorDay(d, k, e.currentTarget) }, h('i'))));
}
export function openDay(date) {
  const day = dayOf(date), note = h('textarea', { rows: 3, maxLength: 300, placeholder: 'One line about it, if you want', 'aria-label': 'One line about the day' });
  note.value = day?.note ?? '';
  const future = date > today();
  const save = (mood) => { const undo = undoable(() => setDay(date, { mood, note: note.value.trim() })); closeSheet(); toast('Kept.', undo); };
  sheet(h('div.card', {}, h('header', {}, h('p.eyebrow', {}, DAY_NAMES[dow(date)]), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
    h('h2', {}, dayLabel(date).replace(/^./, (c) => c.toUpperCase())),
    future ? h('p.dim', {}, "Hasn't happened yet.") : [h('div.moods', {}, Object.entries(MOODS).map(([k, m]) => h('button', { style: { '--c': m.color }, 'aria-pressed': String(day?.mood === k), onclick: () => save(day?.mood === k ? null : k) }, h('i'), m.name))), note],
    h('div.row', {}, !future && h('button.primary', { onclick: () => save(day?.mood ?? null) }, 'Keep'), h('button', { onclick: () => { closeSheet(); go(date, 'day'); } }, 'Open in calendar'))), { label: 'Day' });
}

/* ---------- the wall ---------- */
let year = parts(today()).y, thisYear = year, fresh = true, root, wall, side;
const mount = (el, bar) => {
  fresh = true;
  year = parts(today()).y;
  root = el;
  bar.append(h('h1', { id: 'title' }), h('div.nav', {}, h('button.round', { 'aria-label': 'Year before', onclick: () => { year--; fresh = true; draw(); } }, icon('left')), h('button.round', { 'aria-label': 'Year after', onclick: () => { year++; fresh = true; draw(); } }, icon('right'))));
  wall = h('div.wall', { onpointerleave: hideTip }); side = h('div.tally');
  el.append(wall, side);
};
/** Biggest square that lets n of them fill the space. */
function fit(n, w, hh, gap) {
  let best = { size: 0, cols: 1 };
  for (let cols = 7; cols <= 60; cols++) { const rows = Math.ceil(n / cols), size = Math.min((w - gap * (cols - 1)) / cols, (hh - gap * (rows - 1)) / rows); if (size > best.size) best = { size, cols }; }
  return best;
}
function draw() {
  if (!wall) return;
  const y = parts(today()).y; if (y !== thisYear) { if (year === thisYear) { year = y; fresh = true; } thisYear = y; }
  fill(document.querySelector('#title'), h('strong', {}, String(year)));
  const first = makeDate(year, 1, 1), n = daysInMonth(year, 2) === 29 ? 366 : 365, now = today(), days = new Map(all('day').map((d) => [d.date, d])), red = settings().redDays;
  const w = wall.clientWidth, hh = wall.clientHeight, gap = 2, phone = w < 600;
  const { size, cols } = phone ? { cols: 16, size: (w - gap * 15) / 16 } : fit(n, w, hh, gap);
  wall.style.gridTemplateColumns = `repeat(${cols}, ${Math.floor(size * 100) / 100}px)`; wall.style.gap = gap + 'px';
  wall.style.gridAutoRows = Math.floor(size * 100) / 100 + 'px';
  const tally = { good: 0, ok: 0, bad: 0 };
  fill(wall, ...Array.from({ length: n }, (_, i) => {
    const date = addDays(first, i), d = days.get(date), p = parts(date), mood = d?.mood ?? (red && date < now && date >= (settings().from ?? now) ? 'bad' : null);
    if (d?.mood) tally[d.mood]++;
    const say = `${DAY_NAMES[dow(date)].slice(0, 3)} ${p.d} ${MONTHS[p.m - 1]}`, what = d?.mood ? MOODS[d.mood].name + (d.note ? `. ${d.note}` : '') : date > now ? 'Not yet' : 'Unmarked';
    return h('button.sq', { class: [mood ? 'on' : '', date === now ? 'now' : date > now ? 'ahead' : '', fresh ? 'in' : ''].join(' '), 'aria-label': `${say}, ${what}`,
      style: { '--c': mood ? MOODS[mood].color : null, '--i': `${(i % cols) * 9 + Math.floor(i / cols) * 22}ms` }, onclick: () => { hideTip(); openDay(date); },
      onpointermove: (e) => showTip(e.clientX, e.clientY, say, what), onfocus: (e) => { if (e.currentTarget.matches(':focus-visible')) { const r = e.currentTarget.getBoundingClientRect(); showTip(r.left + size / 2, r.top, say, what); } }, onblur: hideTip });
  }));
  const marked = tally.good + tally.ok + tally.bad, gone = Math.max(0, Math.min(n, diffDays(first, now)));
  fill(side, ...Object.entries(MOODS).map(([k, m]) => h('div', { style: { '--c': m.color } }, h('i'), h('b', {}, String(tally[k])), h('span', {}, m.name))),
    h('p.dim', {}, !marked ? 'Colour today with the dots at the top. The wall fills itself, one square a day.' : tally.good >= tally.bad ? `${n - gone} squares still dark.` : `${n - gone} squares still dark. None of them know about the red ones.`));
  fresh = false;
}
let t;
addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => nav.at === 'year' && draw(), 150); });
register('year', { mount, draw, leave: () => { wall = null; hideTip(); } });
export const openYear = () => openWindow('year');
