// Everything you do to the calendar with a finger, a mouse or the keyboard.
import { $, h, menu, narrow, toast } from './ui.js';
import { get, patch, put, remove, undoable } from './store.js';
import { addDays, clock, dayLabel, diffDays, expand, length, span, today } from './time.js';
import { TAGS } from './tags.js';
import { color, drawCalendar, fine, go, place, range, snapTo, step, view } from './calendar.js';
import { del, editEvent, openEvent, quickAdd } from './event.js';
import { reseries } from './series.js';

let D = null, sel = null, held = null, last = null;
export const dragging = () => Boolean(D?.on);
export const picked = () => sel;
export function select(o) { if (sel === o?.key) return; sel = o?.key ?? null; document.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); if (sel) document.querySelectorAll(`[data-key="${CSS.escape(sel)}"]`).forEach((x) => x.classList.add('sel')); }
/** The selected occurrence as it is now, if it still exists. */
const chosen = () => { if (!sel) return null; const [id, date] = sel.split('|'), ev = get(id); return ev ? expand([ev], date, date).find((o) => o.key === sel) ?? null : null; };

/* ---------- where is the pointer? ---------- */
const inside = (r, x, y) => x >= r.left && x < r.right && y >= r.top && y < r.bottom;
function where(x, y) {
  const s = $('.scroll');
  if (!s) { // month: a cell
    const c = [...document.querySelectorAll('.cell')].find((q) => inside(q.getBoundingClientRect(), x, y)); return c && { el: c, date: c.dataset.date, whole: true };
  }
  const r = s.getBoundingClientRect(), cols = [...document.querySelectorAll('.col')], c = cols.find((q) => { const b = q.getBoundingClientRect(); return x >= b.left && x < b.right; });
  if (!c || !inside({ left: r.left, right: r.right, top: r.top - 130, bottom: r.bottom + 60 }, x, y)) return null;
  if (y < r.top) { const slot = $(`.slot[data-date="${c.dataset.date}"]`); return { el: slot, date: c.dataset.date, whole: true, i: cols.indexOf(c) }; }
  return { el: c, date: c.dataset.date, min: ((y - c.getBoundingClientRect().top) / view.hour) * 60, i: cols.indexOf(c) };
}

/* ---------- one drag, whatever is being dragged ---------- */
function begin(e, d) {
  if (e.button || D) return;
  const touch = e.pointerType !== 'mouse', handle = touch && d.kind !== 'move' && d.kind !== 'make' && d.kind !== 'span';
  D = { ...d, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch, on: false, alt: e.altKey, fine: e.shiftKey, rect: e.currentTarget?.getBoundingClientRect?.() };
  D.hold = touch && !handle ? setTimeout(() => { if (D) { lift(); navigator.vibrate?.(14); } }, 320) : 0;
  if (handle) lift();
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', cancel); addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true);
  document.addEventListener('touchmove', stay, { passive: false });
}
const stay = (e) => { if (D?.on) e.preventDefault(); };
function lift() {
  D.on = true; document.body.classList.add('dragging', `drag-${D.kind}`);
  const l = $('.hoverline'); if (l) l.hidden = true;
  getSelection()?.removeAllRanges();
  dress(); tick();
}
/** Fades the original and prepares what follows the pointer. Runs again after the week turns under a drag. */
function dress() {
  if (D.o) document.querySelectorAll(`[data-key="${CSS.escape(D.o.key)}"]`).forEach((x) => x.classList.add('lifted'));
  D.shadow = $('.liftlayer')?.appendChild(h('div.block.held', { hidden: true, style: { '--c': D.color } }, h('b', {}, D.title), h('small')));
  if (!D.float) D.float = document.body.appendChild(h('div.floating', { hidden: true, style: { '--c': D.color } }, D.title));
}
function onMove(e) {
  if (!D) return;
  D.x = e.clientX; D.y = e.clientY; D.alt = e.altKey; D.fine = e.shiftKey;
  if (!D.on) { if (Math.hypot(D.x - D.x0, D.y - D.y0) < (D.touch ? 9 : 4)) return; if (D.touch) return stop(); lift(); }
  aim();
}
function onKey(e) {
  if (!D) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return cancel(); }
  if (e.key === 'Alt' || e.key === 'Shift') { e.preventDefault(); D.alt = e.altKey; D.fine = e.shiftKey; if (D.on) aim(); }
}
/** Works out where things would land and shows it. */
function aim() {
  const w = where(D.x, D.y), s = D.fine ? 5 : snapTo(), round = (m) => Math.round(m / s) * s;
  D.to = null;
  if (w) D.to = ({
    move: () => (w.whole ? { date: addDays(w.date, -D.lag), start: view.mode === 'month' ? D.o.start : null, dur: view.mode === 'month' ? D.o.dur : 0 } : { date: w.date, start: Math.max(0, Math.min(1440 - s, round(w.min - D.grip))), dur: D.o.dur || 60 }),
    item: () => (w.whole ? { date: w.date, start: null, dur: 0 } : { date: w.date, start: Math.max(0, Math.min(1440 - s, round(w.min - 8))), dur: D.dur }),
    top: () => { if (w.whole) return D.to0; const end = D.o.start + D.o.dur, a = Math.max(0, Math.min(end - 5, round(w.min))); return { date: D.o.date, start: a, dur: end - a }; },
    end: () => { if (w.whole) return D.to0; const m = round(w.min) + Math.max(0, diffDays(D.o.date, w.date)) * 1440; return { date: D.o.date, start: D.o.start, dur: Math.max(5, Math.min(1440, m - D.o.start)) }; },
    make: () => { const m = w.whole ? 0 : round(w.min), a = Math.max(0, Math.min(D.from, m)), b = Math.min(1440, Math.max(D.from + s, m)); return { date: D.date, start: a, dur: b - a }; },
    span: () => { const [a, b] = w.date < D.date ? [w.date, D.date] : [D.date, w.date]; return { date: a, start: null, dur: 0, days: diffDays(a, b) + 1 }; },
    days: () => ({ date: D.o.date, start: null, dur: 0, days: Math.max(1, diffDays(D.o.date, w.date) + 1) }),
  })[D.kind]();
  D.to0 = D.to ?? D.to0;
  show(w);
}
function show(w) {
  const t = D.to, days = range(), timed = t && t.start != null && $('.scroll');
  document.querySelectorAll('.landing').forEach((x) => x.classList.remove('landing'));
  if (D.shadow) {
    const i = t ? days.indexOf(t.date) : -1; D.shadow.hidden = !timed || i < 0;
    if (!D.shadow.hidden) { const st = D.shadow.style; st.setProperty('--t', t.start); st.setProperty('--s', t.dur); st.left = `${(i / days.length) * 100}%`; st.width = `calc(${100 / days.length}% - 4px)`; D.shadow.lastChild.textContent = `${span(t.start, t.dur)}${D.kind === 'move' || D.kind === 'item' ? '' : `, ${length(t.dur)}`}`; D.shadow.classList.toggle('copy', D.kind === 'move' && D.alt); D.shadow.classList.toggle('slim', (t.dur / 60) * view.hour < 40); }
  }
  if (t && !timed) { const n = t.days ?? (D.o?.start == null ? D.o?.ev.days ?? 1 : 1); for (let i = 0; i < n; i++) document.querySelectorAll(`.cell[data-date="${addDays(t.date, i)}"], .slot[data-date="${addDays(t.date, i)}"]`).forEach((x) => x.classList.add('landing')); }
  const loose = !timed && ['move', 'item', 'span', 'days'].includes(D.kind); D.float.hidden = !loose;
  if (loose) { D.float.style.transform = `translate(${D.x + 12}px, ${D.y + 10}px)`; D.float.textContent = `${D.title}${t ? `, ${dayLabel(t.date)}${t.days > 1 ? ` to ${dayLabel(addDays(t.date, t.days - 1))}` : ''}` : ''}${D.kind === 'move' && D.alt ? ' (copy)' : ''}`; }
  document.body.classList.toggle('nodrop', !w);
}
/** Scrolls near the edges, and turns the page when a block is held at the side. */
function tick() {
  if (!D?.on) return;
  const s = $('.scroll'), c = $('#calendar')?.getBoundingClientRect();
  if (s && D.kind !== 'span' && D.kind !== 'days') { const r = s.getBoundingClientRect(), z = 36; let d = D.y > r.bottom - z ? D.y - (r.bottom - z) : D.y < r.top + z && D.y > r.top - 6 ? D.y - (r.top + z) : 0;
    if (!d) D.free = true; else if (!D.free && (Math.sign(D.y - D.y0) !== Math.sign(d) || Math.abs(D.y - D.y0) < 12)) d = 0; // picked up near the edge is not asking to scroll
    if (d && D.x > r.left && D.x < r.right) { const was = s.scrollTop; s.scrollTop += Math.sign(d) * Math.min(20, 1 + Math.abs(d) * 0.28); if (s.scrollTop !== was) aim(); } }
  if (c && !D.touch && (D.kind === 'move' || D.kind === 'item')) {
    const left = $('.scroll') ? $('.scroll').getBoundingClientRect().left + 22 : c.left + 130, right = ($('.calside:not([hidden])')?.getBoundingClientRect().left ?? c.right) - 22, side = D.x > right && D.x < right + 60 && D.kind === 'move' ? 1 : D.x < left && D.x > left - 70 ? -1 : 0;
    if (!side) D.wait = 0; else if (!D.wait) D.wait = performance.now(); else if (performance.now() - D.wait > 650) { D.wait = performance.now() + 250; const on = D; D = null; on.shadow?.remove(); step(side); D = on; dress(); aim(); }
  }
  D.raf = requestAnimationFrame(tick);
}
function stop() {
  const d = D; if (!d) return null;
  D = null; clearTimeout(d.hold); cancelAnimationFrame(d.raf); d.shadow?.remove(); d.float?.remove();
  document.querySelectorAll('.lifted, .landing').forEach((x) => x.classList.remove('lifted', 'landing')); document.body.classList.remove('dragging', 'nodrop', `drag-${d.kind}`);
  removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', cancel); removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true); document.removeEventListener('touchmove', stay);
  return d;
}
function cancel() { const d = stop(); if (d?.on) drawCalendar(); }
function onUp() {
  const d = stop(); if (!d) return;
  if (!d.on) return d.tap?.(d);
  const eat = (e) => { if (!e.detail) return; e.stopPropagation(); e.preventDefault(); }; // the click that follows a drag is not a click
  addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60);
  if (!d.to) return drawCalendar();
  d.drop(d.to, d);
}

/* ---------- blocks and chips ---------- */
export function grab(e, o, kind) {
  e.stopPropagation();
  const w = where(e.clientX, e.clientY), el = e.currentTarget;
  if (kind === 'move' && e.pointerType === 'mouse') e.preventDefault();
  el.focus?.({ preventScroll: true });
  begin(e, { kind, o, title: o.ev.title, color: color(o.ev)['--c'], grip: w?.min != null && o.start != null ? w.min - o.start + diffDays(o.date, w.date) * 1440 : 0, lag: w ? diffDays(o.date, w.date) : 0, to0: { date: o.date, start: o.start, dur: o.dur, days: o.ev.days },
    tap: () => { select(o); openEvent(o, el.getBoundingClientRect()); }, drop: (to, d) => land(o, to, d) });
}
const says = (to) => cap(to.start == null ? `${dayLabel(to.date)}${to.days > 1 ? ` to ${dayLabel(addDays(to.date, to.days - 1))}` : ', all day'}` : `${dayLabel(to.date)}, ${span(to.start, to.dur)}`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
function land(o, to, d) {
  const set = { date: to.date, start: to.start, dur: to.start == null ? 0 : to.dur, ...(to.days ? { days: to.days } : {}) }, same = set.date === o.date && set.start === o.start && (o.start == null || set.dur === o.dur) && (!to.days || to.days === o.ev.days);
  if (d.kind === 'move' && d.alt) return copyTo(o.ev, set);
  if (same) return drawCalendar();
  change(o, set, says({ ...to, days: to.days ?? (o.start == null && to.start == null ? o.ev.days : 1) }));
}
/** Changes one occurrence, and for repeating ones offers the rest afterwards instead of asking first. */
export function change(o, set, text) {
  let id; const undo = undoable(() => { id = place(o, set); });
  sel = `${id}|${set.date ?? o.date}`;
  const again = (scope) => () => { undo(); const { patch: p, create } = reseries(o.ev, o.date, { date: o.date, ...set }, scope), back = undoable(() => { patch(o.id, p); if (create) put('event', create); }); drawCalendar(); toast(scope === 'all' ? 'All of them.' : 'From here on.', back); };
  drawCalendar(); toast(o.ev.repeat ? `Just this one: ${text}` : cap(text), undo, null, o.ev.repeat ? [['From here on', again('later')], ['All of them', again('all')]] : []);
}
function copyTo(ev, set) { const { id, repeat, except, ...rest } = ev; let made; const undo = undoable(() => { made = put('event', { ...rest, repeat: null, ...set }); }); sel = `${made}|${set.date}`; drawCalendar(); toast('Copied.', undo); }
/** Something with no time yet, dragged in from the tray. */
export function carry(e, item) { begin(e, { kind: 'item', title: item.title, dur: item.dur, color: (TAGS[item.tag] ?? TAGS.other).color, drop: (to) => { const undo = undoable(() => item.land(to)); drawCalendar(); toast(says(to) + '.', undo); }, tap: item.tap }); }

/* ---------- empty space ---------- */
export function stamp(e, kind) {
  const w = where(e.clientX, e.clientY); if (!w || e.button) return;
  e.stopPropagation(); if (e.pointerType === 'mouse') e.preventDefault();
  document.activeElement?.blur?.(); select(null);
  if (kind === 'grid' && !w.whole) {
    const s = snapTo(), from = Math.floor(w.min / s) * s, slot = Math.floor(w.min / Math.max(s, 30)) * Math.max(s, 30); last = { date: w.date, start: slot };
    return begin(e, { kind: 'make', date: w.date, from, title: 'New', color: 'var(--lamp)', tap: () => fresh({ date: w.date, start: fine()[1] < 30 ? from : slot, dur: 60 }), drop: (to) => fresh(to) });
  }
  last = { date: w.date, start: null };
  begin(e, { kind: 'span', date: w.date, title: 'New', color: 'var(--lamp)', tap: () => (narrow() && view.mode === 'month' ? go(w.date, 'day') : fresh({ date: w.date, start: null })), drop: (to) => fresh(to) });
}
/** Keeps the outline on the calendar while its name is being typed. */
function fresh(to) {
  drawCalendar();
  const i = range().indexOf(to.date), over = $('.liftlayer'); let box = null;
  if (to.start != null && over && i >= 0) { box = over.appendChild(h('div.block.held.waiting', { style: { '--c': 'var(--lamp)', '--t': to.start, '--s': to.dur, left: `${(i / range().length) * 100}%`, width: `calc(${100 / range().length}% - 4px)` } }, h('b', {}, 'New'), h('small', {}, span(to.start, to.dur)))); }
  const cells = Array.from({ length: to.days ?? 1 }, (_, k) => document.querySelector(`.cell[data-date="${addDays(to.date, k)}"], .slot[data-date="${addDays(to.date, k)}"]`)).filter(Boolean), cell = cells.at(-1); if (!box) cells.forEach((c) => c.classList.add('landing'));
  quickAdd(to, (box ?? cell)?.getBoundingClientRect(), { box, onclose: () => { box?.remove(); cells.forEach((c) => c.classList.remove('landing')); } });
}

/* ---------- right click ---------- */
export function blockMenu(e, o) {
  e.preventDefault(); e.stopPropagation(); if (D) cancel(); select(o);
  const later = (n) => change(o, { date: addDays(o.date, n) }, `${dayLabel(addDays(o.date, n))}${o.start == null ? '' : `, ${span(o.start, o.dur)}`}`);
  const dots = h('div.dots8', { role: 'group', 'aria-label': 'Kind' }, Object.entries(TAGS).map(([k, t]) => h('button', { title: t.name, 'aria-label': t.name, 'aria-pressed': String(o.ev.tag === k), style: { '--c': t.color }, onclick: () => { m.shut(); toast(`${t.name}.`, undoable(() => patch(o.id, { tag: k }))); } }, h('i')))), m = menu({ x: e.clientX, y: e.clientY }, [dots, 'line',
    { label: 'Open', hint: 'Enter', fn: () => openEvent(o, D0(o)) }, { label: 'Edit', icon: 'pencil', fn: () => editEvent(o) }, { label: 'Duplicate', hint: 'Ctrl D', icon: 'copy', fn: () => twin(o) }, { label: 'Copy', hint: 'Ctrl C', fn: () => { held = { ev: o.ev, start: o.start, dur: o.dur }; toast('Copied. Right-click a time to paste.'); } }, 'line',
    { label: 'Tomorrow', fn: () => later(1) }, { label: 'Next week', fn: () => later(7) }, { label: o.start == null ? 'Give it a time' : 'Make it all day', fn: () => (o.start == null ? change(o, { start: 540, dur: 60, days: 1 }, '9am') : change(o, { start: null, dur: 0, days: 1 }, 'All day')) }, 'line', { label: 'Delete', hint: 'Del', icon: 'trash', warn: true, fn: () => del(o) }]);
}
const D0 = (o) => document.querySelector(`[data-key="${CSS.escape(o.key)}"]`)?.getBoundingClientRect();
export function slotMenu(e, at) {
  e.preventDefault(); if (D) cancel();
  const w = at ?? where(e.clientX, e.clientY); if (!w) return;
  const spot = at ?? { date: w.date, start: Math.floor(w.min / snapTo()) * snapTo() }; last = spot;
  menu({ x: e.clientX, y: e.clientY }, [{ label: spot.start == null ? 'New here' : `New at ${clock(spot.start)}`, icon: 'plus', fn: () => fresh({ ...spot, dur: 60 }) }, held && { label: `Paste ${held.ev.title}`.slice(0, 40), hint: 'Ctrl V', icon: 'copy', fn: paste }, 'line', { label: `Open ${dayLabel(spot.date)}`, fn: () => go(spot.date, 'day') }, { label: 'Go to today', hint: 'T', fn: () => go(today()) }]);
}
const twin = (o) => copyTo(o.ev, { date: o.date, start: o.start == null ? null : Math.min(1440 - 5, o.start + o.dur), dur: o.dur });
function paste() { if (!held) return; const at = last ?? { date: view.date, start: held.start }; copyTo(held.ev, { date: at.date, start: at.start == null || held.start == null ? (view.mode === 'month' ? held.start : at.start) : at.start, dur: at.start == null && view.mode !== 'month' ? 0 : held.dur || 60 }); }

/* ---------- the keyboard ---------- */
/** Returns true when it used the key. */
export function keys(e) {
  const o = chosen(), mod = e.ctrlKey || e.metaKey, k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (mod && k === 'v' && held) return paste(), true;
  if (!o) return false;
  if (mod) { if (k === 'd') return twin(o), true; if (k === 'c' || k === 'x') { held = { ev: o.ev, start: o.start, dur: o.dur }; if (k === 'x') toast('Cut.', undoable(() => (o.ev.repeat ? patch(o.id, { except: [...(o.ev.except ?? []), o.date] }) : remove(o.id)))); else toast('Copied. Click a time, then Ctrl V.'); return true; } return false; }
  if (k === 'Escape') return select(null), true;
  if (k === 'Delete' || k === 'Backspace') return del(o), true;
  const s = snapTo(), move = { ArrowUp: [0, -s], ArrowDown: [0, s], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k];
  if (!move || (o.start == null && !move[0])) return false;
  const [d, m] = move, set = e.shiftKey && m ? { date: o.date, start: o.start, dur: Math.max(5, o.dur + m) } : { date: addDays(o.date, d), start: o.start == null ? null : Math.max(0, Math.min(1435, o.start + m)), dur: o.dur };
  change(o, set, set.start == null ? dayLabel(set.date) : `${dayLabel(set.date)}, ${span(set.start, set.dur)}`);
  requestAnimationFrame(() => document.querySelector(`[data-key="${CSS.escape(sel ?? '')}"]`)?.scrollIntoView({ block: 'nearest' }));
  if (!range().includes(set.date)) go(set.date);
  return true;
}
