// The moment a block starts. Three ways out, none of them "15 more minutes".
import { closeSheet, h, icon, sheet, sheetOpen } from './ui.js';
import { get } from './store.js';
import { events, firstStep, running, sessionFor, until } from './plan.js';
import { expand, occursOn, today } from './time.js';
import { MOODS } from './tags.js';
import { colorOf } from './colors.js';
import { openWindow } from './nav.js';
import { colorDay, openDay } from './year.js';
import { handleRing } from './ring.js';
import { moveIt, openEvent, shrink } from './event.js';
import { showFocus, startFocus } from './focus.js';
import { go } from './calendar.js';
import { editTodo } from './todo.js';

const seen = new Set(JSON.parse(sessionStorage.getItem('pace-seen') || '[]'));
const begin = (o) => startFocus({ title: o.ev.title, tag: o.ev.tag, step: firstStep(o.ev), guess: o.dur, eventId: o.id, date: o.date });

export function openNudge(o) {
  sheet(h('div.card.nudge', { style: { '--c': colorOf(o.ev) } },
    h('header', {}, h('p.eyebrow', {}, h('i.dot'), 'Now'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
    h('h2', {}, o.ev.title), h('p.step', {}, h('small', {}, 'First step'), firstStep(o.ev)),
    h('button.primary.big', { onclick: () => begin(o) }, icon('play'), 'Start, five minutes'),
    h('div.row', {}, h('button', { onclick: () => shrink(o) }, 'Shrink it to 10 min'), h('button', { onclick: () => moveIt(o) }, 'Move it'))),
  { label: `${o.ev.title} starts now` });
}

export function checkNudges() {
  if (running() || sheetOpen() || document.hidden) return;
  const t = today();
  const o = expand(events(), t, t).find((x) => x.start != null && x.ev.self && until(x) <= 0 && until(x) > -3 && !seen.has(`${x.key}|${x.start}`) && !sessionFor(x));
  if (!o) return;
  seen.add(`${o.key}|${o.start}`);
  sessionStorage.setItem('pace-seen', JSON.stringify([...seen].slice(-50)));
  openNudge(o);
}

/** Opened from a notification. */
export function handle(go_) {
  if (!go_ || typeof go_ !== 'object') return;
  if (go_.kind === 'five') return showFocus();
  if (go_.kind === 'alarm') return handleRing(go_);
  if (go_.kind === 'habit') return openWindow('today');
  if (go_.kind === 'todo') { openWindow('todo'); const x = go_.todo && get(go_.todo); return void (x && go_.action === 'open' && editTodo(x)); }
  if (['morning', 'check', 'test', 'plain'].includes(go_.kind)) return openWindow('today');
  if (go_.kind === 'day' && go_.date) return MOODS[go_.action] ? colorDay(go_.date, go_.action) : openDay(go_.date);
  const ev = go_.event && get(go_.event);
  if (!ev || !go_.date || !occursOn(ev, go_.date)) return;
  const o = { id: ev.id, key: `${ev.id}|${go_.date}`, date: go_.date, start: ev.start, dur: ev.dur, ev };
  seen.add(`${o.key}|${o.start}`);
  go(go_.date);
  if (sessionFor(o)) return running() ? showFocus() : openEvent(o);
  if (go_.action === 'start') return begin(o);
  if (go_.action === 'move') return moveIt(o);
  ev.self ? openNudge(o) : openEvent(o);
}
