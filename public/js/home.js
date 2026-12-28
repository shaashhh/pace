// The main window: the walk along the top, the calendar under it.
import { closeSheet, fill, h, icon, narrow, sheet, toast } from './ui.js';
import { patch, undoable } from './store.js';
import { events, firstStep, habits, isDone, isNow, isOn, nowAndNext, running, sessionFor, slipped, until, voice } from './plan.js';
import { addDays, clock, dayLabel, diffDays, expand, feltDay, length, nowMin, ROLL, today } from './time.js';
import { TAGS } from './tags.js';
import { drawCalendar, go, step, view } from './calendar.js';
import { editEvent, moveIt, openEvent } from './event.js';
import { showFocus, startFocus } from './focus.js';
import { ringButton } from './habits.js';
import { drawScene } from './scene.js';
import { hideTip, showTip } from './charts.js';
import { nav, register } from './nav.js';

let land, words, extra;
const folded = () => localStorage.getItem('pace-fold') === '1';
export const begin = (x) => startFocus({ title: x.ev.title, tag: x.ev.tag, step: firstStep(x.ev), guess: x.dur, eventId: x.id, date: x.date });

function mount(el, bar) {
  const mode = (m, label) => h('button', { 'data-mode': m, onclick: () => go(view.date, m) }, label);
  bar.append(h('h1', { id: 'title' }), h('div.nav', {}, h('button.round', { 'aria-label': 'Back', onclick: () => step(-1) }, icon('left')), h('button.today', { onclick: () => go(today()) }, 'Today'), h('button.round', { 'aria-label': 'Forward', onclick: () => step(1) }, icon('right'))),
    h('div.modes', { role: 'group', 'aria-label': 'View' }, mode('day', 'Day'), mode('week', narrow() ? '3 days' : 'Week'), mode('month', 'Month')), h('button.pillbtn.add', { 'aria-label': 'New block', onclick: () => editEvent({ date: view.date }) }, icon('plus'), h('span', {}, 'New')));
  const fold = h('button.round.fold', { 'aria-label': 'Hide or show the walk', onclick: () => { localStorage.setItem('pace-fold', folded() ? '0' : '1'); shape(); draw(); } }, icon('fold'));
  const scene = h('section.scene', { 'aria-label': 'Now' }, land = h('div.land'), words = h('div.words'), extra = h('div.extra'), fold), shape = () => scene.classList.toggle('folded', folded());
  land.addEventListener('pointerover', (e) => { const l = e.target.closest('.lantern'); if (!l) return hideTip(); const r = l.getBoundingClientRect(), [a, b] = l.dataset.tip.split('\n'); showTip(r.left + r.width / 2, r.top, a, b); });
  land.addEventListener('pointerleave', hideTip);
  shape();
  el.append(scene, h('main', { id: 'calendar' }));
}
export function drawNow() {
  if (nav.at !== 'calendar' || !land) return;
  const run = running(), { now, next } = nowAndNext(), late = slipped(), t = feltDay(), base = addDays(t, 0);
  const at = (o) => diffDays(base, o.date) * 1440 + o.start - ROLL, min = diffDays(base, today()) * 1440 + nowMin() - ROLL;
  const items = expand(events(), base, addDays(base, 1)).filter((o) => o.start != null && at(o) >= 0 && at(o) < 1440).map((o) => ({ at: at(o), title: `${o.ev.title}\n${clock(o.start)}`, color: (TAGS[o.ev.tag] ?? TAGS.other).color, done: sessionFor(o)?.outcome === 'done', live: isNow(o) && sessionFor(o)?.outcome !== 'done', onclick: () => { hideTip(); openEvent(o); } }));
  drawScene(land, { seed: base, min, clockMin: nowMin(), items, walking: Boolean(run) });
  const inTime = (x) => { const m = until(x); return m < 720 ? `in ${length(m)}` : `${dayLabel(x.date)}, ${clock(x.start)}`; };
  const other = !run && now && next ? h('button.then', { onclick: () => openEvent(next) }, `Then ${next.ev.title}, ${inTime(next)}`) : null;
  fill(words, ...(run ? [h('p.eyebrow', {}, 'Walking'), h('h2', {}, run.title), h('div.row', {}, h('button.primary', { onclick: showFocus }, 'Back to it'), h('span', {}, `${length((Date.now() - run.started) / 60000)} in`))]
    : now ? [h('p.eyebrow', {}, 'Now'), h('h2', {}, now.ev.title), h('div.row', {}, now.ev.self ? h('button.primary', { onclick: () => begin(now) }, icon('play'), 'Start') : h('button.glass', { onclick: () => openEvent(now) }, 'Look'), h('span', {}, `${length(until(now) + now.dur)} left`)), other]
      : next ? [h('p.eyebrow', {}, 'Next'), h('h2', {}, next.ev.title), h('div.row', {}, h('button.glass', { onclick: () => openEvent(next) }, 'Look'), h('span', {}, inTime(next)))]
        : [h('p.eyebrow', {}, 'Now'), h('h2', {}, 'Nothing.'), h('p', {}, "That's allowed.")]).filter(Boolean));
  const due = habits().filter((x) => isOn(x, t)).sort((a, b) => Number(isDone(a, t)) - Number(isDone(b, t))).slice(0, narrow() ? 3 : 7);
  fill(extra, h('p.voice', {}, voice()),
    due.length ? h('div.rings', {}, due.map((x) => h('span', { onpointerenter: (e) => { const r = e.currentTarget.getBoundingClientRect(); showTip(r.left + r.width / 2, r.top, x.name, 'Habit'); }, onpointerleave: hideTip }, ringButton(x, t, 38)))) : '',
    late.length ? h('button.slip', { onclick: () => openLate(late) }, late.length === 1 ? 'One slipped by' : `${late.length} slipped by`) : '');
}
function openLate(late) {
  sheet(h('div.card', {}, h('header', {}, h('p.eyebrow', {}, 'It happens'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), h('h2', {}, 'Slipped by'),
    late.map((x) => h('div.item', { style: { '--c': (TAGS[x.ev.tag] ?? TAGS.other).color } }, h('i.dot'), h('div', {}, h('b', {}, x.ev.title), h('small', {}, `${dayLabel(x.date)}, ${clock(x.start)}`)), h('button.link', { onclick: () => moveIt(x) }, 'Move'), h('button.link', { onclick: () => { closeSheet(); toast('Let go.', undoable(() => patch(x.id, { let: true }))); } }, 'Let go'))),
    h('div.row', {}, h('button', { onclick: () => { closeSheet(); toast('All let go. Clean slate.', undoable(() => late.forEach((x) => patch(x.id, { let: true })))); } }, 'Let all of it go'))), { label: 'Slipped by' });
}
const draw = () => { drawNow(); drawCalendar(); };
register('calendar', { mount, draw, leave: () => { land = null; hideTip(); } });
