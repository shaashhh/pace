// The calendar: seven ways to look at time, and how far to lean in.
import { $, fill, h, icon, menu, narrow, reduced } from './ui.js';
import { events, isNow, isPast, sessionFor } from './plan.js';
import { patch, put, settings } from './store.js';
import { addDays, addMonths, clock, dayLabel, DAY_NAMES, diffDays, dow, expand, length, makeDate, MONTHS, nowMin, parts, span, today, weekStartOf } from './time.js';
import { TAGS } from './tags.js';
import { colorOf, editSubjects, subjectList, subjectOf } from './colors.js';
import { openEvent } from './event.js';
import { ghosts } from './talk.js';
import { nav, openWindow } from './nav.js';
import { columns, gaps, lanes } from './series.js';
import { mini } from './mini.js';
import { blockMenu, dragging, grab, picked, select, slotMenu, stamp } from './hands.js';

const COUNT = { day: 1, three: 3, week: 7, two: 14 };
export const MODES = [['day', 'Day', 'D'], ['three', '3 days', 'X'], ['week', 'Week', 'W'], ['two', '2 weeks', 'B'], ['month', 'Month', 'M'], ['year', 'Year', 'Y'], ['list', 'List', 'L']];
const read = (k, or) => { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch { return or; } };
const saved = localStorage.getItem('pace-view');
export const view = {
  mode: MODES.some(([m]) => m === saved) && !(narrow() && saved === 'week') ? saved : narrow() ? 'day' : 'week', date: today(),
  hour: Math.min(260, Math.max(20, read('pace-hour', 52))), gaps: read('pace-gaps', true), weekends: read('pace-weekends', true), hide: new Set(read('pace-hide', [])), find: '',
};
/** Remembered on this device only: how someone likes to look at things. */
export function look(k, v) { view[k] = v; localStorage.setItem(`pace-${k}`, JSON.stringify(v instanceof Set ? [...v] : v)); drawCalendar(); }
let scrolledFor = null, slide = 0;
export const isDragging = () => dragging();

export function go(date, mode) {
  if (mode && mode !== view.mode) { view.mode = mode; localStorage.setItem('pace-view', mode); }
  slide = Math.sign(diffDays(view.date, date));
  view.date = date;
  if (nav.at !== 'calendar') openWindow('calendar');
  drawCalendar(true);
}
export const step = (n) => go(view.mode === 'month' ? addMonths(view.date, n) : view.mode === 'year' ? addMonths(view.date, 12 * n) : addDays(view.date, n * (COUNT[view.mode] ?? 30)));

export function range() {
  const first = settings().weekStart, d = view.date, m1 = `${d.slice(0, 8)}01`;
  if (view.mode === 'month') { const a = weekStartOf(m1, first), last = addDays(addMonths(m1, 1), -1); return Array.from({ length: Math.ceil((diffDays(a, last) + 1) / 7) * 7 }, (_, i) => addDays(a, i)); }
  if (view.mode === 'year') { const a = makeDate(parts(d).y, 1, 1); return Array.from({ length: diffDays(a, addMonths(a, 12)) }, (_, i) => addDays(a, i)); }
  if (view.mode === 'list') return Array.from({ length: 60 }, (_, i) => addDays(d, i));
  const n = COUNT[view.mode], a = n >= 7 ? weekStartOf(d, first) : d;
  return Array.from({ length: n }, (_, i) => addDays(a, i)).filter((x) => n < 7 || view.weekends || ![0, 6].includes(dow(x)));
}
export function title() {
  const days = range(), a = parts(days[0]), b = parts(days.at(-1)), v = parts(view.date);
  if (view.mode === 'month') return [MONTHS[v.m - 1], v.y];
  if (view.mode === 'year') return [String(v.y), ''];
  if (view.mode === 'list') return [view.find ? 'Found' : 'Coming up', ''];
  if (view.mode === 'day') return [`${narrow() ? '' : `${DAY_NAMES[dow(view.date)].slice(0, 3)} `}${v.d} ${narrow() ? MONTHS[v.m - 1].slice(0, 3) : MONTHS[v.m - 1]}`, v.y];
  return a.m === b.m ? [MONTHS[a.m - 1], a.y] : [`${MONTHS[a.m - 1].slice(0, 3)} – ${MONTHS[b.m - 1].slice(0, 3)}`, b.y];
}

export const color = (ev) => ({ '--c': colorOf(ev) });
const shown = (ev) => !view.hide.has(TAGS[ev.tag] ? ev.tag : 'other') && !(view.hide.size && view.hide.has(`s:${subjectOf(ev)?.id}`));
export function state(o) {
  if (o.ghost) return 'ghost';
  const s = sessionFor(o), done = s?.outcome === 'done';
  return [isNow(o) && !done ? 'lit' : '', isPast(o) || done ? 'past' : '', done ? 'done' : '', o.ev.self && isPast(o) && !s ? 'missed' : '', picked() === o.key ? 'sel' : ''].join(' ');
}

export function drawCalendar(jump = false) {
  const root = $('#calendar');
  if (!root || dragging()) return;
  const days = range(), g = ghosts(), from = addDays(days[0], -1), to = days.at(-1);
  const list = view.mode === 'list' && view.find ? null : [...expand(events().filter((e) => !g.hidden(e) && shown(e)), from, to), ...expand(g.list, from, to).map((o) => ({ ...o, ghost: true }))].filter((o) => !g.gone(o));
  if (view.mode === 'month') month(root, days, list); else if (view.mode === 'year') year(root); else if (view.mode === 'list') agenda(root, list); else grid(root, days, list, jump);
  if (slide && jump && !reduced()) { const el = $('.cols, .weeks, .yearly, .agenda', root); el?.animate([{ transform: `translateX(${slide * 34}px)`, opacity: 0.25 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  slide = 0;
  const [m, y] = title();
  fill($('#title'), h('strong', {}, m), ' ', h('span', {}, String(y)));
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === view.mode)));
  const more = $('.modemore b'); if (more) more.textContent = ['day', 'three', 'week', 'month'].includes(view.mode) ? '' : MODES.find(([k]) => k === view.mode)[1];
  drawSide();
}

/* ---------- bars that run across days ---------- */
/** One bar per event instead of one chip per day. a and b are positions in `days`. */
function bars(list, days) {
  const at = new Map(days.map((d, i) => [d, i])), seen = new Map(), out = [];
  for (const o of list) {
    if (!at.has(o.date)) continue;
    const many = o.start == null && !o.ev.repeat && o.ev.days > 1, i = at.get(o.date), old = many && seen.get(o.id);
    if (old && old.b === i - 1) { old.b = i; continue; }
    const it = { o: many ? { ...o, date: o.ev.date, key: `${o.id}|${o.ev.date}` } : o, a: i, b: i, many, left: many && o.date > o.ev.date };
    if (many) { seen.set(o.id, it); it.end = addDays(o.ev.date, o.ev.days - 1); }
    out.push(it);
  }
  return out;
}
const chip = (it, days, extra = {}) => {
  const { o } = it, cut = it.many && it.end > days[it.b];
  return h('div.chip', { role: 'button', tabIndex: o.ghost ? -1 : 0, class: `${state(o)} ${o.start == null ? 'solid' : ''} ${it.left ? 'openl' : ''} ${cut ? 'openr' : ''}`, 'data-key': o.key, 'aria-label': `${o.ev.title}${o.start == null ? '' : `, ${clock(o.start)}`}, ${dayLabel(o.date)}`,
    onpointerdown: o.ghost ? null : (e) => grab(e, o, e.target.classList.contains('pullr') ? 'days' : 'move'), oncontextmenu: o.ghost ? null : (e) => blockMenu(e, o), onkeydown: (e) => { if (e.key === 'Enter' && !o.ghost) openEvent(o, e.currentTarget.getBoundingClientRect()); }, ...extra, style: { ...color(o.ev), ...extra.style } },
  o.start != null && !narrow() && h('i', {}, clock(o.start)), h('span', {}, o.ev.title), o.start == null && !o.ghost && !o.ev.repeat && !cut && h('i.pullr'));
};

/* ---------- month: whole weeks, bars and all ---------- */
function month(root, days, list) {
  const t = today(), m = parts(view.date).m, weeks = days.length / 7, rowH = narrow() ? 22 : 23, room = Math.max(1, Math.floor(((root.clientHeight - 34) / weeks - 34) / rowH)), all = lanesPerWeek(list, days);
  root.className = 'month'; scrolledFor = null;
  fill(root, h('div.heads', {}, days.slice(0, 7).map((d) => h('div', {}, DAY_NAMES[dow(d)].slice(0, narrow() ? 1 : 3)))),
    h('div.weeks', {}, Array.from({ length: weeks }, (_, w) => {
      const own = days.slice(w * 7, w * 7 + 7), items = all[w], over = own.map((_, i) => items.filter((x) => x.a <= i && x.b >= i && x.lane >= room).length), tight = over.map((n) => n > 0);
      return h('div.weekrow', { style: { '--room': room } }, own.map((d, i) => h('div.cell', { 'data-date': d, class: [d === t ? 'today' : '', d < t ? 'gone' : '', parts(d).m === m ? '' : 'out', [0, 6].includes(dow(d)) ? 'wkend' : ''].join(' '), style: { gridColumn: String(i + 1) }, onpointerdown: (e) => { if (e.target.closest('button')) return; narrow() && e.pointerType !== 'mouse' ? stamp(e, 'cell') : stamp(e, 'cell'); }, oncontextmenu: (e) => slotMenu(e, { date: d, start: null }) },
        h('button.num', { 'aria-label': `Open ${dayLabel(d)}`, onclick: () => go(d, 'day') }, String(parts(d).d)))),
      items.filter((x) => x.lane < room - 1 || (x.lane < room && !tight.slice(x.a, x.b + 1).some(Boolean))).map((x) => chip(x, own, { style: { gridColumn: `${x.a + 1} / ${x.b + 2}`, gridRow: String(x.lane + 2) } })),
      own.map((d, i) => { const n = items.filter((x) => x.a <= i && x.b >= i && !(x.lane < room - 1 || (x.lane < room && !tight.slice(x.a, x.b + 1).some(Boolean)))).length; return n > 0 && h('button.more', { style: { gridColumn: String(i + 1), gridRow: String(room + 1) }, onclick: () => go(d, 'day') }, narrow() ? `+${n}` : `${n} more`); }));
    })));
}
function lanesPerWeek(list, days) {
  return Array.from({ length: days.length / 7 }, (_, w) => lanes(bars(list, days.slice(w * 7, w * 7 + 7)).sort((x, y) => (y.b - y.a) - (x.b - x.a) || Number(y.o.start == null) - Number(x.o.start == null) || (x.o.start ?? 0) - (y.o.start ?? 0) || x.a - y.a)));
}

/* ---------- the year, and the list ---------- */
function year(root) {
  const y = parts(view.date).y, list = expand(events().filter(shown), makeDate(y, 1, 1), makeDate(y, 12, 31)); root.className = 'yearview'; scrolledFor = null;
  const by = Array.from({ length: 12 }, () => []); list.forEach((o) => by[parts(o.date).m - 1].push(o));
  fill(root, h('div.yearly', {}, by.map((l, i) => mini(makeDate(y, i + 1, 1), { list: l, pick: (d) => go(d, 'day'), name: (d) => go(d, 'month') }))));
}
let longer = 1;
function agenda(root, list) {
  const t = today(), q = view.find.toLowerCase(), hits = q ? expand(events().filter((e) => `${e.title} ${e.notes ?? ''} ${TAGS[e.tag]?.name ?? ''} ${subjectOf(e)?.name ?? ''}`.toLowerCase().includes(q)), addDays(t, -365), addDays(t, 365)) : expand(events().filter(shown), view.date, addDays(view.date, 60 * longer - 1)).concat((list ?? []).filter((o) => o.ghost));
  const seen = new Set(), rows = hits.filter((o) => { const k = o.start == null && !o.ev.repeat && o.ev.days > 1 ? o.id : o.key; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start ?? -1) - (b.start ?? -1)));
  const byDay = Map.groupBy ? Map.groupBy(rows, (o) => o.date) : rows.reduce((m, o) => m.set(o.date, [...(m.get(o.date) ?? []), o]), new Map());
  root.className = 'listview'; scrolledFor = null;
  fill(root, h('div.agenda', {}, rows.length ? [...byDay].slice(0, 400).map(([d, l]) => h('section', { class: d === t ? 'now' : d < t ? 'gone' : '' }, h('button.aday', { onclick: () => go(d, 'day') }, h('b', {}, String(parts(d).d)), h('span', {}, `${DAY_NAMES[dow(d)].slice(0, 3)}, ${MONTHS[parts(d).m - 1].slice(0, 3)}${parts(d).y !== parts(t).y ? ` ${parts(d).y}` : ''}`)),
    h('div', {}, l.map((o) => h('button.arow', { class: state(o), style: color(o.ev), onclick: (e) => !o.ghost && openEvent(o, e.currentTarget.getBoundingClientRect()), oncontextmenu: (e) => !o.ghost && blockMenu(e, o) }, h('i.dot'), h('small', {}, o.start == null ? (o.ev.days > 1 && !o.ev.repeat ? `until ${dayLabel(addDays(o.ev.date, o.ev.days - 1))}` : 'All day') : span(o.start, o.dur)), h('span', {}, o.ev.title), o.start != null && h('em', {}, length(o.dur))))))) : h('div.blank', {}, h('h2', {}, q ? 'Nothing by that name.' : 'Nothing ahead.'), h('p.dim', {}, q ? 'Try fewer letters.' : 'Either freedom or forgetting. Check which.')),
  !q && h('button.pillbtn', { onclick: () => { longer++; drawCalendar(); } }, 'Look further ahead')));
}

/* ---------- leaning in and out ---------- */
/** What the lines mean at this zoom: [label every, line every, snap to], in minutes. */
export const fine = (px = view.hour) => (px < 30 ? [180, 60, 30] : px < 42 ? [120, 60, 30] : px < 88 ? [60, 30, 15] : px < 150 ? [30, 15, 10] : [15, 5, 5]);
export const snapTo = () => fine()[2];
let settle, glide;
function setHour(px, y) { // the moment under the pointer stays under the pointer
  const s = $('.scroll'); if (!s) return;
  const r = s.getBoundingClientRect(), at = y == null ? r.height / 2 : y - r.top, min = (s.scrollTop + at) / view.hour, was = fine();
  view.hour = Math.min(260, Math.max(20, px));
  $('#calendar').style.setProperty('--hour', view.hour + 'px');
  s.scrollTop = min * view.hour - at;
  if (fine().join() !== was.join()) ruler();
  const z = $('.zoom input'); if (z) z.value = Math.log(view.hour); const l = $('.zoom output'); if (l) l.textContent = lines();
  clearTimeout(settle); settle = setTimeout(() => { localStorage.setItem('pace-hour', JSON.stringify(Math.round(view.hour))); drawCalendar(); }, 160);
}
const lines = () => { const m = fine()[1]; return m >= 60 ? 'hours' : `${m} min`; };
export function zoom(factor, y) { zoomTo(view.hour * factor, y); }
export function zoomTo(px, y) {
  cancelAnimationFrame(glide);
  if (reduced()) return setHour(px, y);
  const from = view.hour, to = Math.min(260, Math.max(20, px)), t0 = performance.now(), run = (t) => { const f = Math.min(1, (t - t0) / 190); setHour(from + (to - from) * (1 - (1 - f) ** 3), y); if (f < 1) glide = requestAnimationFrame(run); };
  glide = requestAnimationFrame(run);
}
/** Whole day on one screen, or just the usable hours. */
export function fitDay(all) { const s = $('.scroll'); if (!s) return; const { dayStart: a, dayEnd: b } = settings(), h0 = all ? 0 : a, hours = (all ? 1440 : (b > a ? b - a : b + 1440 - a)) / 60; zoomTo((s.clientHeight - 4) / hours); setTimeout(() => { s.scrollTo({ top: (h0 / 60) * view.hour, behavior: reduced() ? 'auto' : 'smooth' }); }, 230); }
function ruler() {
  const [label, line] = fine(), el = $('.hours'); if (!el) return;
  $('#calendar').style.setProperty('--line', line / 60);
  fill(el, Array.from({ length: Math.ceil(1440 / label) - 1 }, (_, i) => { const m = (i + 1) * label; return h('span', { class: m % 60 ? 'part' : '', style: { '--t': m } }, m % 60 ? `:${String(m % 60).padStart(2, '0')}` : clock(m)); }));
}
function pinch(el) {
  let d0 = 0, px = 0;
  const far = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  el.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { d0 = far(e.touches); px = view.hour; } }, { passive: true });
  el.addEventListener('touchmove', (e) => { if (e.touches.length !== 2 || !d0) return; e.preventDefault(); setHour(px * (far(e.touches) / d0), (e.touches[0].clientY + e.touches[1].clientY) / 2); }, { passive: false });
  el.addEventListener('touchend', () => { d0 = 0; }, { passive: true });
  el.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); cancelAnimationFrame(glide); setHour(view.hour * Math.exp(-e.deltaY * (Math.abs(e.deltaY) < 40 ? 0.01 : 0.0022)), e.clientY); }, { passive: false });
}

/* ---------- days side by side ---------- */
function grid(root, days, list, jump) {
  const t = today(), now = nowMin(), old = $('.scroll', root), keep = old && root.className === 'grid' ? old.scrollTop : null, n = days.length, { dayStart, dayEnd } = settings();
  root.className = 'grid';
  root.style.setProperty('--n', n); root.style.setProperty('--hour', view.hour + 'px');
  const per = view.hour / 60, least = Math.min(30, 17 / per);
  const cols = days.map((d) => {
    const items = [];
    for (const o of list) {
      if (o.start == null) continue;
      const off = diffDays(d, o.date) * 1440, a = Math.max(0, o.start + off), b = Math.min(1440, o.start + o.dur + off);
      if (b > a && o.start + off < 1440) items.push({ o, top: a, real: b - a, size: Math.max(b - a, least), tail: o.start + off < 0, cut: o.start + o.dur + off > 1440 });
    }
    const busy = items.filter((x) => !x.o.ghost).map((x) => [x.top, x.top + x.real]), wake = dayEnd > dayStart ? [dayStart, dayEnd] : [dayStart, 1440];
    const free = view.gaps && d >= t && n <= 7 && !(narrow() && n > 3) && busy.length ? gaps(busy, Math.max(wake[0], d === t ? Math.ceil(now / 5) * 5 : 0), wake[1], Math.max(30, 26 / per)) : [];
    return h('div.col', { class: `${d === t ? 'today' : d < t ? 'gone' : ''} ${[0, 6].includes(dow(d)) ? 'wkend' : ''}`, 'data-date': d },
      h('div.shade.early', { style: { '--s': wake[0] } }), wake[1] < 1440 && h('div.shade.late', { style: { '--t': wake[1], '--s': 1440 - wake[1] } }), d === t && h('div.shade.spent', { style: { '--s': now } }),
      free.map(([a, b]) => h('button.free', { style: { '--t': a, '--s': b - a }, tabIndex: -1, 'aria-label': `${length(b - a)} free from ${clock(a)}`, onpointerdown: (e) => stamp(e, 'grid') }, h('span', {}, `${length(b - a)} free`))),
      columns(items).map(({ o, top, real, size, col, cols: k, wide, tail, cut }) => {
        const px = size * per, full = px > 104 && (o.ev.notes || (o.ev.self && o.ev.step));
        return h('div.block', { class: `${state(o)} ${px < 25 ? 'tiny' : px < 40 ? 'slim' : px < 54 ? 'short' : ''} ${tail ? 'tail' : ''} ${cut ? 'cut' : ''}`, tabIndex: o.ghost ? -1 : 0, role: 'button', 'data-key': o.key, 'aria-label': `${o.ev.title}, ${span(o.start, o.dur)}, ${dayLabel(o.date)}`,
          style: { ...color(o.ev), '--t': top, '--s': real, left: `${(col / k) * 100}%`, width: `calc(${(wide / k) * 100}% - 3px)` },
          onpointerdown: o.ghost ? null : (e) => grab(e, o, e.target.classList.contains('pull') ? 'end' : e.target.classList.contains('pullt') ? 'top' : 'move'), oncontextmenu: o.ghost ? null : (e) => blockMenu(e, o),
          onfocus: () => { if (!o.ghost) select(o); }, onkeydown: (e) => { if (e.key === 'Enter' && !o.ghost) { e.stopPropagation(); openEvent(o, e.currentTarget.getBoundingClientRect()); } } },
        isNow(o) && !tail && h('span.through', { style: { height: `${Math.min(100, ((now - o.start) / o.dur) * 100)}%` } }), h('b', {}, o.ev.title), h('small', {}, span(o.start, o.dur), px > 54 && real >= 90 && h('em', {}, ` ${length(o.dur)}`)), full && h('p', {}, o.ev.step || o.ev.notes), o.ev.repeat && px > 40 && k === 1 && icon('repeat'),
        !o.ghost && !tail && h('span.pullt'), !o.ghost && !cut && h('span.pull'));
      }));
  });
  const top = lanes(bars(list.filter((o) => o.start == null), days).sort((x, y) => x.a - y.a || (y.b - y.a) - (x.b - x.a))), rows = Math.min(4, Math.max(0, ...top.map((x) => x.lane + 1)));
  const body = h('div.scroll', {}, h('div.hours', { 'aria-hidden': 'true' }), h('div.cols', { onpointerdown: (e) => { if (e.target.matches('.col, .shade')) stamp(e, 'grid'); }, oncontextmenu: (e) => { if (e.target.matches('.col, .shade, .free, .free span')) slotMenu(e); }, onpointermove: hoverLine, onpointerleave: () => { const l = $('.hoverline'); if (l) l.hidden = true; } }, cols,
    days.includes(t) && h('div.lamp', { style: { '--t': now, '--x': (days.indexOf(t) + 0.5) / n } }, h('i')), h('div.hoverline', { hidden: true }, h('span')), h('div.liftlayer')));
  fill(root, h('div.heads', {}, h('span.wk', { title: 'Week of the year' }, n >= 5 ? `W${weekNo(days[0])}` : ''), days.map((d) => h('button', { class: d === t ? 'today' : d < t ? 'gone' : '', onclick: () => go(d, 'day') }, h('small', {}, DAY_NAMES[dow(d)].slice(0, n > 7 ? 1 : 3)), h('b', {}, String(parts(d).d))))),
    h('div.allday', { style: { '--rows': Math.max(1, rows) } }, h('span', {}, narrow() ? '' : 'all day'), days.map((d, i) => h('div.slot', { 'data-date': d, style: { gridColumn: String(i + 2) }, onpointerdown: (e) => stamp(e, 'days'), oncontextmenu: (e) => slotMenu(e, { date: d, start: null }) })), top.map((x) => chip(x, days, { style: { gridColumn: `${x.a + 2} / ${x.b + 3}`, gridRow: String(x.lane + 1) } }))),
    body, h('div.zoom', { role: 'group', 'aria-label': 'Zoom' }, h('button', { 'aria-label': 'Zoom out', onclick: () => zoom(0.72) }, icon('minus')), h('input', { type: 'range', min: String(Math.log(20)), max: String(Math.log(260)), step: '0.01', value: String(Math.log(view.hour)), 'aria-label': 'Zoom', oninput: (e) => setHour(Math.exp(+e.target.value)) }), h('button', { 'aria-label': 'Zoom in', onclick: () => zoom(1.38) }, icon('plus')), h('output', {}, lines()), h('button.fit', { onclick: () => fitDay(false) }, 'Fit day')));
  ruler(); pinch(body); swipe(body);
  const spot = view.mode + days[0];
  if (keep != null && !jump) body.scrollTop = keep;
  else if (scrolledFor !== spot || jump || keep == null) {
    const gh = list.filter((o) => o.ghost && o.start != null).map((o) => o.start), at = gh.length ? Math.min(...gh) : days.includes(t) ? now : Math.min(540, ...list.filter((o) => o.start != null && days.includes(o.date)).map((o) => o.start));
    body.scrollTop = Math.max(0, (at / 60 - 1.6) * view.hour);
  }
  scrolledFor = spot;
}
function weekNo(d) { const th = addDays(d, 3 - ((dow(d) + 6) % 7)); return 1 + Math.round(diffDays(weekStartOf(makeDate(parts(th).y, 1, 4), 1), weekStartOf(th, 1)) / 7); }
/** A hairline under the mouse that says exactly what time you are pointing at. */
function hoverLine(e) {
  const l = $('.hoverline'); if (!l) return;
  const col = e.target.closest?.('.col'); if (e.pointerType !== 'mouse' || !col || dragging() || e.target.closest('.block')) { l.hidden = true; return; }
  const r = col.getBoundingClientRect(), s = snapTo(), m = Math.floor(((e.clientY - r.top) / view.hour) * 60 / s) * s;
  l.hidden = false; l.style.setProperty('--t', m); l.style.left = col.offsetLeft + 'px'; l.style.width = col.offsetWidth + 'px'; l.firstChild.textContent = clock(m);
}
/** Brings a time into view if it landed off screen. */
export function reveal(date, start) {
  const s = $('.scroll'); if (!s || start == null || !range().includes(date)) return;
  const y = (start / 60) * view.hour; if (y < s.scrollTop + 10 || y > s.scrollTop + s.clientHeight - 90) s.scrollTo({ top: Math.max(0, y - s.clientHeight / 3), behavior: reduced() ? 'auto' : 'smooth' });
}
export function moveLamp() { const m = nowMin(); $('.lamp')?.style.setProperty('--t', m); $('.shade.spent')?.style.setProperty('--s', m); }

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
  el.addEventListener('touchend', (e) => { if (x == null || dragging()) return; const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y; if (Math.abs(dx) > 60 && Math.abs(dy) < 45) step(dx < 0 ? 1 : -1); }, { passive: true });
}

/* ---------- the panel beside it, and the menu ---------- */
let peek = null;
export const sideOpen = () => read('pace-sidebar', innerWidth > 1240) && !narrow();
export function toggleSide() { localStorage.setItem('pace-sidebar', JSON.stringify(!sideOpen())); drawCalendar(true); }
export const kinds = () => h('div.kinds', {}, Object.entries(TAGS).map(([k, x]) => h('button', { 'aria-pressed': String(!view.hide.has(k)), style: { '--c': x.color }, onclick: (e) => { const s = new Set(view.hide); if (e.altKey || e.shiftKey) { const only = Object.keys(TAGS).every((q) => s.has(q) !== (q === k)); s.clear(); if (!only) Object.keys(TAGS).forEach((q) => q !== k && s.add(q)); } else s.has(k) ? s.delete(k) : s.add(k); look('hide', s); } }, h('i'), x.name)));
const hideOr = (k) => { const s = new Set(view.hide); s.has(k) ? s.delete(k) : s.add(k); look('hide', s); };
let tray = null;
export const setTray = (f) => { tray = f; };
function drawSide() {
  const el = $('.calside'); if (!el) return;
  el.hidden = !sideOpen(); if (el.hidden) return;
  const days = range(), m = peek && peek.for === view.date ? peek.month : view.date, box = $('.findbox input', el), typing = box && document.activeElement === box;
  const parts_ = [mini(m, { from: days[0], to: days.at(-1), pick: (d) => go(d, view.mode === 'year' ? 'day' : null), turn: (d) => { peek = { for: view.date, month: d }; drawSide(); }, name: (d) => go(d, 'month') }), h('h3', {}, 'Kinds', h('button.link', { onclick: editSubjects }, 'Subjects')), kinds(), subjectList(view.hide, hideOr), tray?.()];
  if (typing) { [...el.children].slice(1).forEach((x) => x.remove()); el.append(...parts_.filter(Boolean)); return; }
  fill(el, h('label.findbox', {}, icon('search'), h('input', { type: 'search', value: view.find, placeholder: 'Find in calendar', 'aria-label': 'Find in calendar', oninput: (e) => find(e.target.value) })), parts_);
}
let before = null;
export function find(q) { if (q && !view.find) before = view.mode === 'list' ? null : view.mode; view.find = q.trim(); if (view.find) view.mode = 'list'; else if (before) { view.mode = before; before = null; } drawCalendar(); }
export function viewMenu(at) {
  const grid_ = COUNT[view.mode];
  menu(at, [...MODES.map(([k, t, key]) => ({ label: t, hint: narrow() ? '' : key, on: view.mode === k, fn: () => { view.find = ''; go(view.date, k); } })), 'line',
    grid_ && { label: 'Zoom in', hint: '+', icon: 'plus', fn: () => zoom(1.4) }, grid_ && { label: 'Zoom out', hint: '-', icon: 'minus', fn: () => zoom(0.7) }, grid_ && { label: 'Fit my day', hint: '0', fn: () => fitDay(false) }, grid_ && { label: 'All 24 hours', fn: () => fitDay(true) }, 'line',
    { label: 'Show free time', on: view.gaps, fn: () => look('gaps', !view.gaps) }, { label: 'Show weekends', on: view.weekends, fn: () => look('weekends', !view.weekends) }, !narrow() && { label: 'Side panel', on: sideOpen(), hint: '\\', fn: toggleSide },
    { label: 'Subjects and colours', fn: editSubjects }, narrow() && 'line', narrow() && kinds()]);
}
