import { $, h, icon, narrow, sheetOpen, toast } from './ui.js';
import { api, net, setSettings, settings, startSync, sync, watch } from './store.js';
import { nowMin, today } from './time.js';
import { drawCalendar, go, moveLamp, step, view } from './calendar.js';
import { editEvent } from './event.js';
import { drawTalk, setAi, talkPanel, tidy } from './talk.js';
import { drawFocus, sweep } from './focus.js';
import { checkNudges, handle } from './nudge.js';
import { openSettings } from './settings.js';
import { gate } from './gate.js';
import { drawNow } from './home.js';
import { drawMood } from './year.js';
import './habits.js';
import './graph.js';
import './notes.js';
import './insights.js';
import { nav, drawWindow, openWindow, WINDOWS } from './nav.js';
import { paintHour } from './scene.js';

const talk = (on = !document.body.classList.contains('talking')) => { document.body.classList.toggle('talking', on); if (on) { drawTalk(); $('#say').focus(); } };

function shell() {
  const item = ([k, name]) => h('button', { 'data-window': k, onclick: () => { document.body.classList.remove('talking'); openWindow(k); } }, icon(k), h('span', {}, name));
  document.body.append(h('div.app', {},
    h('nav.rail', { 'aria-label': 'Windows' }, h('div.brand', {}, h('i'), 'pace'), WINDOWS.map(item), h('button.gear', { onclick: openSettings }, icon('gear'), h('span', {}, 'Settings'))),
    h('header.top', {}, h('div', { id: 'bar' }), h('span', { id: 'net', role: 'status' }), h('div', { id: 'mood', role: 'group', 'aria-label': 'Colour today' }), h('button.round.only-narrow', { 'aria-label': 'Settings', onclick: openSettings }, icon('gear'))),
    h('div', { id: 'stage' })),
  h('button.fab', { 'aria-label': 'Talk to Pace', onclick: () => talk() }, h('i'), h('span', {}, 'Say it or dump it')), h('aside.talk', { 'aria-label': 'Talk' }, talkPanel()));
}
function drawNet() { $('#net').textContent = net.full ? 'This device is full' : net.state === 'offline' ? 'Offline. Kept here.' : net.state === 'signed-out' ? 'Signed out' : ''; }

async function draw() {
  if (net.state === 'signed-out' && !$('.gate')) { // signed out elsewhere: keep local work, ask again
    try { const s = await api('status'); if (!s.owner && !$('.gate')) { await gate(s); sync(); } } catch { /* offline */ }
  }
  drawWindow(); drawTalk(); drawFocus(); drawMood(); drawNet();
}

function keysDown(e) {
  if (e.key === 'Escape' && document.body.classList.contains('talking') && !sheetOpen()) return talk(false);
  if (e.ctrlKey || e.metaKey || e.altKey || sheetOpen() || $('.focus') || $('.gate') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const cal = nav.at === 'calendar' && { t: () => go(today()), d: () => go(view.date, 'day'), w: () => go(view.date, 'week'), m: () => go(view.date, 'month'), ArrowLeft: () => step(-1), ArrowRight: () => step(1) };
  const act = cal?.[e.key] ?? { n: () => editEvent({ date: nav.at === 'calendar' ? view.date : today() }), '/': () => talk(true) }[e.key] ?? (WINDOWS[+e.key - 1] && (() => openWindow(WINDOWS[+e.key - 1][0])));
  if (act) { e.preventDefault(); act(); }
}

/** A new version takes over as soon as nobody is in the middle of something. */
function updates() {
  if (!('serviceWorker' in navigator)) return;
  const had = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('/sw.js').then((r) => setInterval(() => r.update().catch(() => {}), 3600000)).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    const busy = sheetOpen() || $('.focus') || $('#say')?.value || /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '');
    busy ? toast('There is a newer Pace. Reload when you like.') : location.reload();
  });
}

async function main() {
  updates();
  paintHour(nowMin());
  let status = null;
  try { status = await api('status'); } catch { /* offline: use what is stored here */ }
  if (status ? !status.owner : !localStorage.getItem('pace:rev')) {
    if (!status) { document.body.append(h('main.gate', {}, h('h1', {}, 'pace'), h('p.dim', {}, "Can't reach the server. Check your internet and reload."))); return; }
    await gate(status);
  }
  shell();
  watch(draw);
  const last_ = localStorage.getItem('pace-window');
  openWindow(WINDOWS.some(([k]) => k === last_) && performance.getEntriesByType('navigation')[0]?.type === 'reload' ? last_ : 'calendar');
  if (nav.at === 'calendar') drawCalendar(true);
  draw();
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
  let w = innerWidth, thin = narrow();
  addEventListener('resize', () => {
    if (innerWidth === w && view.mode !== 'month') return;
    w = innerWidth;
    if (thin !== narrow()) { thin = narrow(); const b = $('[data-mode=week]'); if (b) b.textContent = thin ? '3 days' : 'Week'; }
    if (nav.at === 'calendar') { drawNow(); drawCalendar(); }
  });
  let last = today();
  setInterval(() => {
    if (last !== today()) { if (view.date === last) view.date = today(); last = today(); }
    sweep(); checkNudges();
    if (document.hidden) return;
    paintHour(nowMin()); moveLamp(); drawMood();
    if (nav.at === 'calendar') { drawNow(); drawCalendar(); }
  }, 20000);
  setInterval(drawFocus, 500);
  checkNudges();
}
main();
