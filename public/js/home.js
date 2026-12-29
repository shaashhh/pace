// The main window: the walk along the top, the calendar under it.
import { closeSheet, fill, h, icon, narrow, sheet, toast } from './ui.js';
import { all, patch, put, remove, undoable } from './store.js';
import { events, firstStep, habits, isDone, isNow, isOn, nowAndNext, running, sessionFor, slipped, until, voice } from './plan.js';
import { addDays, clock, dayLabel, diffDays, expand, feltDay, length, nowMin, ROLL, today } from './time.js';
import { guessTag, TAGS } from './tags.js';
import { drawCalendar, go, MODES, setTray, step, view, viewMenu } from './calendar.js';
import { carry } from './hands.js';
import { moveIt, openEvent, quickAdd } from './event.js';
import { showFocus, startFocus } from './focus.js';
import { ringButton } from './habits.js';
import { drawScene } from './scene.js';
import { hideTip, showTip } from './charts.js';
import { nav, register } from './nav.js';

let land, words, extra;
const folded = () => localStorage.getItem('pace-fold') === '1';
export const begin = (x) => startFocus({ title: x.ev.title, tag: x.ev.tag, step: firstStep(x.ev), guess: x.dur, eventId: x.id, date: x.date });

function mount(el, bar) {
  const mode = (m) => h('button', { 'data-mode': m, onclick: () => { view.find = ''; go(view.date, m); } }, MODES.find(([k]) => k === m)[1]);
  bar.append(h('h1', { id: 'title' }), h('div.nav', {}, h('button.round', { 'aria-label': 'Back', onclick: () => step(-1) }, icon('left')), h('button.today', { onclick: () => go(today()) }, 'Today'), h('button.round', { 'aria-label': 'Forward', onclick: () => step(1) }, icon('right'))),
    h('div.modes', { role: 'group', 'aria-label': 'View' }, mode('day'), mode('three'), mode('week'), mode('month'), h('button.modemore', { 'aria-label': 'More views and options', onclick: (e) => viewMenu(e.currentTarget.getBoundingClientRect()) }, h('b'), icon('down'))), h('button.pillbtn.add', { 'aria-label': 'New block', onclick: (e) => quickAdd({ date: view.date, start: Math.min(1380, Math.ceil(nowMin() / 30) * 30), dur: 60 }, e.currentTarget.getBoundingClientRect()) }, icon('plus'), h('span', {}, 'New')));
  const fold = h('button.round.fold', { 'aria-label': 'Hide or show the walk', onclick: () => { localStorage.setItem('pace-fold', folded() ? '0' : '1'); shape(); draw(); } }, icon('fold'));
  const scene = h('section.scene', { 'aria-label': 'Now' }, land = h('div.land'), words = h('div.words'), extra = h('div.extra'), fold), shape = () => scene.classList.toggle('folded', folded());
  land.addEventListener('pointerover', (e) => { const l = e.target.closest('.lantern'); if (!l) return hideTip(); const r = l.getBoundingClientRect(), [a, b] = l.dataset.tip.split('\n'); showTip(r.left + r.width / 2, r.top, a, b); });
  land.addEventListener('pointerleave', hideTip);
  shape();
  setTray(tray);
  el.append(scene, h('div.calrow', {}, h('main', { id: 'calendar' }), h('aside.calside', { 'aria-label': 'Beside the calendar', hidden: true })));
}
/** Thoughts with no time yet. Drag one onto the calendar and it has one. */
function tray() {
  const list = all('dump').filter((x) => !x.done).sort((a, b) => b.at - a.at);
  return h('div.tray', {}, h('h3', {}, 'Waiting for a time'), list.length ? list.slice(0, 12).map((x) => h('div.trayitem', { style: { '--c': (TAGS[x.tag] ?? TAGS.other).color }, onpointerdown: (e) => carry(e, { title: x.text, dur: x.minutes ?? 30, tag: x.tag, land: (to) => { put('event', { title: x.text, date: to.date, start: to.start, dur: to.start == null ? 0 : to.dur, days: 1, tag: x.tag ?? 'other', self: true, step: x.step ?? '', notes: '', repeat: null }); remove(x.id); } }) }, h('i.dot'), h('span', {}, x.text), h('small', {}, `${x.minutes ?? 30}m`))) : h('p.dim', {}, 'Nothing. Type below, then drag it across.'),
    h('form', { onsubmit: (e) => { e.preventDefault(); const i = e.currentTarget.firstChild, text = i.value.trim(); if (text) put('dump', { text, tag: guessTag(text), at: Date.now() }); } }, h('input', { placeholder: 'Something to fit in', 'aria-label': 'Something to fit in', maxLength: 200 })));
}
export function drawNow() {
  if (nav.at !== 'calendar' || !land) return;
  const run = running(), { now, next } = nowAndNext(), late = slipped(), t = feltDay(), base = addDays(t, 0);
  const at = (o) => diffDays(base, o.date) * 1440 + o.start - ROLL, min = diffDays(base, today()) * 1440 + nowMin() - ROLL;
  const items = expand(events(), base, addDays(base, 1)).filter((o) => o.start != null && at(o) >= 0 && at(o) < 1440).map((o) => ({ at: at(o), title: `${o.ev.title}\n${clock(o.start)}`, color: (TAGS[o.ev.tag] ?? TAGS.other).color, done: sessionFor(o)?.outcome === 'done', live: isNow(o) && sessionFor(o)?.outcome !== 'done', onclick: () => { hideTip(); openEvent(o); } }));
  drawScene(land, { seed: base, min, items, walking: Boolean(run) });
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
export function openLate(late) {
  sheet(h('div.card', {}, h('header', {}, h('p.eyebrow', {}, 'It happens'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), h('h2', {}, 'Slipped by'),
    late.map((x) => h('div.item', { style: { '--c': (TAGS[x.ev.tag] ?? TAGS.other).color } }, h('i.dot'), h('div', {}, h('b', {}, x.ev.title), h('small', {}, `${dayLabel(x.date)}, ${clock(x.start)}`)), h('button.link', { onclick: () => moveIt(x) }, 'Move'), h('button.link', { onclick: () => { closeSheet(); toast('Let go.', undoable(() => patch(x.id, { let: true }))); } }, 'Let go'))),
    h('div.row', {}, h('button', { onclick: () => { closeSheet(); toast('All let go. Clean slate.', undoable(() => late.forEach((x) => patch(x.id, { let: true })))); } }, 'Let all of it go'))), { label: 'Slipped by' });
}
const draw = () => { drawNow(); drawCalendar(); };
register('calendar', { mount, draw, leave: () => { land = null; hideTip(); } });
