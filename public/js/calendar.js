import { $, fill, h, narrow, toast } from './ui.js';
import { events, isNow, isPast, sessionFor } from './plan.js';
import { patch, put, settings, undoable } from './store.js';
import { addDays, addMonths, clock, dayLabel, DAY_NAMES, diffDays, dow, expand, MONTHS, nowMin, parts, span, today, weekStartOf } from './time.js';
import { TAGS } from './tags.js';
import { openEvent, editEvent } from './event.js';
import { ghosts } from './talk.js';
import { nav, openWindow } from './nav.js';

export const view = {
  mode: localStorage.getItem('pace-view') || (narrow() ? 'day' : 'week'),
  date: today(),
};
let hour = 52, scrolledFor = null, dragging = false;
export const isDragging = () => dragging;

export function go(date, mode) {
  if (mode) { view.mode = mode; localStorage.setItem('pace-view', mode); }
  view.date = date;
  if (nav.at !== 'calendar') openWindow('calendar');
  drawCalendar(true);
}
export function step(n) {
  go(view.mode === 'month' ? addMonths(view.date, n) : addDays(view.date, n * (view.mode === 'day' ? 1 : narrow() ? 3 : 7)));
}

function range() {
  if (view.mode === 'day') return [view.date];
  if (view.mode === 'week') {
    const first = narrow() ? view.date : weekStartOf(view.date, settings().weekStart);
    return Array.from({ length: narrow() ? 3 : 7 }, (_, i) => addDays(first, i));
  }
  const p = parts(view.date), first = weekStartOf(`${view.date.slice(0, 8)}01`, settings().weekStart);
  const last = addDays(addMonths(`${view.date.slice(0, 8)}01`, 1), -1);
  const rows = Math.ceil((diffDays(first, last) + 1) / 7);
  return Array.from({ length: rows * 7 }, (_, i) => addDays(first, i));
}

export function title() {
  const days = range(), a = parts(days[0]), b = parts(days.at(-1)), v = parts(view.date);
  if (view.mode === 'month') return [MONTHS[v.m - 1], v.y];
  if (view.mode === 'day') return [`${v.d} ${MONTHS[v.m - 1]}`, v.y];
  return a.m === b.m ? [MONTHS[a.m - 1], a.y] : [`${MONTHS[a.m - 1].slice(0, 3)} – ${MONTHS[b.m - 1].slice(0, 3)}`, b.y];
}

const color = (ev) => ({ '--c': (TAGS[ev.tag] ?? TAGS.other).color });
function state(o) {
  if (o.ghost) return 'ghost';
  const s = sessionFor(o), done = s?.outcome === 'done';
  return [isNow(o) && !done ? 'lit' : '', isPast(o) || done ? 'past' : '', done ? 'done' : '', o.ev.self && isPast(o) && !s ? 'missed' : ''].join(' ');
}

export function drawCalendar(jump = false) {
  const root = $('#calendar');
  if (!root || dragging) return;
  const days = range(), g = ghosts();
  const list = [...expand(events().filter((e) => !g.hidden(e)), addDays(days[0], -1), days.at(-1)), ...expand(g.list, addDays(days[0], -1), days.at(-1)).map((o) => ({ ...o, ghost: true }))]
    .filter((o) => !g.gone(o));
  view.mode === 'month' ? month(root, days, list) : grid(root, days, list, jump);
  const [m, y] = title();
  fill($('#title'), h('strong', {}, m), ' ', h('span', {}, String(y)));
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === view.mode));
}

/* ---------- month ---------- */
function month(root, days, list) {
  const t = today(), m = parts(view.date).m, rows = days.length / 7;
  const room = Math.max(1, Math.floor(((root.clientHeight - 30) / rows - 34) / 21));
  root.className = 'month';
  scrolledFor = null;
  fill(root, 
    h('div.heads', {}, days.slice(0, 7).map((d) => h('div', {}, DAY_NAMES[dow(d)].slice(0, narrow() ? 1 : 3)))),
    h('div.cells', { style: { gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` } }, days.map((d) => {
      const here = list.filter((o) => o.date === d), more = here.length > room ? here.length - room + 1 : 0;
      return h('div.cell', {
        class: [d === t ? 'today' : '', d < t ? 'gone' : '', parts(d).m === m ? '' : 'out'].join(' '),
        onclick: (e) => { if (e.target.closest('.chip')) return; narrow() ? go(d, 'day') : editEvent({ date: d, start: null }); },
      },
      h('button.num', { 'aria-label': `Open ${dayLabel(d)}`, onclick: (e) => { e.stopPropagation(); go(d, 'day'); } }, String(parts(d).d)),
      (more ? here.slice(0, room - 1) : here).map((o) => h('button.chip', { class: state(o) + (o.start == null ? ' solid' : ''), style: color(o.ev), onclick: () => !o.ghost && openEvent(o) },
        o.start != null && !narrow() && h('i', {}, clock(o.start)), h('span', {}, o.ev.title))),
      more > 0 && h('button.more', { onclick: (e) => { e.stopPropagation(); go(d, 'day'); } }, `${more} more`));
    })));
}

/* ---------- day and week ---------- */
function lay(items) { // side-by-side columns for things that overlap
  items.sort((a, b) => a.top - b.top || b.size - a.size);
  let group = [], end = -1;
  const close = () => { const n = Math.max(0, ...group.map((x) => x.col)) + 1; group.forEach((x) => { x.cols = n; }); group = []; };
  for (const it of items) {
    if (it.top >= end) { close(); end = -1; }
    let c = 0;
    while (group.some((x) => x.col === c && x.top + x.size > it.top)) c++;
    it.col = c; group.push(it); end = Math.max(end, it.top + it.size);
  }
  close();
  return items;
}

function grid(root, days, list, jump) {
  const t = today(), now = nowMin();
  const old = $('.scroll', root), keep = old && root.className === 'grid' ? old.scrollTop : null;
  root.className = 'grid';
  root.style.setProperty('--n', days.length);
  root.style.setProperty('--hour', hour + 'px');
  const allDay = list.filter((o) => o.start == null && days.includes(o.date));

  const columns = days.map((d) => {
    const items = [];
    for (const o of list) {
      if (o.start == null) continue;
      const off = diffDays(d, o.date) * 1440, a = Math.max(0, o.start + off), b = Math.min(1440, o.start + o.dur + off);
      if (b > a && o.start + off < 1440) items.push({ o, top: a, size: Math.max(b - a, 22), tail: o.start + off < 0, cut: o.start + o.dur + off > 1440 });
    }
    return h('div.col', { class: d === t ? 'today' : d < t ? 'gone' : '', 'data-date': d },
      d === t && h('div.shade', { style: { height: (now / 60) * hour + 'px' } }),
      lay(items).map(({ o, top, size, col, cols, tail, cut }) => {
        const px = (size / 60) * hour;
        return h('div.block', {
          class: `${state(o)} ${px < 34 ? 'slim' : px < 50 ? 'short' : ''} ${tail ? 'tail' : ''} ${cut ? 'cut' : ''}`, tabIndex: o.ghost ? -1 : 0, role: 'button',
          'aria-label': `${o.ev.title}, ${span(o.start, o.dur)}`,
          style: { ...color(o.ev), top: (top / 60) * hour + 'px', height: px - 2 + 'px', left: `${(col / cols) * 100}%`, width: `calc(${100 / cols}% - 3px)` },
          onpointerdown: o.ghost ? null : (e) => grab(e, o, days),
          onkeydown: (e) => { if (e.key === 'Enter' && !o.ghost) openEvent(o); },
        }, isNow(o) && !tail && h('span.through', { style: { height: `${Math.min(100, ((now - o.start) / o.dur) * 100)}%` } }), h('b', {}, o.ev.title), h('small', {}, span(o.start, o.dur)), !o.ghost && !cut && h('span.pull'));
      }));
  });

  const body = h('div.scroll', {},
    h('div.hours', {}, Array.from({ length: 23 }, (_, i) => h('span', { style: { top: (i + 1) * hour + 'px' } }, clock((i + 1) * 60)))),
    h('div.cols', { onpointerdown: (e) => { if (e.target.classList.contains('col') || e.target.classList.contains('shade')) stamp(e); } }, columns,
      days.includes(t) && h('div.lamp', { style: { top: (now / 60) * hour + 'px', '--x': (days.indexOf(t) + 0.5) / days.length } }, h('i'))));

  fill(root, 
    h('div.heads', {}, h('span'), days.map((d) => h('button', { class: d === t ? 'today' : d < t ? 'gone' : '', onclick: () => go(d, 'day') },
      h('small', {}, DAY_NAMES[dow(d)].slice(0, 3)), h('b', {}, String(parts(d).d))))),
    allDay.length ? h('div.allday', {}, h('span', {}, 'all day'), days.map((d) => h('div', {}, allDay.filter((o) => o.date === d).map((o) =>
      h('button.chip.solid', { class: state(o), style: color(o.ev), onclick: () => !o.ghost && openEvent(o) }, h('span', {}, o.ev.title)))))) : '',
    body);

  const spot = view.mode + days[0];
  if (keep != null && !jump) body.scrollTop = keep;
  else if (scrolledFor !== spot || jump || keep == null) {
    const gh = list.filter((o) => o.ghost && o.start != null).map((o) => o.start);
    const at = gh.length ? Math.min(...gh) : days.includes(t) ? now : Math.min(540, ...list.filter((o) => o.start != null && days.includes(o.date)).map((o) => o.start));
    body.scrollTop = Math.max(0, (at / 60 - 1.6) * hour);
  }
  scrolledFor = spot;
  swipe(body);
}

export function moveLamp() {
  const lamp = $('.lamp'), y = (nowMin() / 60) * hour + 'px';
  if (lamp) { lamp.style.top = y; const s = $('.shade'); if (s) s.style.height = y; }
}

const colAt = (x) => [...document.querySelectorAll('.col')].find((c) => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; });
const minAt = (col, y) => ((y - col.getBoundingClientRect().top) / hour) * 60;
const snap = (m) => Math.round(m / 15) * 15;

/** Runs a drag. Touch needs a short hold first so that scrolling still works. */
function drag(e, { move, drop, tap }) {
  if (e.button) return;
  const touch = e.pointerType !== 'mouse', x0 = e.clientX, y0 = e.clientY, scroller = $('.scroll');
  let on = false;
  const block = (ev) => { if (on) ev.preventDefault(); };
  const hold = touch ? setTimeout(() => { on = dragging = true; navigator.vibrate?.(12); move(x0, y0, true); }, 350) : 0;
  const onMove = (ev) => {
    const far = Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5;
    if (!on && far) { if (touch) return end(); on = dragging = true; }
    if (!on) return;
    const r = scroller.getBoundingClientRect();
    if (ev.clientY > r.bottom - 36) scroller.scrollTop += 9; else if (ev.clientY < r.top + 36) scroller.scrollTop -= 9;
    move(ev.clientX, ev.clientY);
  };
  const end = () => {
    clearTimeout(hold);
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onCancel);
    scroller.removeEventListener('touchmove', block);
  };
  const onCancel = () => { end(); if (on) { dragging = false; drawCalendar(); } };
  const onUp = () => { end(); if (on) { dragging = false; drop(); } else tap?.(); };
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onCancel);
  scroller.addEventListener('touchmove', block, { passive: false });
}

function stamp(e) { // drag on empty space to make a block; click for an hour
  const col = e.target.closest('.col'), from = Math.floor(minAt(col, e.clientY) / 15) * 15;
  let ghost, a = from, b = from + 60;
  drag(e, {
    move(x, y) {
      ghost ??= col.appendChild(h('div.block.ghost', {}, h('b', {}, 'New'), h('small')));
      const to = snap(minAt(col, y));
      a = Math.max(0, Math.min(from, to)); b = Math.min(1440, Math.max(from + 15, to));
      ghost.style.cssText = `top:${(a / 60) * hour}px;height:${((b - a) / 60) * hour - 2}px;left:0;width:calc(100% - 3px)`;
      ghost.lastChild.textContent = span(a, b - a);
    },
    drop: () => { drawCalendar(); editEvent({ date: col.dataset.date, start: a, dur: b - a }); },
    tap: () => editEvent({ date: col.dataset.date, start: Math.floor(from / 30) * 30, dur: 60 }),
  });
}

function grab(e, o) { // drag a block to move it; drag its bottom edge to stretch it
  e.stopPropagation();
  const el = e.currentTarget, stretch = e.target.classList.contains('pull');
  const col0 = el.parentElement, base = diffDays(col0.dataset.date, o.date) * 1440, grip = minAt(col0, e.clientY) - (o.start + base);
  let date = o.date, start = o.start, dur = o.dur;
  drag(e, {
    move(x, y, held) {
      el.classList.add('held');
      if (held) return;
      const col = stretch ? col0 : colAt(x) ?? col0;
      if (stretch) dur = Math.max(15, snap(minAt(col, y) - base) - o.start);
      else { date = col.dataset.date; start = Math.min(1425, Math.max(0, snap(minAt(col, y) - grip))); if (el.parentElement !== col) col.append(el); }
      el.style.left = 0; el.style.width = 'calc(100% - 3px)';
      el.style.top = ((start + (stretch ? base : 0)) / 60) * hour + 'px'; el.style.height = (dur / 60) * hour - 2 + 'px';
      $('small', el).textContent = span(start, dur);
    },
    drop() {
      if (date === o.date && start === o.start && dur === o.dur) return drawCalendar();
      const undo = undoable(() => place(o, { date, start, dur }));
      toast(o.ev.repeat ? 'Moved, just this one.' : `${dayLabel(date)}, ${span(start, dur)}`, undo);
      drawCalendar();
    },
    tap: () => openEvent(o),
  });
}

/** Changes one occurrence. A repeating event gets that day split off on its own. */
export function place(o, set) {
  if (!o.ev.repeat) return patch(o.id, set), o.id;
  const { id, repeat, except, ...rest } = o.ev;
  patch(o.id, { except: [...(except ?? []), o.date] });
  return put('event', { ...rest, date: o.date, repeat: null, ...set });
}

function swipe(el) {
  let x, y;
  el.addEventListener('touchstart', (e) => { x = e.touches.length === 1 ? e.touches[0].clientX : null; y = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x == null || dragging) return;
    const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 45) step(dx < 0 ? 1 : -1);
  }, { passive: true });
}
