// The Start button. Five minutes, one tiny step, and then you really may quit.
import { $, closeSheet, embers, h, icon, toast } from './ui.js';
import { get, patch, put, undoable } from './store.js';
import { running } from './plan.js';
import { length, today } from './time.js';
import { colorOf } from './colors.js';
import { finish as finishTodo } from './todo.js';
import { trek } from './peak.js';
import { addLearned } from './plan.js';

const FIVE = 5 * 60000;
let open = false, rang = null, sound, lock;

export function startFocus({ title, tag = 'other', step = '', guess = 25, eventId = null, dumpId = null, date = today() }) {
  closeSheet();
  const old = running();
  if (old) finish(old, 'stopped', true);
  put('session', { title, tag, step, guess, eventId, dumpId, date, started: Date.now(), ended: null, kept: false });
  open = true;
  document.body.classList.remove('talking');
  try { sound ??= new AudioContext(); sound.resume(); } catch { /* silent is fine */ }
  drawFocus();
}
export const showFocus = () => { open = true; drawFocus(); };

function finish(s, outcome, quiet) {
  const actual = Math.max(1, Math.round((Date.now() - s.started) / 60000));
  const undo = undoable(() => {
    patch(s.id, { ended: Date.now(), actual, outcome });
    if (outcome === 'done' && s.dumpId && get(s.dumpId)) { const x = get(s.dumpId); if (!x.done) finishTodo(x); }
  });
  open = false;
  if (outcome === 'done') embers($('.focus .clock') ?? document.body);
  $('.focus')?.remove();
  lock?.release?.(); lock = null;
  if (quiet) return;
  if (['study', 'exam', 'class'].includes(s.tag) && actual >= 5) return toast(`${length(actual)} of ${s.title}. What would you tell a friend about it?`, undo, { placeholder: 'One line, your own words', done: (v) => { addLearned(v, s.title); toast('Kept. I will ask you again tomorrow.'); } });
  const off = s.guess ? actual / s.guess : 1;
  toast(outcome === 'done' ? `Done in ${length(actual)}.${off > 1.3 ? ` You guessed ${length(s.guess)}. Noted.` : off < 0.7 ? ' Faster than you thought.' : ''}`
    : actual >= 5 ? `${length(actual)}. More than zero.` : 'Fine. You opened it. That counts.', undo);
}

function ring() {
  navigator.vibrate?.([120, 80, 120]);
  if (!sound) return;
  const o = sound.createOscillator(), g = sound.createGain(), t = sound.currentTime;
  o.frequency.value = 392; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
  o.connect(g).connect(sound.destination); o.start(t); o.stop(t + 1.7);
}

const two = (n) => String(n).padStart(2, '0');
const face = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)}:${two(m % 60)}:${two(s % 60)}` : `${m}:${two(s % 60)}`; };

export function drawFocus() {
  const s = running();
  if (!s || !open) { $('.focus')?.remove(); if (!s) open = false; return; }
  const ms = Date.now() - s.started, five = ms >= FIVE;
  if (five && !s.kept && rang !== s.id) { rang = s.id; if (ms < FIVE + 60000) ring(); }
  const phase = `${s.id}${s.kept ? 'k' : five ? '5' : ''}`;
  let el = $('.focus');
  if (el?.dataset.phase !== phase) {
    el?.remove();
    if (!lock) navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    el = h('section.focus', { 'data-phase': phase, 'aria-label': 'Focus', style: { '--c': colorOf(s) } },
      h('div.glow'), trek(s.id, new Date().getHours() * 60),
      h('button.link.away', { onclick: () => { open = false; drawFocus(); } }, 'Back to calendar'),
      h('div.middle', {},
        h('p.eyebrow', {}, s.title),
        h('h1', {}, five && !s.kept ? "That's five." : s.step && !s.kept ? s.step : s.title),
        h('div.clock', { role: 'timer' }),
        h('p.dim.hintline'),
        five && !s.kept
          ? h('div.row', {}, h('button.primary', { onclick: () => patch(s.id, { kept: true }) }, 'Keep going'), h('button', { onclick: () => finish(s, 'stopped') }, 'Quit'), h('button', { onclick: () => finish(s, 'done') }, 'Finished it'))
          : h('div.row', {}, h('button', { class: s.kept ? 'primary' : '', onclick: () => finish(s, 'done') }, icon('check'), 'Done'), h('button', { onclick: () => finish(s, 'stopped') }, 'Stop here'))));
    document.body.append(el);
  }
  $('.clock', el).textContent = s.kept ? face(ms) : face(FIVE - ms);
  $('.hintline', el).textContent = s.kept ? (ms / 60000 > s.guess ? `Past the ${length(s.guess)} you guessed. Normal. Press Done when it's done and I'll remember.` : `of the ${length(s.guess)} you guessed`)
    : five ? 'You can quit now. I meant it.' : 'Five minutes. Then you can quit.';
  el.style.setProperty('--p', s.kept ? 1 : Math.min(1, ms / FIVE));
}

/** A timer nobody stopped would ruin the time estimates, so it is closed without counting. */
export function sweep() {
  const s = running();
  if (s && Date.now() - s.started > 5 * 3600000) { patch(s.id, { ended: Date.now(), actual: 0, outcome: 'lost' }); open = false; }
}
