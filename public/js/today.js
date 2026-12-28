// The front room. One look tells you where you are; everything on it can be touched.
import { $, embers, fill, h, icon, narrow, toast } from './ui.js';
import { all, get, patch, put, settings, undoable } from './store.js';
import { climbed, count, dayCount, events, firstStep, goals, habits, isDone, isNow, isOn, isPast, learnedNext, logOf, nextStep, progress, recall, running, sessionFor, sleeping, slipped, streak, three, until, voice } from './plan.js';
import { addDays, clock, dayLabel, DAY_NAMES, dow, expand, feltDay, length, MONTHS, nowMin, parts, span, today } from './time.js';
import { face, guessTag, TAGS } from './tags.js';
import { CARDS, card, again } from './widgets.js';
import { tick, editHabit } from './habits.js';
import { ring, startStep, tickStep } from './goals.js';
import { showFocus, startFocus } from './focus.js';
import { openEvent } from './event.js';
import { openWindow, register } from './nav.js';
import { nextAlarm, openAlarms, sleepPanel } from './ring.js';
import { begin, openLate } from './home.js';

const color = (x) => (TAGS[x.tag] ?? TAGS.other).color;
const JOYS = ['Play one song. Only the song, phone face down.', 'Step outside and look at something far away.', 'Send someone the thing that made you laugh.', 'Make something with your hands, badly, for ten minutes.', 'Eat one thing slowly.', 'Ten push-ups, for no reason.', 'Sit with someone without a screen.', 'Watch the sky until it changes.'];
let el = {}, joyAt = Math.floor(Math.random() * 50);
const greet = () => { const m = nowMin(); return m < 240 ? 'Still up' : m < 720 ? 'Good morning' : m < 1020 ? 'Good afternoon' : m < 1290 ? 'Good evening' : 'Good night'; };

function mount(root) {
  const part = (k) => { root.dataset.part = k; localStorage.setItem('pace-part', k); tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.part === k))); };
  const tabs = h('div.ptabs', { role: 'group', 'aria-label': 'Show' }, [['now', 'Now'], ['habits', 'Habits'], ['body', 'Body'], ['good', 'Good']].map(([k, t]) => h('button', { 'data-part': k, onclick: () => part(k) }, t)));
  const track = settings().track ?? Object.keys(CARDS);
  el = { sleep: h('section.tcard.sleepstrip.p-now', { hidden: true }), head: h('header.hello'), pills: h('div.pills'), now: h('section.tcard.nowbox.p-now'), three: h('div.stacked'), joy: h('section.tcard.joy.p-good'), habits: h('div.tiles'), habhead: h('small'), goals: h('section.goalstrip.p-good'), recall: h('section.tcard.recall.p-good', { hidden: true }) };
  const add = h('input', { placeholder: 'One thing that would make today count', 'aria-label': 'Add to today', maxLength: 200, enterkeyhint: 'done' });
  root.append(h('div.today', {}, h('div.hero-room', {}, el.head, el.pills), h('div.sheetpad', {}, tabs, el.sleep,
    el.now, h('section.tcard.p-now', {}, h('header', {}, h('h3', {}, 'Three for today'), h('small', {}, 'only three')), el.three, h('form', { onsubmit: (e) => { e.preventDefault(); const t = add.value.trim(); if (!t) return; if (three().filter((x) => !x.done).length >= 3) return toast('Three is plenty. Finish one or drop one first.'); put('dump', { text: t, tag: guessTag(t), today: feltDay(), at: Date.now() }); add.value = ''; } }, add)), el.joy,
    h('section.wide.p-habits', {}, h('header.sect', {}, h('h2', {}, "Today's habits"), el.habhead, h('button.link', { onclick: () => editHabit() }, 'Add one')), el.habits), el.recall,
    h('section.wide.p-body', {}, h('header.sect', {}, h('h2', {}, 'How is the body doing?'), h('small', {}, 'one tap each, guesses are fine')), h('div.logs', {}, track.filter((k) => CARDS[k]).map(card))), el.goals)));
  part(localStorage.getItem('pace-part') || 'now');
}
function draw() {
  if (!el.head) return;
  const t = feltDay(), p = parts(t), name = settings().name, c = dayCount(), up = climbed(), run = running(), alarm = nextAlarm();
  fill(el.head, h('p.eyebrow', {}, `${DAY_NAMES[dow(t)]} ${p.d} ${MONTHS[p.m - 1]}`, h('span', {}, clock(nowMin()))), h('h1', {}, `${greet()}${name ? ',' : '.'}`, name && h('br'), name && `${name}.`), h('p.voice', {}, voice()));
  fill(el.pills, h('div.pill1.climbed', { title: `Next: ${up.next[1]}, ${up.next[0].toLocaleString('en-IN')} m` }, '⛰️', h('b', {}, `${up.m.toLocaleString('en-IN')} m`), h('span', {}, up.past ? `past ${up.past[1]}` : `to ${up.next[1]}: ${(up.next[0] - up.m).toLocaleString('en-IN')} m`)), h('div.pill1', {}, h('i.pie', { style: { '--p': c.all ? c.done / c.all : 0 } }), h('b', {}, `${c.done} of ${c.all}`), h('span', {}, c.all && c.done === c.all ? 'summit' : 'done today')), h('button.pill1', { onclick: openAlarms }, '⏰', alarm ? [h('b', {}, clock(alarm.time)), h('span', {}, alarm.title)] : h('span', {}, 'Alarms')));

  /* the two sleep buttons come up when they are likely to be needed */
  const m = nowMin(), l0 = logOf(today()), bed = get('bed')?.time ?? 1380; el.sleep.hidden = !(sleeping() || (m >= 180 && m < 780 && l0.sleep == null) || m >= bed - 90 || m < 180);
  if (!el.sleep.hidden) fill(el.sleep, sleepPanel());

  /* now, and the rest of the day */
  const list = expand(events(), t, addDays(t, 1)).filter((o) => o.start != null && (o.date === t || o.start < 240) && !isPast(o) && !(sessionFor(o)?.outcome === 'done')), first = list[0], late = slipped();
  fill(el.now, h('header', {}, h('h3', {}, run ? 'Walking' : first && isNow(first) ? 'Now' : 'Next'), late.length > 0 && h('button.link', { onclick: () => openLate(late) }, late.length === 1 ? 'One slipped by' : `${late.length} slipped by`)),
    run ? [h('h2', {}, run.title), h('div.row', {}, h('button.primary', { onclick: showFocus }, 'Back to it'), h('span.dim', {}, `${length((Date.now() - run.started) / 60000)} in`))]
      : first ? [h('h2', {}, first.ev.title), h('div.row', {}, first.ev.self && until(first) < 30 ? h('button.primary', { onclick: () => begin(first) }, icon('play'), 'Start') : h('button', { onclick: () => openEvent(first) }, 'Look'), h('span.dim', {}, isNow(first) ? `${length(until(first) + first.dur)} left` : `in ${length(until(first))}`))]
        : [h('h2', {}, 'Nothing planned.'), h('p.dim', {}, "That's allowed. Or press Start on something below.")],
    list.length > 1 && h('ul.rest', {}, list.slice(1, 5).map((o) => h('li', {}, h('button', { onclick: () => openEvent(o), style: { '--c': color(o.ev) } }, h('i.dot'), h('span', {}, o.ev.title), h('small', {}, span(o.start, o.dur)))))), h('button.link.more2', { onclick: () => openWindow('calendar') }, 'Open the calendar'));

  const l = three();
  fill(el.three, l.map((x) => h('div.item', { class: x.done ? 'done' : '', style: { '--c': color(x) } }, h('button.tick', { 'aria-pressed': String(Boolean(x.done)), 'aria-label': x.text, onclick: (e) => { if (!x.done) embers(e.currentTarget, color(x)); toast(x.done ? 'Back on.' : l.filter((y) => !y.done).length === 1 && l.length === 3 ? 'All three. Today counted.' : 'One down.', undoable(() => patch(x.id, { done: !x.done }))); } }, icon('check')), h('div', {}, h('b', {}, x.text)), !x.done && h('button.link', { onclick: () => startFocus({ title: x.text, tag: x.tag, step: firstStep(x), guess: x.minutes ?? 25, dumpId: x.id, date: t }) }, 'Start'), !x.done && h('button.round.small', { 'aria-label': `Not today: ${x.text}`, onclick: () => toast('Back in Dump.', undoable(() => patch(x.id, { today: null }))) }, icon('close')))));

  /* something good */
  const pool = settings().joys?.length ? settings().joys : JOYS, jar = all('joy').sort((a, b) => b.at - a.at), idea = pool[joyAt % pool.length], done = jar.filter((x) => x.date === t), back = jar.filter((x) => x.date < t);
  if (!el.joy.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') {
    const own = h('input', { placeholder: 'Or something good that happened', 'aria-label': 'A good thing', maxLength: 300, enterkeyhint: 'done' }), keep = (text, from) => { embers(from, '#e38db6'); own.value = ''; own.blur(); toast('In the jar.', undoable(() => put('joy', { text, date: t, at: Date.now() }))); joyAt++; };
    fill(el.joy, h('header', {}, h('h3', {}, 'Something good'), h('small', {}, jar.length ? `${jar.length} in the jar` : 'an empty jar')), h('p.idea', {}, done[0] && !pool.includes(done[0].text) ? `Today: ${done[0].text}` : idea), h('div.row', {}, h('button.primary', { onclick: (e) => keep(idea, e.currentTarget) }, 'Did it'), h('button', { onclick: () => { joyAt++; draw(); } }, 'Another')), h('form', { onsubmit: (e) => { e.preventDefault(); if (own.value.trim()) keep(own.value.trim(), own); } }, own), back.length > 0 && h('p.remember', {}, `${dayLabel(back[dow(t) % back.length].date)}: ${back[dow(t) % back.length].text}`));
  }

  /* habits */
  const due = habits().filter((x) => isOn(x, t)), n = due.filter((x) => isDone(x, t)).length;
  el.habhead.textContent = due.length ? `${n} of ${due.length}. Every tick takes you higher.` : '';
  fill(el.habits, due.length ? due.map((x) => { const s = streak(x).n, full = isDone(x, t), goal = x.target || 1; return h('button.tile', { class: full ? 'full' : '', style: { '--c': color(x), '--p': Math.min(1, count(x, t) / goal) }, 'aria-pressed': String(full), 'aria-label': `${x.name}, ${count(x, t)} of ${goal}`, onclick: (e) => tick(x, t, $('.mark', e.currentTarget)) }, h('span.face', {}, face(x)), h('span.mark', {}, full ? icon('check') : goal > 1 ? String(count(x, t)) : ''), h('b', {}, x.name), h('span.foot', {}, s ? `🔥 ${s}` : 'fresh start', h('span.minis', {}, Array.from({ length: 7 }, (_, i) => h('i', { class: isDone(x, addDays(t, i - 6)) ? 'on' : '' })))) ); }) : h('p.dim', {}, 'Nothing due today. Add one small thing, or enjoy the quiet.'));

  /* what you learned */
  const r = recall(); el.recall.hidden = !r;
  if (r && el.recall.dataset.id !== r.id + r.next) { el.recall.dataset.id = r.id + r.next; let open = false; const paint = () => fill(el.recall, h('header', {}, h('h3', {}, 'Still know this?'), h('small', {}, `from ${dayLabel(r.date)}`)), h('h2', {}, r.title || 'Something you learned'), open ? [h('p.idea', {}, r.text), h('div.row', {}, h('button.primary', { onclick: (e) => { embers(e.currentTarget); toast('Good. I will wait longer next time.', undoable(() => patch(r.id, { level: r.level + 1, next: r.level >= 4 ? null : learnedNext(r.level + 1) }))); } }, 'Had it'), h('button', { onclick: () => toast('Normal. That is how it sticks. Again tomorrow.', undoable(() => patch(r.id, { level: 0, next: learnedNext(0) }))) }, 'Lost it'))] : [h('p.dim', {}, 'Say it out loud first. Then look.'), h('div.row', {}, h('button', { onclick: () => { open = true; paint(); } }, 'Show me'))]); paint(); }

  /* goals */
  const g = goals().filter((x) => !x.done).slice(0, narrow() ? 3 : 4);
  fill(el.goals, h('header.sect', {}, h('h2', {}, 'Where this is going'), h('button.link', { onclick: () => openWindow('goals') }, g.length ? 'All goals' : 'Set a goal')), g.length ? h('div.gstrip', {}, g.map((x) => { const s = nextStep(x), i = x.steps?.indexOf(x.steps.find((q) => !q.done)) ?? -1; return h('article.mini', { style: { '--c': color(x) } }, ring(progress(x), 54, face(x)), h('div', {}, h('b', {}, x.title), h('small', {}, s ? `Next: ${s.t}` : `${Math.round(progress(x) * 100)}% there`)), s && h('button.tick', { 'aria-label': `Done: ${s.t}`, onclick: (e) => tickStep(x, i, e.currentTarget) }, icon('check')), h('button.round.small', { 'aria-label': `Start ${x.title}`, onclick: () => startStep(x) }, icon('play'))); })) : h('p.dim', {}, 'No goals yet. Pick one thing you want, not one you should want.'));
  Object.keys(CARDS).forEach(again);
}
register('today', { mount, draw, leave: () => { el = {}; } });
