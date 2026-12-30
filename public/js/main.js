import { $, closeSheet, h, icon, narrow, sheet, sheetOpen, toast } from './ui.js';
import { api, net, setSettings, settings, startSync, sync, undoLast, wakeSync, watch } from './store.js';
import { nowMin, today } from './time.js';
import { drawCalendar, fitDay, go, moveLamp, step, toggleSide, view, zoom } from './calendar.js';
import { keys } from './hands.js';
import { quickAdd } from './event.js';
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
import './todo.js';
import './insights.js';
import { nav, drawWindow, openWindow, WINDOWS } from './nav.js';
import { paintHour, paintPeak } from './peak.js';
import { dayCount } from './plan.js';
import { keepPush, knowPush } from './push.js';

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

function shortcuts() {
  const row = (k, t) => h('div', {}, h('kbd', {}, k), h('span', {}, t));
  sheet(h('div.card.keys', {}, h('h2', {}, 'Keys'), h('div.keylist', {}, [['D X W B', 'Day, 3 days, week, 2 weeks'], ['M Y L', 'Month, year, list'], ['T', 'Today'], ['N', 'New block'], ['+ - 0', 'Zoom in, out, fit my day'], ['Ctrl scroll', 'Zoom where you point'], ['Arrows', 'Turn the page, or move the chosen block'], ['Shift \u2191 \u2193', 'Make the chosen block longer or shorter'], ['Alt drag', 'Copy instead of move'], ['Shift drag', 'Five-minute steps'], ['Ctrl D C X V', 'Duplicate, copy, cut, paste'], ['Del', 'Delete'], ['Ctrl Z', 'Take it back'], ['\\', 'Side panel'], ['/', 'Talk'], ['1 to 9', 'The other windows']].map(([a, b]) => row(a, b)))), { label: 'Keys' });
}
function keysDown(e) {
  if (e.key === 'Escape' && document.body.classList.contains('talking') && !sheetOpen()) return talk(false);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !$('.focus') && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); return void toast(undoLast() ? 'Taken back.' : 'Nothing left to take back.'); }
  if (nav.at === 'calendar' && !sheetOpen() && !$('.focus, .gate, .menu') && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && keys(e)) return e.preventDefault();
  if (e.ctrlKey || e.metaKey || e.altKey || $('.menu') || sheetOpen() || $('.focus') || $('.gate') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const cal = nav.at === 'calendar' && { t: () => go(today()), d: () => go(view.date, 'day'), w: () => go(view.date, 'week'), m: () => go(view.date, 'month'), x: () => go(view.date, 'three'), b: () => go(view.date, 'two'), y: () => go(view.date, 'year'), l: () => go(view.date, 'list'), '+': () => zoom(1.3), '=': () => zoom(1.3), '-': () => zoom(0.77), 0: () => fitDay(false), '\\': toggleSide, '?': shortcuts, ArrowLeft: () => step(-1), ArrowRight: () => step(1) };
  const act = cal?.[e.key] ?? { n: () => quickAdd({ date: nav.at === 'calendar' ? view.date : today(), start: Math.min(1380, Math.ceil(nowMin() / 30) * 30), dur: 60 }), '/': () => talk(true) }[e.key] ?? (WINDOWS[+e.key - 1] && (() => openWindow(WINDOWS[+e.key - 1][0])));
  if (act) { e.preventDefault(); act(); }
}

/** A new version takes over as soon as nobody is in the middle of something. */
let worker = null, looked = 0, newer = false;
const inUse = () => sheetOpen() || $('.focus') || $('.editing') || $('#say')?.value || /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '');
function updates() {
  if (!('serviceWorker' in navigator)) return;
  const had = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('/sw.js').then((r) => { worker = r; looked = Date.now(); }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { newer = true; swap(); } });
}
function swap() { if (newer && !inUse()) { newer = false; location.reload(); } }
function lookForUpdate() { if (worker && Date.now() - looked > 300000) { looked = Date.now(); worker.update().catch(() => {}); } }

let day = today();
/** The day moved on: whoever was looking at "today" still is. */
function newDay() { if (day === today()) return false; if (view.date === day) view.date = today(); day = today(); return true; }
/** Pace is being looked at again. Redraw at once with the right day and time, then fetch what changed elsewhere. */
let woke = 0;
function wake() {
  if (document.hidden) return;
  newDay(); paintHour(nowMin()); draw(); if (nav.at === 'calendar') moveLamp();
  sweep(); checkRing(); checkNudges(); wakeSync(); swap(); lookForUpdate();
  if (Date.now() - woke > 60000) { woke = Date.now(); api('ai').then((c) => setAi(c.connected)).catch(() => {}); } // it may have been connected on another device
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
  nav.changed = () => { drawSky(); drawMood(); };
  $('#stage').addEventListener('scroll', (e) => document.documentElement.style.setProperty('--scroll', Math.min(460, Math.round(e.currentTarget.scrollTop))), { passive: true });
  watch(draw);
  const last_ = localStorage.getItem('pace-window');
  openWindow(WINDOWS.some(([k]) => k === last_) && performance.getEntriesByType('navigation')[0]?.type === 'reload' ? last_ : settings().open ?? 'today');
  if (nav.at === 'calendar') drawCalendar(true);
  draw();
  startSync().then(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (net.state === 'ok' && settings().tz !== tz) setSettings({ tz });
    tidy(); sweep(); knowPush().then(keepPush).then(draw);
    if (location.hash.startsWith('#go=')) {
      try { handle(JSON.parse(decodeURIComponent(location.hash.slice(4)))); } catch { /* ignore */ }
      history.replaceState(null, '', '/');
    }
  });
  woke = Date.now(); api('ai').then((c) => setAi(c.connected)).catch(() => {});
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.changed) sync(); if (e.data?.go) sync().then(() => handle(e.data.go)); });
  addEventListener('keydown', keysDown);
  let w = innerWidth, thin = narrow();
  addEventListener('resize', () => {
    if (innerWidth === w && view.mode !== 'month') return drawSky();
    w = innerWidth;
    if (thin !== narrow()) { thin = narrow(); }
    drawSky();
    if (nav.at === 'calendar') { drawNow(); drawCalendar(); }
  });
  setInterval(() => {
    const turned = newDay();
    sweep(); checkRing(); checkNudges(); swap();
    if (document.hidden) return;
    lookForUpdate(); paintHour(nowMin());
    if (turned) draw();
    moveLamp(); drawMood(); drawSky();
    if (nav.at === 'calendar') { drawNow(); drawCalendar(); } else if (nav.at === 'today') drawWindow();
  }, 10000);
  document.addEventListener('visibilitychange', wake);
  for (const e of ['focus', 'pageshow', 'online']) addEventListener(e, wake);
  setInterval(drawFocus, 500);
  checkNudges(); checkRing();
}
main();
