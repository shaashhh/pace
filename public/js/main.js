import { $, closeSheet, h, icon, narrow, sheet, sheetOpen, toast } from './ui.js';
import { api, net, setSettings, settings, startSync, sync, watch } from './store.js';
import { nowMin, today } from './time.js';
import { drawCalendar, go, moveLamp, step, view } from './calendar.js';
import { editEvent } from './event.js';
import { drawTalk, openTalk, setAi, talkPanel, tidy } from './talk.js';
import { drawFocus, sweep } from './focus.js';
import { checkNudges, handle } from './nudge.js';
import { openSettings } from './settings.js';
import { gate } from './gate.js';
import { drawNow } from './home.js';
import { drawMood } from './year.js';
import './today.js';
import './goals.js';
import { checkRing } from './ring.js';
import './habits.js';
import './graph.js';
import './notes.js';
import './insights.js';
import { nav, drawWindow, openWindow, WINDOWS } from './nav.js';
import { paintHour, paintPeak } from './peak.js';
import { dayCount } from './plan.js';

const talk = (on) => (on ? openTalk() : document.body.classList.remove('talking'));

function shell() {
  const open = (k) => { document.body.classList.remove('talking'); closeSheet(); openWindow(k); }, item = ([k, name]) => h('button', { 'data-window': k, onclick: () => open(k) }, icon(k), h('span', {}, name));
  const more = () => sheet(h('div.card.moregrid', {}, WINDOWS.filter(([k]) => !['today', 'calendar', 'goals', 'talk'].includes(k)).map(item), h('button', { onclick: openSettings }, icon('gear'), h('span', {}, 'Settings'))), { label: 'More' });
  document.body.append(h('div', { id: 'sky', 'aria-hidden': 'true' }), h('div.app', {},
    h('nav.rail', { 'aria-label': 'Windows' }, h('div.brand', {}, h('i'), 'pace'), WINDOWS.map(item), h('button.gear', { onclick: openSettings }, icon('gear'), h('span', {}, 'Settings')), h('button.talkdot', { 'data-window': 'talk', 'aria-label': 'Talk to Pace', onclick: () => open('talk') }, h('i')), h('button.morebtn', { onclick: more }, icon('more'), h('span', {}, 'More'))),
    h('header.top', {}, h('div', { id: 'bar' }), h('span', { id: 'net', role: 'status' }), h('div', { id: 'mood', role: 'group', 'aria-label': 'Colour today' })),
    h('div', { id: 'stage' })),
  h('button.fab', { 'aria-label': 'Talk to Pace', title: 'Talk to Pace', onclick: () => talk(true) }, h('i')), h('aside.talk', { 'aria-label': 'Talk' }, h('header', {}, h('b', {}, 'Talk'), h('button.round', { 'aria-label': 'Close', onclick: () => talk(false) }, icon('close'))), talkPanel()));
}
let painted = '';
/** The mountain is repainted only when the hour, the size or the climb has changed. */
function drawSky() {
  const box = $('#sky'); if (!box) return;
  const c = dayCount(), climb = nav.at === 'today' ? (c.all ? c.done / c.all : 0) : null, key = [nav.at, innerWidth, box.clientHeight, Math.floor(nowMin() / 5), climb?.toFixed(3)].join();
  if (key === painted) return;
  painted = key;
  paintPeak(box, { min: nowMin(), climb, floor: nav.at === 'today' ? 0.71 : 0.76 });
}
function drawNet() { $('#net').textContent = net.full ? 'This device is full' : net.state === 'offline' ? 'Offline. Kept here.' : net.state === 'signed-out' ? 'Signed out' : ''; }

async function draw() {
  if (net.state === 'signed-out' && !$('.gate')) { // signed out elsewhere: keep local work, ask again
    try { const s = await api('status'); if (!s.owner && !$('.gate')) { await gate(s); sync(); } } catch { /* offline */ }
  }
  drawWindow(); drawSky(); drawTalk(); drawFocus(); drawMood(); drawNet();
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
  nav.changed = drawSky;
  $('#stage').addEventListener('scroll', (e) => document.documentElement.style.setProperty('--scroll', Math.min(460, Math.round(e.currentTarget.scrollTop))), { passive: true });
  watch(draw);
  const last_ = localStorage.getItem('pace-window');
  openWindow(WINDOWS.some(([k]) => k === last_) && performance.getEntriesByType('navigation')[0]?.type === 'reload' ? last_ : settings().open ?? 'today');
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
    if (innerWidth === w && view.mode !== 'month') return drawSky();
    w = innerWidth;
    if (thin !== narrow()) { thin = narrow(); const b = $('[data-mode=week]'); if (b) b.textContent = thin ? '3 days' : 'Week'; }
    drawSky();
    if (nav.at === 'calendar') { drawNow(); drawCalendar(); }
  });
  let last = today();
  setInterval(() => {
    if (last !== today()) { if (view.date === last) view.date = today(); last = today(); }
    sweep(); checkRing(); checkNudges();
    if (document.hidden) return;
    paintHour(nowMin()); moveLamp(); drawMood();
    drawSky();
    if (nav.at === 'calendar') { drawNow(); drawCalendar(); } else if (nav.at === 'today') drawWindow();
  }, 20000);
  setInterval(drawFocus, 500);
  checkNudges(); checkRing();
}
main();
