import { $, h, icon, narrow, sheetOpen } from './ui.js';
import { api, net, setSettings, settings, startSync, sync, watch } from './store.js';
import { firstStep, nowAndNext, running, slipped, until } from './plan.js';
import { clock, dayLabel, length, today } from './time.js';
import { TAGS } from './tags.js';
import { drawCalendar, go, moveLamp, step, view } from './calendar.js';
import { editEvent, moveIt, openEvent } from './event.js';
import { drawTalk, setAi, talkPanel, tidy } from './talk.js';
import { drawFocus, showFocus, startFocus, sweep } from './focus.js';
import { checkNudges, handle } from './nudge.js';
import { openSettings } from './settings.js';
import { gate } from './gate.js';
import { patch, undoable } from './store.js';
import { toast } from './ui.js';

const talk = (on = true) => { document.body.classList.toggle('talking', on); if (on) { drawTalk(); $('#say').focus(); } };

function shell() {
  const mode = (m, label) => h('button', { 'data-mode': m, onclick: () => go(view.date, m) }, label);
  document.body.append(h('div.app', {},
    h('header.top', {},
      h('div.brand', {}, h('i'), 'pace'),
      h('h1', { id: 'title' }),
      h('div.nav', {}, h('button.round', { 'aria-label': 'Back', onclick: () => step(-1) }, icon('left')), h('button.today', { onclick: () => go(today()) }, 'Today'), h('button.round', { 'aria-label': 'Forward', onclick: () => step(1) }, icon('right'))),
      h('div.modes', { role: 'group', 'aria-label': 'View' }, mode('day', 'Day'), mode('week', narrow() ? '3 days' : 'Week'), mode('month', 'Month')),
      h('span', { id: 'net', role: 'status' }),
      h('button.round.add', { 'aria-label': 'New block', onclick: () => editEvent({ date: view.date }) }, icon('plus')),
      h('button.round', { 'aria-label': 'Settings', onclick: openSettings }, icon('gear'))),
    h('main', { id: 'calendar' }),
    h('aside', { id: 'side' }, h('div', { id: 'now' }), h('div.panel', {}, talkPanel())),
    h('div.dock', {}, h('div', { id: 'dock-now' }), h('button.pill', { onclick: () => talk() }, 'Say it or dump it'))));
}

function drawNow() {
  const run = running(), { now, next } = nowAndNext(), late = slipped(), o = now ?? next;
  const color = (tag) => ({ '--c': (TAGS[tag] ?? TAGS.other).color });
  const begin = (x) => startFocus({ title: x.ev.title, tag: x.ev.tag, step: firstStep(x.ev), guess: x.dur, eventId: x.id, date: x.date });
  const inTime = (x) => { const m = until(x); return m < 720 ? `in ${length(m)}` : `${dayLabel(x.date)}, ${clock(x.start)}`; };
  let card;
  if (run) card = h('div.nowcard.on', { style: color(run.tag) }, h('p.eyebrow', {}, 'Running'), h('h2', {}, run.title), h('p.dim', {}, `${length((Date.now() - run.started) / 60000)} in`), h('button.primary', { onclick: showFocus }, 'Back to it'));
  else if (now) card = h('div.nowcard.on', { style: color(now.ev.tag) }, h('p.eyebrow', {}, 'Now'), h('h2', {}, now.ev.title),
    h('p.dim', {}, `${length(until(now) + now.dur)} left`), now.ev.self ? h('button.primary', { onclick: () => begin(now) }, icon('play'), 'Start') : h('button', { onclick: () => openEvent(now) }, 'Look'));
  else if (next) card = h('div.nowcard', { style: color(next.ev.tag) }, h('p.eyebrow', {}, 'Next'), h('h2', {}, next.ev.title), h('p.dim', {}, inTime(next)), h('button', { onclick: () => openEvent(next) }, 'Look'));
  else card = h('div.nowcard', {}, h('p.eyebrow', {}, 'Now'), h('h2', {}, 'Nothing.'), h('p.dim', {}, "That's allowed."));
  $('#now').replaceChildren(card,
    !run && now && next ? h('button.after', { onclick: () => openEvent(next), style: color(next.ev.tag) }, h('i.dot'), h('span', {}, next.ev.title), h('small', {}, inTime(next))) : '',
    late.length ? h('div.late', {}, h('p', {}, late.length === 1 ? 'One slipped by. It happens.' : `${late.length} slipped by. It happens.`), late.slice(-3).map((x) => h('div', {}, h('span', {}, x.ev.title),
      h('button.link', { onclick: () => moveIt(x) }, 'Move'), h('button.link', { onclick: () => toast('Let go.', undoable(() => patch(x.id, { let: true }))) }, 'Let go')))) : '');

  const dock = $('#dock-now');
  dock.replaceChildren(run ? h('button.strip.on', { style: color(run.tag), onclick: showFocus }, h('i.dot'), h('b', {}, run.title), h('small', {}, `${length((Date.now() - run.started) / 60000)} in`))
    : o ? h('div.strip', { class: now ? 'on' : '', style: color(o.ev.tag) }, h('button', { onclick: () => openEvent(o) }, h('i.dot'), h('b', {}, o.ev.title), h('small', {}, now ? `${length(until(now) + now.dur)} left` : inTime(o))), now?.ev.self && h('button.primary.small', { onclick: () => begin(now) }, 'Start')) : '',
  late.length && !run ? h('div.strip.quiet', {}, h('span', {}, late.length === 1 ? `${late[0].ev.title} slipped by` : `${late.length} slipped by`), h('button.link', { onclick: () => moveIt(late.at(-1)) }, 'Move'), h('button.link', { onclick: () => toast('Let go.', undoable(() => late.forEach((x) => patch(x.id, { let: true })))) }, 'Let go')) : '');
}

function drawNet() {
  $('#net').textContent = net.full ? 'This device is full' : net.state === 'offline' ? 'Offline. Kept here.' : net.state === 'signed-out' ? 'Signed out' : '';
}

async function draw() {
  if (net.state === 'signed-out' && !$('.gate')) { // signed out elsewhere: keep local work, ask again
    try { const s = await api('status'); if (!s.owner && !$('.gate')) { await gate(s); sync(); } } catch { /* offline */ }
  }
  drawCalendar(); drawNow(); drawTalk(); drawFocus(); drawNet();
}

function keysDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || sheetOpen() || $('.focus') || $('.gate') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const act = { t: () => go(today()), d: () => go(view.date, 'day'), w: () => go(view.date, 'week'), m: () => go(view.date, 'month'), ArrowLeft: () => step(-1), ArrowRight: () => step(1), n: () => editEvent({ date: view.date }), '/': () => talk() }[e.key];
  if (act) { e.preventDefault(); act(); }
}

async function main() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  let status = null;
  try { status = await api('status'); } catch { /* offline: use what is stored here */ }
  if (status ? !status.owner : !localStorage.getItem('pace:rev')) {
    if (!status) { document.body.append(h('main.gate', {}, h('h1', {}, 'pace'), h('p.dim', {}, "Can't reach the server. Check your internet and reload."))); return; }
    await gate(status);
  }
  shell();
  watch(draw);
  drawCalendar(true); draw();
  startSync().then(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (net.state === 'ok' && settings().tz !== tz) setSettings({ tz });
    tidy(); sweep();
    if (location.hash.startsWith('#go=')) {
      try { handle(JSON.parse(decodeURIComponent(location.hash.slice(4)))); } catch { /* ignore */ }
      history.replaceState(null, '', '/');
    }
  });
  api('ai').then((c) => setAi(c.connected)).catch(() => {});
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.go) sync().then(() => handle(e.data.go)); });
  addEventListener('keydown', keysDown);
  let w = innerWidth, wide = narrow();
  addEventListener('resize', () => { if (innerWidth === w && view.mode !== 'month') return; w = innerWidth; if (wide !== narrow()) { wide = narrow(); $('[data-mode=week]').textContent = wide ? '3 days' : 'Week'; } drawCalendar(); });
  let last = today();
  setInterval(() => {
    if (last !== today()) { if (view.date === last) view.date = today(); last = today(); }
    sweep(); moveLamp(); drawNow(); checkNudges();
    if (!document.hidden) drawCalendar();
  }, 20000);
  setInterval(drawFocus, 500);
  checkNudges();
}
main();
