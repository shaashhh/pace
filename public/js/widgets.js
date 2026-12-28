// The touchable things on Today: a glass, a dial, chips.
import { embers, fill, h, svg, toast } from './ui.js';
import { undoable } from './store.js';
import { logOf, moved, setLog, studied } from './plan.js';
import { addDays, DAY_NAMES, dow, feltDay, length } from './time.js';
import { tipped } from './charts.js';

const week = () => Array.from({ length: 7 }, (_, i) => addDays(feltDay(), i - 6));
/** Seven little columns, today last. */
export function spark(read, max, fmt, color) {
  const v = week().map((d) => [d, read(d)]), top = Math.max(max, ...v.map((x) => x[1] ?? 0));
  return h('div.spark', { style: { '--c': color } }, v.map(([d, x]) => h('div', { class: x == null ? 'none' : '', ...tipped(x == null ? 'Not logged' : fmt(x), DAY_NAMES[dow(d)]) }, h('i', { style: { height: `${x == null ? 0 : Math.max(5, (x / top) * 100)}%` } }), h('small', {}, DAY_NAMES[dow(d)][0]))));
}
const save = (set, say) => { const undo = undoable(() => setLog(feltDay(), set)); if (say) toast(say, undo); };

export function glass() {
  const n = logOf(feltDay()).water ?? 0, goal = 8, up = Math.min(1, n / goal), y = 92 - up * 74;
  return h('div.glasswrap', {}, h('button.glassbtn', { 'aria-label': `Water, ${n} of ${goal} glasses. Add one`, onclick: (e) => { save({ water: n + 1 }); if (n + 1 === goal) { embers(e.currentTarget, '#7cc4ee'); toast('Eight. Your kidneys noticed.'); } } },
    svg('svg', { viewBox: '0 0 80 104' }, svg('defs', {}, svg('clipPath', { id: 'cup' }, svg('path', { d: 'M12 8H68L61 94Q60 98 56 98H24Q20 98 19 94Z' })), svg('linearGradient', { id: 'wet', x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': '#8fd0f5' }), svg('stop', { offset: 1, 'stop-color': '#3f7fb5' }))),
      svg('path', { class: 'cup', d: 'M12 8H68L61 94Q60 98 56 98H24Q20 98 19 94Z' }), n > 0 && svg('g', { 'clip-path': 'url(#cup)' }, svg('path', { class: 'wave', d: `M-80 ${y}q10 -5 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0V110H-80Z`, fill: 'url(#wet)' })), svg('path', { class: 'shine', d: 'M20 16L25 84' }), svg('path', { class: 'straw', d: 'M50 60L61 -4' }))),
  h('div', {}, h('b.num3', {}, String(n)), h('small', {}, `of ${goal} glasses`), n > 0 && h('button.link', { onclick: () => save({ water: n - 1 }) }, 'One less')));
}

/** A half circle you drag. Arrow keys work too. */
export function dial({ value, max, step = 0.5, label, color, unit = 'h', goal, set }) {
  const R = 62, C = Math.PI * R, at = (v) => { const a = Math.PI * (1 - Math.min(1, v / max)); return [80 + Math.cos(a) * R, 78 - Math.sin(a) * R]; };
  let v = value ?? 0;
  const arc = svg('path', { class: 'arc', d: 'M18 78A62 62 0 0 1 142 78' }), knob = svg('circle', { class: 'knob', r: 10 }), big = h('b.num3');
  const show = () => { arc.setAttribute('stroke-dasharray', `${(Math.min(max, v) / max) * C} ${C * 2}`); const [x, y] = at(v); knob.setAttribute('cx', x); knob.setAttribute('cy', y); fill(big, value == null && !live ? '–' : String(v), h('span', {}, unit)); el.setAttribute('aria-valuenow', v); };
  let live = false, wait;
  const g = goal != null && at(goal);
  const el = h('div.dial', { role: 'slider', tabIndex: 0, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': max, style: { '--c': color } }, svg('svg', { viewBox: '0 0 160 92' }, svg('path', { class: 'rail2', d: 'M18 78A62 62 0 0 1 142 78' }), arc, g && svg('circle', { class: 'goaldot', cx: g[0], cy: g[1], r: 2.6 }), knob), big);
  const put_ = (x) => { live = true; v = Math.max(0, Math.min(max, Math.round(x / step) * step)); show(); };
  const move = (e) => { const r = el.firstChild.getBoundingClientRect(), a = Math.atan2(((78 / 92) * r.height + r.top) - e.clientY, e.clientX - (r.left + r.width / 2)); put_((1 - Math.max(0, Math.min(Math.PI, a < -Math.PI / 2 ? Math.PI : a)) / Math.PI) * max); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.dataset.drag = '1'; move(e); });
  el.addEventListener('pointermove', (e) => { if (el.dataset.drag) move(e); });
  const end = () => { if (!el.dataset.drag) return; delete el.dataset.drag; set(v); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); put_(v + d * step); clearTimeout(wait); wait = setTimeout(() => set(v), 700); });
  show();
  return el;
}

const say = {
  sleep: (v) => (v < 5 ? 'Thin. Be kind to today.' : v < 7 ? 'Workable.' : v <= 9 ? 'Good. That helps everything else.' : 'Long one. You needed it.'),
  screen: (v, y) => (y != null && v < y ? `${Math.round((y - v) * 10) / 10}h less than yesterday.` : v <= 3 ? 'That is a small number for you.' : 'Logged. Looking at it honestly is the hard part.'),
};
let kind = 'Gym', mins = 30;
const MOVES = ['Gym', 'Walk', 'Run', 'Sport', 'Yoga', 'Cycle'];
export const CARDS = {
  sleep: ['Sleep', 'drag the dial', () => [dial({ value: logOf(feltDay()).sleep, max: 12, label: 'Hours slept', color: '#a99bea', goal: 8, set: (v) => save({ sleep: v }, say.sleep(v)) }), spark((d) => logOf(d).sleep, 8, (v) => `${v}h`, '#a99bea')]],
  screen: ['Screen time', 'your phone knows', () => [dial({ value: logOf(feltDay()).screen, max: 14, label: 'Hours of screen time', color: '#f08a6c', set: (v) => save({ screen: v }, say.screen(v, logOf(addDays(feltDay(), -1)).screen)) }), spark((d) => logOf(d).screen, 6, (v) => `${v}h`, '#f08a6c')]],
  water: ['Water', 'tap the glass', () => [glass(), spark((d) => logOf(d).water, 8, (v) => `${v} glasses`, '#6fb8e6')]],
  study: ['Studied', 'the timer adds itself', () => { const n = studied(feltDay()); return [h('div.studied', {}, h('b.num3', {}, n >= 60 ? `${Math.floor(n / 60)}h${n % 60 ? ` ${n % 60}` : ''}` : String(n), n < 60 && h('span', {}, 'min')), h('div.chips', {}, [15, 25, 50].map((m) => h('button', { onclick: (e) => { embers(e.currentTarget); save({ study: (logOf(feltDay()).study ?? 0) + m }, `${m} more. It counts even if nobody timed it.`); } }, `+${m}`)))), spark((d) => studied(d) || null, 60, length, '#e8b04a')]; }],
  move: ['Movement', () => { const n = moved(feltDay()); return n ? `${length(n)} today` : 'any kind counts'; }, () => [h('div.mover', {}, h('div.chips', {}, MOVES.map((m) => h('button', { 'aria-pressed': String(kind === m), onclick: () => { kind = m; again('move'); } }, m))), h('div.chips', {}, [10, 20, 30, 45, 60].map((m) => h('button', { 'aria-pressed': String(mins === m), onclick: () => { mins = m; again('move'); } }, `${m} min`))),
    h('div.row', {}, h('button.primary', { onclick: (e) => { embers(e.currentTarget, '#4dbba7'); save({ moves: [...(logOf(feltDay()).moves ?? []), { type: kind, mins }] }, `${kind}, ${mins} minutes. Body says thanks.`); } }, 'Log it'))), spark((d) => moved(d) || null, 45, length, '#4dbba7')]],
};
const live = new Map();
export function card(k) {
  const el = h('section.tcard', { 'data-card': k });
  live.set(k, el); again(k);
  return el;
}
export function again(k) { const el = live.get(k), [t, hint, body] = CARDS[k]; if (el && !el.querySelector('[data-drag]')) fill(el, h('header', {}, h('h3', {}, t), h('small', {}, typeof hint === 'function' ? hint() : hint)), body()); }
