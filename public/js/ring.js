// Alarms: setting them, hearing them while Pace is open, and answering them.
import { $, closeSheet, fill, h, icon, sheet, toast } from './ui.js';
import { all, api, get, patch, put, remove, setSettings, settings, undoable } from './store.js';
import { events, getUp, goals, goToBed, logOf, nightOf, nights, setLog, sleeping } from './plan.js';
import { addDays, addMonths, clock, dayLabel, DAY_NAMES, daysInMonth, diffDays, length, makeDate, MONTHS, nowMin, parts, toHHMM, today, toMin, weekStartOf } from './time.js';
import { alarmOn, changed, nextRing, onlyOn, ringing, timeOn } from './alarms.js';
import { openWindow, register } from './nav.js';
import { colorOf } from './colors.js';
import { spark } from './widgets.js';
import { hideTip } from './charts.js';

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
  const wake = n.alarm === 'wake', a = get(n.alarm), name = settings().name;
  const stop = (awake) => () => { hush(); up = null; $('.ringing')?.remove(); if (wake && awake) return morning(); answer(n.alarm); toast(wake ? 'Off for today. Press I woke up when you do.' : 'Off.'); };
  document.body.append(h('section.ringing', { role: 'alertdialog', 'aria-label': n.title }, h('div.sunrise'), h('p.eyebrow', {}, a?.title ?? n.title), h('div.clock', {}, toHHMM(nowMin())), h('h1', {}, wake ? `Morning${name ? `, ${name}` : ''}.` : n.title), h('p.dim', {}, (n.body || '').replace(/^Morning[^.]*\. /, '')),
    h('button.primary.bigbtn', { onclick: stop(true), autofocus: true }, wake ? "I'm up" : 'Stop'), wake && h('button.link', { onclick: stop(false) }, 'Not today')));
  if (n.loud) tone(true);
}
export function checkRing() {
  if (up && (logOf(today()).answered ?? []).includes(up)) { hush(); up = null; $('.ringing')?.remove(); } // answered on another device
  for (const n of ringing({ alarms: all('alarm'), logs: all('log'), settings: settings(), date: today(), min: nowMin() })) {
    if (heard.has(n.key)) continue;
    heard.add(n.key);
    if (n.loud) { if (up !== n.alarm) showRing(n); } else { tone(false); toast(`${n.title}. ${n.body}`); }
  }
}
/** From a tapped notification: only if it still needs an answer. */
export function handleRing(go) { const a = get(go.alarm); if (a?.loud && !(logOf(go.date).answered ?? []).includes(a.id) && go.date === today()) showRing({ alarm: a.id, title: a.title, loud: false }); }

/* ---------- going to sleep, waking up ---------- */
function morning() {
  const undo = undoable(() => { getUp('wake'); }), l = logOf(today());
  openWindow('today');
  toast(l.sleep != null && nightOf(today()) ? `Up at ${clock(l.up)}. ${hours(l.sleep)} of sleep. Water, then light. Phone after.` : `Up at ${clock(l.up)}. Water, then light. Phone after.`, undo);
}
const hours = (x) => length(Math.round(x * 60));
const timeOf = (ms) => nowMin(new Date(ms));
/** Pressed Going to sleep: the one moment to decide about the alarm. */
function goodNight() {
  const undo = undoable(() => { goToBed(); }), wake = get('wake'), next = wake && nextRing(wake, today(), nowMin()), name = settings().name;
  const plan = (mins) => { const t = nowMin() + mins, date = addDays(today(), Math.floor(t / 1440)), time = Math.round((t % 1440) / 5) * 5; return { date, time: Math.min(1435, time) }; };
  const set = (x) => {
    let days = wake.only; // the usual alarm gives way only if it would ring before the one just chosen
    if (next?.time != null && (!x || (next.date !== x.date && addDaysMin(next) < addDaysMin(x)))) days = onlyOn({ ...wake, only: days }, next.date, null, today());
    if (x) days = onlyOn({ ...wake, only: days }, x.date, x.time, today());
    patch(wake.id, x ? { only: days, on: true } : { only: days }); if (x) rearm(wake.id, x.date, x.time); closeSheet(); toast(x ? `Alarm at ${clock(x.time)}, just this once. Good night.` : 'No alarm. Sleep as long as it takes.');
  };
  const left = next?.time != null ? (addDaysMin(next) - nowMin()) : null;
  sheet(h('div.card.night', {}, h('header', {}, h('p.eyebrow', {}, clock(nowMin())), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), h('h2', {}, `Good night${name ? `, ${name}` : ''}.`),
    left != null ? h('p', { class: left < 360 ? 'short' : 'dim' }, `The alarm is at ${clock(next.time)}. That is ${length(left)} of sleep${left < 360 ? '. Thin. Your call.' : '.'}`) : h('p.dim', {}, wake ? 'No alarm set for the morning.' : 'You have no wake-up alarm.'),
    wake && h('div.slots', {}, left != null && h('button', { onclick: () => { closeSheet(); toast(`${clock(next.time)} it is. Phone across the room.`); } }, h('b', {}, `Keep ${clock(next.time)}`), h('small', {}, length(left))), [420, 480, 540].map((m) => { const x = plan(m); return h('button', { onclick: () => set(x) }, h('b', {}, clock(x.time)), h('small', {}, `${m / 60} hours`)); }), h('button', { onclick: () => set(null) }, h('b', {}, 'No alarm'), h('small', {}, 'just this once'))),
    h('p.dim', {}, 'Nothing else will buzz until you press I woke up.'), h('div.row', {}, h('button.link', { onclick: () => { undo(); closeSheet(); } }, 'Not sleeping yet'))), { label: 'Good night' });
}
const addDaysMin = (r) => diffDays(today(), r.date) * 1440 + r.time;
function fixNight() {
  const d = today(), n = nightOf(d), a = h('input', { type: 'time', value: n ? toHHMM(timeOf(n.bed)) : '', 'aria-label': 'Fell asleep', required: true }), b = h('input', { type: 'time', value: toHHMM(n ? timeOf(n.up) : logOf(d).up ?? nowMin()), 'aria-label': 'Woke up', required: true });
  sheet(h('form.card', { onsubmit: (e) => {
    e.preventDefault(); const x = toMin(a.value), y = toMin(b.value); if (x == null || y == null) return;
    const mins = ((y - x + 1440) % 1440) || 1440, midnight = new Date(); midnight.setHours(0, 0, 0, 0); const upAt = midnight.getTime() + y * 60000, undo = undoable(() => { nights().filter((q) => (q.up && q.date === d) || q.id === sleeping()?.id).forEach((q) => remove(q.id)); put('night', { bed: upAt - mins * 60000, up: upAt, date: d }); setLog(d, { sleep: Math.round(mins / 15) / 4, up: y }); });
    closeSheet(); toast(`${length(mins)}. Noted.`, undo);
  } }, h('header', {}, h('h2', {}, 'Last night'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), h('label.field', {}, h('span', {}, 'Fell asleep around'), a), h('label.field', {}, h('span', {}, 'Woke up'), b), h('div.row', {}, h('button.primary', {}, 'Save'))), { label: 'Last night' });
}
/** Two buttons and what they add up to. The same thing on Today and in Alarms. */
export function sleepPanel() {
  const now = sleeping(), d = today(), l = logOf(d), n = nightOf(d);
  if (now) return h('div.sleeper.asleep', {}, h('div', {}, h('b.saying', {}, 'Sleeping'), h('small', {}, `since ${clock(timeOf(now.bed))}`)), h('div.row', {}, h('button.primary', { onclick: morning }, icon('sun'), 'I woke up'), h('button.link', { onclick: () => toast('Still up, then.', undoable(() => remove(now.id))) }, 'Not asleep')));
  const known = l.sleep != null;
  return h('div.sleeper', {}, h('div', {}, known ? h('b.saying', {}, hours(l.sleep)) : h('b.saying', {}, l.up != null ? `Up at ${clock(l.up)}` : 'Last night?'), h('small', {}, n ? `${clock(timeOf(n.bed))} to ${clock(timeOf(n.up))}` : known ? 'last night' : l.up != null ? 'When did you fall asleep?' : 'Not noted yet'), h('button.link', { onclick: fixNight }, known ? 'Fix it' : 'Fill it in')),
    h('div.row', {}, h('button', { onclick: goodNight }, icon('moon'), 'Going to sleep'), !known && l.up == null && h('button', { onclick: morning }, icon('sun'), 'I woke up')));
}

/* ---------- the window ---------- */
const days7 = [1, 2, 3, 4, 5, 6, 0];
let root, tab = localStorage.getItem('pace-atab') || 'days', month = null, picked = null, bellBox = null;
export function nextAlarm() { const t = today(), m = nowMin(); return all('alarm').map((a) => ({ a, r: nextRing(a, t, m) })).filter((x) => x.r?.time != null && !settings().alarmsOff).sort((x, y) => addDaysMin(x.r) - addDaysMin(y.r)).map(({ a, r }) => ({ ...a, time: r.time, date: r.date }))[0] ?? null; }
export const openAlarms = () => { closeSheet(); openWindow('alarms'); };
const toggle = (on, label, change) => h('label.switch', {}, h('input', { type: 'checkbox', role: 'switch', checked: on, 'aria-label': label, onchange: (e) => change(e.target.checked) }), h('i'));
/** A new time later today rings even if this morning's was already answered. */
function rearm(id, date, time) { const l = logOf(date); if (date === today() && time > nowMin() && l.answered?.includes(id)) setLog(date, { answered: l.answered.filter((x) => x !== id) }); }
const only = (a, date, time) => undoable(() => { patch(a.id, { only: onlyOn(a, date, time, today()) }); rearm(a.id, date, time); });

export function wakeCard() {
  const w = get('wake'), off = settings().alarmsOff;
  if (!w) return h('section.glass.pad.wakecard', {}, h('h2', {}, 'No wake-up yet.'), h('div.row', {}, h('button.primary', { onclick: () => put('alarm', { title: 'Wake up', time: 420, days: [], loud: true, on: true, at: Date.now() }, 'wake') }, 'Add a wake-up')));
  const r = off ? null : nextRing(w, today(), nowMin()), day = r && dayLabel(r.date), shift = (m) => { const t = Math.min(1435, r.time + m); toast(`${clock(t)} ${day}, just once.`, only(w, r.date, t)); };
  return h('section.glass.pad.wakecard', { class: r?.time == null ? 'silent' : '' }, h('header', {}, h('p.eyebrow', {}, 'Wake-up'), toggle(w.on !== false, 'Wake-up alarm on', (on) => toast(on ? `On. ${clock(w.time)}.` : 'Off until you turn it back on.', undoable(() => patch('wake', { on }))))),
    h('button.bigclock', { onclick: () => editAlarm(w), 'aria-label': 'Change the wake-up time' }, r?.time != null ? clock(r.time) : w.on === false || off ? 'Off' : 'Skipped'),
    h('p', {}, r?.time != null ? `${day[0].toUpperCase()}${day.slice(1)}, in ${length(addDaysMin(r) - nowMin())}${r.moved ? `. Usually ${clock(w.time)}` : ''}` : r?.skipped ? `No alarm ${day}. Back to ${clock(w.time)} after that.` : 'It stays quiet until you switch it on.'),
    r && h('div.chips', {}, h('span.dim', {}, `Just ${day}:`), r.skipped || r.moved ? h('button', { onclick: () => toast('Back to normal.', only(w, r.date, undefined)) }, `Back to ${clock(w.time)}`) : null, !r.skipped && [[30, '+30 min'], [60, '+1 hour'], [120, '+2 hours']].map(([m, t]) => h('button', { onclick: () => shift(m) }, t)), !r.skipped && h('button', { onclick: () => toast(`No alarm ${day}.`, only(w, r.date, null)) }, 'Skip it')));
}
function weekly() {
  const list = all('alarm').filter((a) => !a.date).sort((a, b) => a.time - b.time);
  return [h('div.stacked', {}, list.map((a) => h('div.alarm', { class: a.on === false ? 'off' : '' }, h('button.about', { onclick: () => editAlarm(a) }, h('b', {}, clock(a.time)), h('span', {}, a.title, h('small', {}, a.loud ? 'Loud' : 'Quiet'))),
    h('div.wdays', {}, days7.map((d) => { const on = !a.days?.length || a.days.includes(d); return h('button', { 'aria-pressed': String(on), 'aria-label': `${a.title}, ${DAY_NAMES[d]}`, onclick: () => { const s = new Set(a.days?.length ? a.days : days7); s.has(d) ? s.delete(d) : s.add(d); if (!s.size) return toast('That would be never. Use the switch instead.'); patch(a.id, { days: s.size === 7 ? [] : [...s].sort() }); } }, DAY_NAMES[d][0]); })),
    toggle(a.on !== false, `${a.title} on`, (on) => patch(a.id, { on }))))), !list.length && h('p.dim', {}, 'Nothing rings every week yet.'),
  h('div.row', {}, h('button', { onclick: () => editAlarm() }, icon('plus'), 'Alarm'), !get('bed') && h('button', { onclick: () => put('alarm', { title: 'Phone down', time: 1380, days: [], loud: false, on: true, at: Date.now() }, 'bed') }, 'Add a bedtime'))];
}
/** Exams, all-day events and goals with a date. When does each one ring? */
function due(from, to) {
  const ev = events().filter((e) => !e.repeat && e.date >= from && e.date <= to && (e.tag === 'exam' || e.start == null || e.loud)).map((e) => {
    const lead = e.alert ?? (e.self ? 0 : e.tag === 'exam' ? 120 : 15), t = e.start == null ? null : e.start - Math.max(0, lead);
    return { id: e.id, date: e.date, title: e.title, color: colorOf(e), at: e.start, on: Boolean(e.loud), quiet: lead < 0 ? 'Silent' : undefined, say: e.start == null ? '8pm the evening before' : t < 0 ? `${clock(t)} the day before` : `${clock(t)}${lead ? `, ${length(lead)} before` : ''}`, set: (on) => patch(e.id, { loud: on, ...(on && e.alert === -1 ? { alert: null } : {}) }) };
  });
  const gl = goals().filter((g) => !g.done && g.by && g.by >= from && g.by <= to).map((g) => { const a = get(`goal-${g.id}`); return { id: g.id, date: g.by, title: g.title, color: colorOf(g), at: null, on: Boolean(a && a.on !== false), say: '9am that day', quiet: 'No alarm', set: (on) => (on ? put('alarm', { title: g.title, time: 540, days: [], date: g.by, loud: true, on: true, at: Date.now() }, `goal-${g.id}`) : remove(`goal-${g.id}`)) }; });
  return [...ev, ...gl].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at ?? 0) - (b.at ?? 0)));
}
const dueRow = (x) => h('div.alarm.dueitem', { style: { '--c': x.color } }, h('div.when', {}, h('b', {}, String(parts(x.date).d)), h('small', {}, MONTHS[parts(x.date).m - 1].slice(0, 3))), h('div.about', {}, h('span', {}, x.title), h('small', {}, x.on ? `Rings ${x.say}` : x.quiet ?? `Quiet nudge ${x.say}`)), toggle(x.on, `${x.title} rings loudly`, x.set));
function deadlines() {
  const list = due(today(), addDays(today(), 365)), left = list[0] && diffDays(today(), list[0].date);
  return list.length ? [h('p.dim', {}, `${left === 0 ? 'First one is today' : `${left} day${left === 1 ? '' : 's'} to the first one`}. Switch one on to make it ring loudly.`), h('div.stacked', {}, list.map(dueRow))] : h('p.dim', {}, 'No exams, deadlines or dated goals ahead. Add one in the calendar and it shows up here.');
}
function monthly() {
  month ??= `${today().slice(0, 8)}01`; const p = parts(month), first = weekStartOf(month, 1), n = daysInMonth(p.y, p.m), cells = Math.ceil((diffDays(first, month) + n) / 7) * 7, list = all('alarm'), end = makeDate(p.y, p.m, n), ds = due(month, end);
  if (!picked || picked < month || picked > end) picked = today() >= month && today() <= end ? today() : month;
  const that = list.filter((a) => a.on !== false && (alarmOn(a, picked) || changed(a, picked))).sort((a, b) => a.time - b.time);
  return [h('div.spanbar', {}, h('button.round', { 'aria-label': 'Month before', onclick: () => { month = addMonths(month, -1); draw(); } }, icon('left')), h('b', {}, `${MONTHS[p.m - 1]} ${p.y}`), h('button.round', { 'aria-label': 'Month after', onclick: () => { month = addMonths(month, 1); draw(); } }, icon('right'))),
    h('div.mgrid', {}, days7.map((d) => h('span', {}, DAY_NAMES[d][0])), Array.from({ length: cells }, (_, i) => { const d = addDays(first, i), out = d < month || d > end, x = ds.filter((q) => q.date === d), w = get('wake'), odd = w && w.on !== false && changed(w, d); return h('button', { class: `${out ? 'out' : ''} ${d === picked ? 'picked' : ''} ${d === today() ? 'now' : ''} ${d < today() ? 'gone' : ''}`, disabled: out, 'aria-label': dayLabel(d), onclick: () => { picked = d; draw(); } }, out ? '' : String(parts(d).d), h('i.marks', {}, x.slice(0, 2).map((q) => h('i', { style: { background: q.color } })), odd && h('i.odd'), list.some((a) => a.date === d && a.id.slice(0, 5) !== 'goal-') && h('i.odd'))); })),
    h('h3', {}, dayLabel(picked).replace(/^./, (c) => c.toUpperCase())),
    h('div.stacked', {}, that.map((a) => { const t = timeOn(a, picked), usual = alarmOn(a, picked) ? a.time : null, past = picked < today(); return h('div.alarm', { class: t == null ? 'off' : '' }, h('input.daytime', { type: 'time', value: toHHMM(t ?? a.time), disabled: past || t == null, 'aria-label': `${a.title}, only this day`, onchange: (e) => { const v = toMin(e.target.value); if (v != null) toast(`${clock(v)}, only that day.`, only(a, picked, v)); } }), h('div.about', {}, h('span', {}, a.title), h('small', {}, t == null ? 'Skipped' : t !== usual ? `Usually ${clock(a.time)}` : 'As usual')), !past && toggle(t != null, `${a.title} on this day`, (on) => toast(on ? 'Back on.' : 'Skipped, only that day.', only(a, picked, on ? undefined : null)))); }), ds.filter((x) => x.date === picked).map(dueRow)),
    !that.length && !ds.some((x) => x.date === picked) && h('p.dim', {}, 'Nothing rings that day.'), picked >= today() && h('div.row', {}, h('button', { onclick: () => editAlarm({ date: picked }) }, icon('plus'), 'Alarm for this day'))];
}
function mount(el, bar) {
  bar.append(h('h1', { id: 'title' }, h('strong', {}, 'Alarms')), h('button.pillbtn', { onclick: () => editAlarm() }, icon('plus'), h('span', {}, 'New')));
  bellBox = h('div.bell'); picked = null; month = null;
  el.append(root = h('div.alarmsroom')); draw();
  api('bell').then((b) => { if (bellBox) { drawBell(bellBox, b); draw(); } }, (e) => bellBox && fill(bellBox, h('p.error', {}, e.message)));
}
function draw() {
  if (!root || (root.contains(document.activeElement) && document.activeElement.matches('input[type=time], .bell input'))) return;
  const open = $('.belldetails', root)?.open, on = bellBox.dataset.on === '1';
  fill(root, h('div.pairup', {}, wakeCard(), h('section.glass.pad.sleepbox', {}, h('header', {}, h('p.eyebrow', {}, 'Sleep')), sleepPanel(), spark((d) => logOf(d).sleep, 8, (v) => length(v * 60), '#a99bea'))),
    h('section.glass.pad.ringlist', {}, h('div.seg', { role: 'group', 'aria-label': 'Show' }, [['days', 'Days'], ['deadlines', 'Deadlines'], ['months', 'Months']].map(([k, t]) => h('button', { 'data-atab': k, 'aria-pressed': String(tab === k), onclick: () => { tab = k; localStorage.setItem('pace-atab', k); draw(); } }, t))), { days: weekly, deadlines, months: monthly }[tab]()),
    h('section.glass.pad.quietly', {}, h('div.alarm.plain', {}, h('div.about', {}, h('span', {}, 'All alarms'), h('small', {}, settings().alarmsOff ? 'Everything is off, wake-up included' : settings().notify?.alarms ? 'One switch for a holiday or a bad week' : 'Loud ones ring only while Pace is open. Quiet ones reach your devices')), toggle(!settings().alarmsOff, 'All alarms', (v) => toast(v ? 'Alarms are back.' : 'Every alarm is off until you turn this back on.', undoable(() => setSettings({ alarmsOff: !v }))))),
      h('details.belldetails', { open: open ?? false }, h('summary', {}, on ? 'Ringing on your phone: set up' : 'Make them loud on your phone'), bellBox)));
}
register('alarms', { mount, draw, leave: () => { root = null; bellBox = null; hideTip(); } });
function drawBell(box, b) {
  box.dataset.on = b.on ? '1' : '0';
  const set = async (body) => { try { drawBell(box, await api('bell', body)); } catch (e) { toast(e.message); } }, token = h('input', { placeholder: b.token ? 'Token saved. Paste a new one to replace it' : 'tk_', 'aria-label': 'ntfy token', autocomplete: 'off' });
  fill(box, h('p.dim', {}, "A website can't ring a phone that is asleep. The free app ntfy can, so Pace asks it to. Do this once, on your phone:"),
    h('ol', {}, h('li', {}, 'Install ', h('b', {}, 'ntfy'), ' from the Play Store and allow its notifications.'), h('li', {}, 'In ntfy, press + and paste this as the topic: ', h('button.code', { onclick: () => navigator.clipboard?.writeText(b.topic).then(() => toast('Copied.'), () => toast('Press and hold to copy it.')) }, b.topic)),
      h('li', {}, 'In ntfy settings, turn on ', h('b', {}, 'Keep alerting for highest priority'), '. That is what makes it ring until you stop it.'), h('li', {}, 'In your phone settings, let ntfy use the battery without limits.'), h('li', {}, 'Come back and press Test.')),
    h('p.dim', {}, "When the wake-up rings, the notification has two buttons. I'm up stops it for good and notes the time. Not today stops it without that. Swiping it away only quiets it for a few minutes."),
    h('div.row', {}, b.on ? h('button.link.warn', { onclick: () => set({ on: false }) }, 'Turn off') : h('button.primary', { onclick: () => { setSettings({ notify: { ...settings().notify, alarms: true } }); set({ on: true }); } }, 'Turn on'), h('button', { onclick: async () => { try { await api('bell/test', {}); toast('Sent. Your phone should be shouting.'); } catch (e) { toast(e.message); } } }, 'Test')),
    h('p.dim', {}, 'Keep the topic to yourself. ntfy sees the names of loud alarms, nothing else. For an exam morning, set your normal phone alarm as well.'),
    h('details', {}, h('summary', {}, 'It says ntfy is busy'), h('p', {}, 'Make a free account at ntfy.sh, create an access token there and paste it here.'), h('form.line', { onsubmit: (e) => { e.preventDefault(); set({ token: token.value }); } }, token, h('button.link', {}, 'Save'))));
}
export function editAlarm(a = {}) {
  const old = a.id ? a : null, picked = new Set(a.days ?? []), fixed = ['wake', 'bed'].includes(a.id);
  const title = h('input.title', { value: a.title ?? '', placeholder: 'What for?', 'aria-label': 'Name', maxLength: 80 }), time = h('input.bigtime', { type: 'time', value: toHHMM(a.time ?? 480), 'aria-label': 'Time' }), loud = h('input', { type: 'checkbox', checked: a.loud ?? true }), date = h('input', { type: 'date', value: a.date ?? '', 'aria-label': 'Only on' });
  const wd = h('div.wdays', {}, [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', { type: 'button', 'aria-pressed': String(picked.has(d)), 'aria-label': DAY_NAMES[d], onclick: (e) => { picked.has(d) ? picked.delete(d) : picked.add(d); e.currentTarget.setAttribute('aria-pressed', String(picked.has(d))); } }, DAY_NAMES[d][0])));
  sheet(h('form.card.edit', { onsubmit: (e) => { e.preventDefault(); const t = toMin(time.value); if (t == null) return; const set = { title: title.value.trim() || 'Alarm', time: t, days: picked.size === 7 ? [] : [...picked].sort(), date: date.value || null, loud: loud.checked, on: true }, undo = undoable(() => (old ? patch(old.id, set) : put('alarm', { ...set, at: Date.now() }))); closeSheet(); toast(`${clock(t)}. Set.`, undo); } },
    h('header', {}, h('p.eyebrow', {}, old ? 'Alarm' : 'New alarm'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), time, title, h('div.field', {}, h('span', {}, 'On these days (none means every day)'), wd), !fixed && h('label.field', {}, h('span', {}, 'Or just once, on'), date),
    h('label.check', {}, loud, 'Loud. Rings again until answered'), h('div.row.end', {}, old && h('button.link.warn', { type: 'button', onclick: () => { const undo = undoable(() => remove(old.id)); closeSheet(); toast('Gone.', undo); } }, 'Delete'), h('button.primary', {}, 'Set'))), { label: 'Alarm' });
}
