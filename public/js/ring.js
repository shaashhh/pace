// Alarms: setting them, hearing them while Pace is open, and answering them.
import { $, closeSheet, fill, h, icon, sheet, toast } from './ui.js';
import { all, api, get, patch, put, remove, settings, undoable } from './store.js';
import { logOf, setLog } from './plan.js';
import { clock, DAY_NAMES, nowMin, toHHMM, today, toMin } from './time.js';
import { alarmOn, ringing } from './alarms.js';
import { openWindow } from './nav.js';

/* ---------- ringing, while Pace is open ---------- */
let ac, loop, up = null; const heard = new Set();
addEventListener('pointerdown', () => { try { ac ??= new AudioContext(); if (ac.state === 'suspended') ac.resume(); } catch { /* no sound here */ } }, { passive: true });
function tone(loud) { // three warm notes, louder each round
  if (!ac || ac.state !== 'running') return;
  let vol = loud ? 0.12 : 0.05;
  const once = () => { [523.25, 659.25, 783.99, 659.25].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.2; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.55); }); vol = Math.min(0.75, vol * 1.25); if (loud) navigator.vibrate?.([300, 120, 300]); };
  once(); if (loud) loop = setInterval(once, 1300);
}
const hush = () => { clearInterval(loop); loop = null; };
/** Tells every device and the server that this one is answered. */
function answer(id, extra = {}) { const d = today(); setLog(d, { answered: [...new Set([...(logOf(d).answered ?? []), id])], ...extra }); }

export function showRing(n) {
  hush(); $('.ringing')?.remove(); up = n.alarm;
  const wake = n.alarm === 'wake', a = get(n.alarm), name = settings().name, stop = () => { hush(); up = null; $('.ringing')?.remove(); answer(n.alarm, wake ? { up: nowMin() } : {}); if (wake) { openWindow('today'); toast(`Up at ${clock(nowMin())}. Water, then light. Phone after.`); } };
  document.body.append(h('section.ringing', { role: 'alertdialog', 'aria-label': n.title }, h('div.sunrise'), h('p.eyebrow', {}, a?.title ?? n.title), h('div.clock', {}, toHHMM(nowMin())), h('h1', {}, wake ? `Morning${name ? `, ${name}` : ''}.` : n.title), h('p.dim', {}, (n.body || '').replace(/^Morning[^.]*\. /, '')), h('button.primary.big', { onclick: stop, autofocus: true }, wake ? "I'm up" : 'Stop')));
  if (n.loud) tone(true);
}
export function checkRing() {
  for (const n of ringing({ alarms: all('alarm'), logs: all('log'), settings: settings(), date: today(), min: nowMin() })) {
    if (heard.has(n.key)) continue;
    heard.add(n.key);
    if (n.loud) { if (up !== n.alarm) showRing(n); } else { tone(false); toast(`${n.title}. ${n.body}`); }
  }
}
/** From a tapped notification: only if it still needs an answer. */
export function handleRing(go) { const a = get(go.alarm); if (a?.loud && !(logOf(go.date).answered ?? []).includes(a.id) && go.date === today()) showRing({ alarm: a.id, title: a.title, loud: false }); }

/* ---------- the list ---------- */
const when = (a) => (a.date ? a.date : !a.days?.length ? 'Every day' : a.days.map((d) => DAY_NAMES[d].slice(0, 3)).join(', '));
export function nextAlarm() { const m = nowMin(), t = today(); return all('alarm').filter((a) => alarmOn(a, t) && a.time > m).sort((a, b) => a.time - b.time)[0] ?? null; }
export async function openAlarms() {
  const list = h('div.stacked'), bell = h('div.bell');
  const draw = () => fill(list, all('alarm').sort((a, b) => a.time - b.time).map((a) => h('div.alarm', { class: a.on === false ? 'off' : '' },
    h('button.about', { onclick: () => editAlarm(a) }, h('b', {}, clock(a.time)), h('span', {}, a.title), h('small', {}, `${when(a)}. ${a.loud ? 'Loud' : 'Quiet'}`)),
    h('label.switch', {}, h('input', { type: 'checkbox', role: 'switch', checked: a.on !== false, 'aria-label': `${a.title} on`, onchange: (e) => { patch(a.id, { on: e.target.checked }); draw(); } }), h('i')))));
  draw();
  sheet(h('div.card.settings', {}, h('header', {}, h('h2', {}, 'Alarms'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), list,
    h('div.row', {}, !get('wake') && h('button.primary', { onclick: () => { put('alarm', { title: 'Wake up', time: 420, days: [], loud: true, on: true, at: Date.now() }, 'wake'); draw(); } }, 'Add a wake-up'), !get('bed') && h('button', { onclick: () => { put('alarm', { title: 'Phone down', time: 1380, days: [], loud: false, on: true, at: Date.now() }, 'bed'); draw(); } }, 'Add a bedtime'), h('button', { onclick: () => editAlarm() }, icon('plus'), 'Alarm')), h('section', {}, h('h3', {}, 'Make them loud on your phone'), bell)), { label: 'Alarms', wide: true });
  try { drawBell(bell, await api('bell')); } catch (e) { fill(bell, h('p.error', {}, e.message)); }
}
function drawBell(box, b) {
  const set = async (body) => { try { drawBell(box, await api('bell', body)); } catch (e) { toast(e.message); } }, token = h('input', { placeholder: b.token ? 'Token saved. Paste a new one to replace it' : 'tk_', 'aria-label': 'ntfy token', autocomplete: 'off' });
  fill(box, h('p.dim', {}, "A website can't ring a phone that is asleep. The free app ntfy can, so Pace asks it to. Do this once, on your phone:"),
    h('ol', {}, h('li', {}, 'Install ', h('b', {}, 'ntfy'), ' from the Play Store and allow its notifications.'), h('li', {}, 'In ntfy, press + and paste this as the topic: ', h('button.code', { onclick: () => navigator.clipboard?.writeText(b.topic).then(() => toast('Copied.'), () => toast('Press and hold to copy it.')) }, b.topic)),
      h('li', {}, 'In ntfy settings, turn on ', h('b', {}, 'Keep alerting for highest priority'), '. That is what makes it ring until you stop it.'), h('li', {}, 'In your phone settings, let ntfy use the battery without limits.'), h('li', {}, 'Come back and press Test.')),
    h('div.row', {}, b.on ? h('button.link.warn', { onclick: () => set({ on: false }) }, 'Turn off') : h('button.primary', { onclick: () => set({ on: true }) }, 'Turn on'), h('button', { onclick: async () => { try { await api('bell/test', {}); toast('Sent. Your phone should be shouting.'); } catch (e) { toast(e.message); } } }, 'Test')),
    h('p.dim', {}, 'Keep the topic to yourself. ntfy sees the names of loud alarms, nothing else. For an exam morning, set your normal phone alarm as well.'),
    h('details', {}, h('summary', {}, 'It says ntfy is busy'), h('p', {}, 'Make a free account at ntfy.sh, create an access token there and paste it here.'), h('form.line', { onsubmit: (e) => { e.preventDefault(); set({ token: token.value }); } }, token, h('button.link', {}, 'Save'))));
}
export function editAlarm(a = {}) {
  const old = a.id ? a : null, picked = new Set(a.days ?? []), fixed = ['wake', 'bed'].includes(a.id);
  const title = h('input.title', { value: a.title ?? '', placeholder: 'What for?', 'aria-label': 'Name', maxLength: 80 }), time = h('input.bigtime', { type: 'time', value: toHHMM(a.time ?? 480), 'aria-label': 'Time' }), loud = h('input', { type: 'checkbox', checked: a.loud ?? true }), date = h('input', { type: 'date', value: a.date ?? '', 'aria-label': 'Only on' });
  const wd = h('div.wdays', {}, [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', { type: 'button', 'aria-pressed': String(picked.has(d)), 'aria-label': DAY_NAMES[d], onclick: (e) => { picked.has(d) ? picked.delete(d) : picked.add(d); e.currentTarget.setAttribute('aria-pressed', String(picked.has(d))); } }, DAY_NAMES[d][0])));
  sheet(h('form.card.edit', { onsubmit: (e) => { e.preventDefault(); const t = toMin(time.value); if (t == null) return; const set = { title: title.value.trim() || 'Alarm', time: t, days: picked.size === 7 ? [] : [...picked].sort(), date: date.value || null, loud: loud.checked, on: true }, undo = undoable(() => (old ? patch(old.id, set) : put('alarm', { ...set, at: Date.now() }))); openAlarms(); toast(`${clock(t)}. Set.`, undo); } },
    h('header', {}, h('p.eyebrow', {}, old ? 'Alarm' : 'New alarm'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), time, title, h('div.field', {}, h('span', {}, 'On these days (none means every day)'), wd), !fixed && h('label.field', {}, h('span', {}, 'Or just once, on'), date),
    h('label.check', {}, loud, 'Loud. Rings again until answered'), h('div.row.end', {}, old && h('button.link.warn', { type: 'button', onclick: () => { const undo = undoable(() => remove(old.id)); openAlarms(); toast('Gone.', undo); } }, 'Delete'), h('button.primary', {}, 'Set'))), { label: 'Alarm' });
}
