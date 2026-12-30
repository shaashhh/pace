// The front room. You decide what stands in it.
import { $, closeSheet, fill, h, icon, narrow, reduced, sheet, toast } from './ui.js';
import { setSettings, settings, undoable } from './store.js';
import { drawMood } from './year.js';
import { nextQuote } from './quotes.js';
import { clock, DAY_NAMES, dow, today, MONTHS, nowMin, parts } from './time.js';
import { nav, register } from './nav.js';
import { BLOCKS, DEFAULT, layout, TINY } from './blocks.js';
import { pushCard } from './push.js';

const SIZES = [12, 15, 20, 30, 40, 45, 60], GAP = 16, STEP = 8, PARTS = [['now', 'Now'], ['habits', 'Habits'], ['body', 'Body'], ['good', 'Good']];
let el = {}, editing = false; const made = new Map();
const greet = () => { const m = nowMin(); return m < 240 ? 'Still up' : m < 720 ? 'Good morning' : m < 1020 ? 'Good afternoon' : m < 1290 ? 'Good evening' : 'Good night'; };
const save = (home, say) => { const undo = undoable(() => setSettings({ home })); if (say) toast(say, undo); draw(); };

/* ---------- the quote ---------- */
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
function part(k) { el.root.dataset.part = k; localStorage.setItem('pace-part', k); el.tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.part === k))); }
function mount(root) {
  addEventListener('resize', later); document.fonts?.ready.then(later); root.addEventListener('input', later);
  made.clear(); nav.edit = () => edit(!editing);
  el = { root, hi: h('div'), quote: h('button.lockin', { 'aria-label': 'Another quote', onclick: () => drawQuote(true) }), head: h('header.hello'), pad: h('div.sheetpad'), tabs: h('div.ptabs', { role: 'group', 'aria-label': 'Show' }, PARTS.map(([k, t]) => h('button', { 'data-part': k, onclick: () => part(k) }, t))) };
  el.head.append(el.hi, el.quote); quote = null;
  el.pad.append(el.ask = h('div.askrow', { hidden: true }), el.tabs);
  root.append(h('div.today', {}, h('div.hero-room', {}, el.head), el.pad));
  part(localStorage.getItem('pace-part') || 'now');
}
function wrap(id, tiny) {
  const b = BLOCKS[id], can = Boolean(TINY[id]), stop = (e) => e.stopPropagation(), inner = tiny ? h('button.tinybox', { onclick: (e) => (TINY[id].tap ? TINY[id].tap(e.currentTarget) : pop(id)) }) : h(b.bare ? 'div.bare' : 'section.tcard', { class: b.cls ?? '' });
  const w = h('div.hblock', { 'data-block': id, class: `p-${b.part} ${tiny ? 'tiny' : ''}` }, inner,
    h('div.veil', { onpointerdown: (e) => lift(e, w) }, h('span.grip', { title: b.name }, icon('grip'), !tiny && b.name), h('button.round.small.off', { 'aria-label': `Remove ${b.name}`, onpointerdown: stop, onclick: () => { save(layout().filter((x) => x.id !== id), `${b.name} is on the shelf.`); } }, icon('close')),
      h('div.sizes', { onpointerdown: stop }, can && h('button.toicon', { 'aria-label': tiny ? `${b.name}: back to a widget` : `${b.name}: make it an icon`, title: tiny ? 'Back to a widget' : 'Make it an icon', onclick: () => change(id, { tiny: !tiny, h: null }) }, icon(tiny ? 'grow' : 'shrink')), !tiny && [h('button', { 'aria-label': `${b.name}: narrower`, onclick: () => size(id, -1) }, icon('minus')), h('button', { 'aria-label': `${b.name}: wider`, onclick: () => size(id, 1) }, icon('plus'))]),
      ['right', 'bottom', 'corner'].map((d) => h(`span.pullr2.${d}`, { 'aria-hidden': 'true', title: d === 'corner' ? 'Drag to resize. Double-click for its natural height' : '', onpointerdown: (e) => pull(e, w, id, d), ondblclick: () => change(id, { h: null }) }))));
  if (!tiny) b.make?.(inner);
  w.inner = inner; w.tiny = tiny;
  return w;
}
const change = (id, set, say) => save(layout().map((x) => { if (x.id !== id) return x; const y = { ...x, ...set }; for (const k of ['h', 'tiny']) if (!y[k]) delete y[k]; return y; }), say);
function size(id, d) {
  const x = layout().find((q) => q.id === id), next = d > 0 ? SIZES.find((s) => s > x.w) : SIZES.findLast((s) => s < x.w);
  if (next) change(id, { w: next }); else if (d < 0 && TINY[id]) change(id, { tiny: true, h: null });
}

/* ---------- opened from an icon ---------- */
let popped = null;
function pop(id) {
  const b = BLOCKS[id], inner = h(b.bare ? 'div.bare' : 'section.tcard', { class: b.cls ?? '' }); b.make?.(inner);
  sheet(h('div.card.popcard', { onclick: () => setTimeout(() => { if (nav.at !== 'today') closeSheet(); }) }, h('button.round.small.popclose', { 'aria-label': 'Close', onclick: closeSheet }, icon('close')), inner), { label: b.name, onclose: () => { if (popped?.inner === inner) popped = null; draw(); } });
  popped = { id, inner }; b.draw(inner);
}

/* ---------- where everything goes ---------- */
const span60 = (w) => (narrow() ? 60 : innerWidth > 1240 ? w : w < 18 ? 20 : w < 23 ? 30 : w > 37 && w < 46 ? 60 : w); // smaller laptops get wider blocks
/**
 * Untouched pages are laid out by CSS alone. Once something has a height of its own or is an icon,
 * rows become fine steps and each block is told how many it needs; the ones left alone still share
 * the height of their row, as before.
 */
/** Measuring makes the page shorter for a moment, and the browser would pull the scroll along. */
function still(fn) { const at = el.root?.scrollTop; fn(); if (el.root && el.root.scrollTop !== at) el.root.scrollTop = at; }
const arrange = () => still(settleRows), draw = () => still(paint);
function settleRows() {
  if (!el.pad?.isConnected) return;
  const home = new Map(layout().map((x) => [x.id, x])), list = [...el.pad.querySelectorAll('.hblock')].filter((w) => !w.hidden && w.offsetParent), unit = (el.pad.clientWidth - 40) / 60, small = narrow();
  for (const w of list) { const x = home.get(w.dataset.block); if (!x) continue; w.cols = w.tiny ? Math.ceil(100 / unit) : span60(w.now?.w ?? x.w); w.style.setProperty('--w', w.cols); w.tall = small || w.tiny ? null : w.now ? w.now.h : x.h ?? null; w.classList.toggle('sized', Boolean(w.tall)); }
  const free = !small && list.some((w) => w.tiny || w.tall); el.pad.classList.toggle('loose', free);
  if (free) {
    el.pad.classList.add('measuring'); for (const w of [...list, el.ask]) w.natural = w.hidden ? 0 : (w.inner ?? w).offsetHeight; el.pad.classList.remove('measuring');
    let line = [], used = 0; const level = () => { const m = Math.max(0, ...line.map((w) => w.natural)); line.forEach((w) => { w.px = m; }); line = []; used = 0; };
    for (const w of list) { if (used + w.cols > 60) level(); used += w.cols; if (w.tiny) w.px = 96; else if (w.tall) w.px = w.tall; else line.push(w); }
    level(); for (const w of list) w.style.gridRow = `span ${Math.ceil((w.px + GAP) / STEP)}`;
    el.ask.style.gridRow = `span ${Math.ceil((el.ask.natural + GAP) / STEP)}`;
  } else for (const w of [...list, el.ask]) { w.style.gridRow = ''; w.natural = null; }
  for (const w of list) if (!w.tiny && BLOCKS[w.dataset.block].rows) stock(w);
}
/** A list shows as many lines as its box has room for: more in a tall one, fewer in a short one. */
function stock(w) {
  const b = BLOCKS[w.dataset.block], lines = () => [...w.inner.querySelectorAll(b.rows)], l = lines(); if (!l.length) return;
  const box = w.inner.getBoundingClientRect(), pad = parseFloat(getComputedStyle(w.inner).paddingBottom) || 0, end = () => Math.max(...[...w.inner.children].map((c) => c.getBoundingClientRect().bottom)), floor = box.bottom - pad + 1;
  const top = l[0].getBoundingClientRect().top, cols = l.filter((x) => Math.abs(x.getBoundingClientRect().top - top) < 2).length, tall = l.length > cols ? l[cols].getBoundingClientRect().top - top : l[0].offsetHeight + 6;
  let n = Math.max(cols, (Math.ceil(l.length / cols) + (small() ? 0 : Math.floor((floor - end()) / tall))) * cols);
  if (n === l.length) return;
  b.draw(w.inner, n);
  while (!small() && n > cols && end() > floor && lines().length) b.draw(w.inner, n -= cols);
}
const small = () => narrow();

function paint() {
  if (!el.head) return;
  const t = today(), p = parts(t), name = settings().name;
  fill(el.hi, h('p.eyebrow', {}, `${narrow() ? DAY_NAMES[dow(t)].slice(0, 3) : DAY_NAMES[dow(t)]} ${p.d} ${narrow() ? MONTHS[p.m - 1].slice(0, 3) : MONTHS[p.m - 1]}`, h('span', {}, clock(nowMin()))), h('h1', {}, `${greet()}${name ? ',' : '.'}`, name && h('br'), name && `${name}.`));
  el.quote.classList.toggle('gone', Boolean(settings().noQuote)); if (!settings().noQuote) drawQuote();
  const ask = pushCard(draw); el.ask.hidden = !ask || editing; fill(el.ask, ask);
  const home = layout(), want = new Set(home.map((x) => x.id));
  for (const [id, w] of made) if (!want.has(id)) { w.remove(); made.delete(id); }
  let before = el.tabs;
  for (const x of home) {
    const tiny = Boolean(x.tiny && TINY[x.id]); let w = made.get(x.id); if (w && w.tiny !== tiny) { w.remove(); w = null; } if (!w) made.set(x.id, w = wrap(x.id, tiny));
    w.hidden = !editing && BLOCKS[x.id].when ? !BLOCKS[x.id].when() : false;
    if (before.nextSibling !== w && !held) before.after(w); before = w;
    if (!w.hidden) { try { if (tiny) { const say = TINY[x.id].say?.() ?? ''; w.inner.setAttribute('aria-label', `${BLOCKS[x.id].name}${say !== '' ? `, ${say}` : ''}`); fill(w.inner, h('span.tface', {}, BLOCKS[x.id].face), say !== '' && h('b', {}, say), h('small', {}, BLOCKS[x.id].name)); } else BLOCKS[x.id].draw(w.inner); } catch (e) { console.error(x.id, e); } }
    if (editing && !w.inner.childElementCount) fill(w.inner, h('h3', {}, BLOCKS[x.id].name), h('p.dim', {}, 'Shows itself when there is something to show.'));
  }
  if (popped?.inner.isConnected) BLOCKS[popped.id].draw(popped.inner);
  arrange();
}

/* ---------- making it yours ---------- */
function edit(on) {
  editing = nav.editing = on; drawMood(); el.root.classList.toggle('editing', on); $('.shelfbar')?.remove();
  if (on) document.body.append(h('div.shelfbar', { role: 'toolbar', 'aria-label': 'Edit page' }, h('span', {}, narrow() ? 'Drag by the handle' : 'Drag to move, pull an edge or corner to resize'), h('button.primary', { onclick: shelf }, icon('plus'), 'Widgets'), h('button.quotebtn', { onclick: (e) => { const off = !settings().noQuote; setSettings({ noQuote: off }); e.currentTarget.textContent = off ? 'Show quote' : 'Hide quote'; draw(); } }, settings().noQuote ? 'Show quote' : 'Hide quote'), h('button', { onclick: () => save(DEFAULT.map((x) => ({ ...x })), 'Back to how it came.') }, 'Reset'), h('button', { onclick: () => edit(false) }, 'Done')));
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
  for (const x of list) { if (x === held?.w || x.classList.contains('pulling')) continue; const a = was.get(x), b = x.getBoundingClientRect(); if (a.left !== b.left || a.top !== b.top) x.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 210, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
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
/** Pulling an edge or the corner. Widths lean towards the ones that line up, heights towards the natural one; pulled very small, a widget that can becomes an icon. */
function pull(e, w, id, dir) {
  e.preventDefault(); e.stopPropagation(); if (e.button) return;
  const x = layout().find((q) => q.id === id), unit = (el.pad.getBoundingClientRect().width - 40) / 60, from = w.tiny ? { w: 12, h: null } : { w: x.w, h: x.h ?? null }; let now = { ...from }, icon_ = w.tiny;
  const natural = w.natural ?? w.inner.offsetHeight, sy = el.root.scrollTop, x0 = e.clientX, y0 = e.clientY, cols = w.cols, high = w.inner.offsetHeight; // counted from where the hand started: the block itself may move while it grows
  w.classList.add('pulling'); document.body.classList.add(`pull-${dir}`);
  const move = (ev) => {
    const n = cols + (ev.clientX - x0) / unit, near = SIZES.find((s) => Math.abs(s - n) < 0.8), tall = high + ev.clientY - y0 + (el.root.scrollTop - sy), next = { ...now };
    if (dir !== 'bottom') next.w = near ?? Math.max(12, Math.min(60, Math.round(n)));
    if (dir !== 'right') next.h = Math.abs(tall - natural) < 14 ? null : Math.max(96, Math.round(tall / STEP) * STEP);
    const tiny = Boolean(TINY[id]) && (dir === 'right' ? n < 9 : dir === 'bottom' ? tall < 70 : n < 9 || tall < 70);
    w.classList.toggle('willtiny', tiny && !w.tiny); icon_ = tiny;
    if (next.w === now.w && next.h === now.h) return;
    now = next; if (!w.tiny) { w.now = now; settle(arrange); }
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); w.classList.remove('pulling', 'willtiny'); document.body.classList.remove(`pull-${dir}`); delete w.now;
    if (icon_ && !w.tiny) return change(id, { tiny: true, h: null }, 'An icon now. Tap it to open.');
    if (icon_ || (now.w === from.w && now.h === from.h && !w.tiny)) return arrange();
    change(id, { ...now, tiny: false }, 'Resized.');
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
let soonTimer; const later = () => { clearTimeout(soonTimer); soonTimer = setTimeout(arrange, 120); };
register('today', { mount, draw, leave: () => { removeEventListener('resize', later); editing = nav.editing = false; nav.edit = null; $('.shelfbar')?.remove(); made.clear(); el = {}; } });
