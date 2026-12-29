// The front room. You decide what stands in it.
import { $, closeSheet, fill, h, icon, narrow, reduced, sheet, toast } from './ui.js';
import { setSettings, settings, undoable } from './store.js';
import { dayCount, soon } from './plan.js';
import { nextQuote } from './quotes.js';
import { colorOf } from './colors.js';
import { go } from './calendar.js';
import { clock, dayLabel, DAY_NAMES, dow, today, MONTHS, nowMin, parts } from './time.js';
import { openWindow, register } from './nav.js';
import { nextAlarm, openAlarms } from './ring.js';
import { BLOCKS, DEFAULT, layout } from './blocks.js';

const SIZES = [12, 15, 20, 30, 40, 60], PARTS = [['now', 'Now'], ['habits', 'Habits'], ['body', 'Body'], ['good', 'Good']];
let el = {}, editing = false; const made = new Map();
const greet = () => { const m = nowMin(); return m < 240 ? 'Still up' : m < 720 ? 'Good morning' : m < 1020 ? 'Good afternoon' : m < 1290 ? 'Good evening' : 'Good night'; };
const save = (home, say) => { const undo = undoable(() => setSettings({ home })); if (say) toast(say, undo); draw(); };

/* ---------- the quote, and what is close ---------- */
let quote = null, since = 0, turn = Number(localStorage.getItem('pace-quote') || 0), past = [];
function turnQuote() {
  const s = settings(); quote = nextQuote({ own: s.quotes, off: s.quotesOff, past, min: nowMin(), turn }); since = Date.now();
  localStorage.setItem('pace-quote', String(++turn % 300)); if (quote) past = [...past, quote.text].slice(-20);
}
/** A new one each time Pace is opened or comes back after a while, and every five minutes. Never under somebody's eyes mid-scroll. */
function drawQuote(now = false) {
  if (now || !quote || Date.now() - since > 300000) {
    turnQuote(); el.quote.hidden = !quote; if (!quote) return;
    const n = quote.text.length; el.quote.dataset.size = n > 96 ? 'long' : n > 62 ? 'mid' : 'short';
    fill(el.quote, h('blockquote', {}, quote.text), h('cite', {}, quote.by));
    if (!reduced()) el.quote.animate([{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}
function drawSoon() {
  const l = soon(), when = (x) => (x.n === 0 ? `today${x.start != null ? `, ${clock(x.start)}` : ''}` : x.n === 1 ? `tomorrow${x.start != null ? `, ${clock(x.start)}` : ''}` : `in ${x.n} days`);
  const n = narrow() ? 1 : 2;
  fill(el.soon, l.slice(0, n).map((x) => h('button', { class: x.n <= 2 ? 'close' : '', style: { '--c': colorOf(x.event ?? x.goal) }, onclick: () => (x.goal ? openWindow('goals') : go(x.date, 'day')) }, h('i.dot'), h('b', {}, x.title), h('span', {}, when(x)))), l.length > n && h('button', { 'aria-label': `${l.length - n} more coming up`, onclick: () => go(today(), 'list') }, h('span', {}, `+${l.length - n}`)));
}

function part(k) { el.root.dataset.part = k; localStorage.setItem('pace-part', k); el.tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.part === k))); }
function mount(root) {
  made.clear();
  el = { root, hi: h('div'), quote: h('button.lockin', { 'aria-label': 'Another quote', onclick: () => drawQuote(true) }), soon: h('div.soon'), head: h('header.hello'), pills: h('div.pills'), pad: h('div.sheetpad'), tabs: h('div.ptabs', { role: 'group', 'aria-label': 'Show' }, PARTS.map(([k, t]) => h('button', { 'data-part': k, onclick: () => part(k) }, t))) };
  el.head.append(el.hi, el.quote, el.soon); quote = null;
  el.pad.append(el.tabs);
  root.append(h('div.today', {}, h('div.hero-room', {}, el.head, el.pills), el.pad));
  part(localStorage.getItem('pace-part') || 'now');
}
function wrap(id) {
  const b = BLOCKS[id], inner = h(b.bare ? 'div.bare' : 'section.tcard', { class: b.cls ?? '' });
  const w = h('div.hblock', { 'data-block': id, class: `p-${b.part}` }, inner,
    h('div.veil', { onpointerdown: (e) => lift(e, w) }, h('span.grip', {}, icon('grip'), b.name), h('button.round.small.off', { 'aria-label': `Remove ${b.name}`, onpointerdown: (e) => e.stopPropagation(), onclick: () => { save(layout().filter((x) => x.id !== id), `${b.name} is on the shelf.`); } }, icon('close')),
      h('div.sizes', { onpointerdown: (e) => e.stopPropagation() }, h('button', { 'aria-label': `${b.name}: narrower`, onclick: () => size(id, -1) }, icon('minus')), h('button', { 'aria-label': `${b.name}: wider`, onclick: () => size(id, 1) }, icon('plus'))), h('span.edge', { 'aria-hidden': 'true', onpointerdown: (e) => pull(e, w, id) })));
  b.make?.(inner); w.inner = inner;
  return w;
}
function size(id, d) { save(layout().map((x) => (x.id === id ? { ...x, w: SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(x.w) + d))] ?? 20 } : x))); }

function draw() {
  if (!el.head) return;
  const t = today(), p = parts(t), name = settings().name, c = dayCount(), alarm = nextAlarm();
  fill(el.hi, h('p.eyebrow', {}, `${DAY_NAMES[dow(t)]} ${p.d} ${MONTHS[p.m - 1]}`, h('span', {}, clock(nowMin()))), h('h1', {}, `${greet()}${name ? ',' : '.'}`, name && h('br'), name && `${name}.`));
  drawQuote(); drawSoon();
  fill(el.pills, h('div.pill1', {}, h('i.pie', { style: { '--p': c.all ? c.done / c.all : 0 } }), h('b', {}, `${c.done} of ${c.all}`), h('span', {}, c.all && c.done === c.all ? 'summit' : 'done today')),
    h('button.pill1', { onclick: openAlarms }, '⏰', alarm ? [h('b', {}, clock(alarm.time)), h('span', {}, alarm.date === today() ? alarm.title : dayLabel(alarm.date))] : h('span', {}, 'Alarms')), h('button.pill1.tune', { 'aria-label': 'Edit this page', 'aria-pressed': String(editing), onclick: () => edit(!editing) }, icon('pencil'), h('span', {}, 'Edit page')));
  const home = layout(), want = new Set(home.map((x) => x.id));
  for (const [id, w] of made) if (!want.has(id)) { w.remove(); made.delete(id); }
  let before = el.tabs;
  for (const x of home) {
    let w = made.get(x.id); if (!w) made.set(x.id, w = wrap(x.id));
    w.dataset.w = x.w; w.hidden = !editing && BLOCKS[x.id].when ? !BLOCKS[x.id].when() : false;
    if (before.nextSibling !== w && !held) before.after(w); before = w;
    if (!w.hidden) { try { BLOCKS[x.id].draw(w.inner); } catch (e) { console.error(x.id, e); } }
    if (editing && !w.inner.childElementCount) fill(w.inner, h('h3', {}, BLOCKS[x.id].name), h('p.dim', {}, 'Shows itself when there is something to show.'));
  }
}

/* ---------- making it yours ---------- */
function edit(on) {
  editing = on; el.root.classList.toggle('editing', on); $('.shelfbar')?.remove();
  if (on) document.body.append(h('div.shelfbar', { role: 'toolbar', 'aria-label': 'Edit page' }, h('span', {}, narrow() ? 'Drag by the handle' : 'Drag to move, pull the right edge to resize'), h('button.primary', { onclick: shelf }, icon('plus'), 'Widgets'), h('button', { onclick: () => save(DEFAULT.map((x) => ({ ...x })), 'Back to how it came.') }, 'Reset'), h('button', { onclick: () => edit(false) }, 'Done')));
  draw();
}
function shelf() {
  const list = h('div.shelf');
  const paint = () => { const on = new Set(layout().map((x) => x.id)); fill(list, Object.entries(BLOCKS).sort(([a], [b]) => Number(on.has(a)) - Number(on.has(b))).map(([id, b]) => h('button', { class: on.has(id) ? 'on' : '', 'aria-pressed': String(on.has(id)), onclick: () => {
    const has = on.has(id); setSettings({ home: has ? layout().filter((x) => x.id !== id) : [...layout(), { id, w: b.w }] }); draw(); paint();
    if (!has) { part(b.part); requestAnimationFrame(() => { const w = made.get(id); w?.scrollIntoView({ block: 'center' }); w?.classList.add('fresh'); setTimeout(() => w?.classList.remove('fresh'), 1600); }); }
  } }, h('span.face', { style: { '--c': 'var(--lamp)' } }, b.face), h('span', {}, h('b', {}, b.name), h('small', {}, b.say)), h('span.mark', {}, icon(on.has(id) ? 'check' : 'plus'))))); };
  paint();
  sheet(h('div.card.shelfcard', {}, h('header', {}, h('h2', {}, 'Widgets'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), h('p.dim', {}, 'Tap to put one on the page or take it off.'), list), { label: 'Widgets', wide: true });
}
/** Neighbours slide out of the way instead of jumping. */
function settle(fn) {
  const list = [...el.pad.querySelectorAll('.hblock')], was = new Map(list.map((x) => [x, x.getBoundingClientRect()])); fn();
  if (reduced()) return;
  for (const x of list) { if (x === held?.w) continue; const a = was.get(x), b = x.getBoundingClientRect(); if (a.left !== b.left || a.top !== b.top) x.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 210, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
}
let held = null;
function lift(e, w) {
  if (!editing || e.button || held || (e.pointerType !== 'mouse' && !e.target.closest('.grip'))) return;
  e.preventDefault(); const r = w.getBoundingClientRect(); held = { w, gx: e.clientX - r.left, gy: e.clientY - r.top, x: e.clientX, y: e.clientY }; w.classList.add('carried');
  const place = () => { w.style.transform = 'none'; const q = w.getBoundingClientRect(); w.style.transform = `translate(${held.x - held.gx - q.left}px, ${held.y - held.gy - q.top}px) scale(1.02)`; };
  const move = (ev) => {
    held.x = ev.clientX; held.y = ev.clientY; place();
    const over = document.elementsFromPoint(held.x, held.y).map((x) => x.closest?.('.hblock')).find((x) => x && x !== w && !x.hidden); if (!over || over === held.last) { if (!over) held.last = null; return; }
    const all = [...el.pad.querySelectorAll('.hblock')], later = all.indexOf(w) < all.indexOf(over); held.last = over; settle(() => (later ? over.after(w) : over.before(w))); place();
  };
  const roll = () => { if (!held) return; const s = el.root.getBoundingClientRect(), z = 70, d = held.y > s.bottom - z ? held.y - (s.bottom - z) : held.y < s.top + z ? held.y - (s.top + z) : 0; if (d) { el.root.scrollTop += d * 0.2; place(); } requestAnimationFrame(roll); };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); w.classList.remove('carried'); w.style.transform = ''; held = null;
    const order = [...el.pad.querySelectorAll('.hblock')].map((x) => x.dataset.block), by = new Map(layout().map((x) => [x.id, x])); if (order.join() !== [...by.keys()].join()) save(order.map((id) => by.get(id)), 'Moved.');
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); requestAnimationFrame(roll);
}
function pull(e, w, id) { // the right edge: snaps to the widths that fit
  e.preventDefault(); e.stopPropagation(); const pad = el.pad.getBoundingClientRect(), unit = (pad.width - 40) / 60, left = w.getBoundingClientRect().left; let now = +w.dataset.w; w.classList.add('carried');
  const move = (ev) => { const n = (ev.clientX - left) / unit, near = SIZES.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a)); if (near !== now) settle(() => { w.dataset.w = now = near; }); };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); w.classList.remove('carried'); if (now !== layout().find((x) => x.id === id)?.w) save(layout().map((x) => (x.id === id ? { ...x, w: now } : x)), 'Resized.'); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
register('today', { mount, draw, leave: () => { editing = false; $('.shelfbar')?.remove(); made.clear(); el = {}; } });
