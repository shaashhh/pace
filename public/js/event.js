import { $, closeSheet, h, icon, sheet, toast } from './ui.js';
import { patch, put, remove, undoable } from './store.js';
import { firstStep, honest, isNow, isPast, runUp, sessionFor, slots } from './plan.js';
import { addDays, clock, dayLabel, DAY_NAMES, diffDays, dow, isDate, length, nowMin, span, today, toHHMM, toMin } from './time.js';
import { guessTag, SELF_START, TAGS } from './tags.js';
import { colorField, colorOf, kindName, openColors } from './colors.js';
import { go, place, reveal } from './calendar.js';
import { startFocus } from './focus.js';
import { propose } from './talk.js';
import { findDate, readText } from './parse.js';
import { checkActions } from './actions.js';

export function repeatText(r) {
  if (!r) return '';
  const n = r.interval > 1 ? r.interval : 0;
  const names = (r.days ?? []).slice().sort((a, b) => (a || 7) - (b || 7)).map((d) => DAY_NAMES[d].slice(0, 3)).join(', ');
  const base = { daily: n ? `Every ${n} days` : 'Every day', weekly: `${n ? `Every ${n} weeks` : 'Every week'}${names ? ` on ${names}` : ''}`, monthly: n ? `Every ${n} months` : 'Every month', yearly: 'Every year' }[r.freq];
  return base + (r.until ? ` until ${dayLabel(r.until)}` : '');
}

/* ---------- looking at one block ---------- */
export function openEvent(o, at) {
  const e = o.ev, ses = sessionFor(o), tag = TAGS[e.tag] ?? TAGS.other, over = isPast(o), real = honest(e.tag, o.dur);
  const canStart = o.start != null && !ses && (e.self || isNow(o)) && diffDays(today(), o.date) <= 0;
  sheet(h('div.card', { style: { '--c': colorOf(e) } },
    h('header', {}, h('button.eyebrow.kindbtn', { title: 'Change kind or colour', onclick: (ev) => { const r = ev.currentTarget.getBoundingClientRect(); closeSheet(); openColors(e, o.id, { x: r.left, y: r.top }); } }, h('i.dot'), kindName(e), icon('down')), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
    h('h2', {}, e.title),
    h('p.when', {}, dayLabel(o.date).replace(/^./, (c) => c.toUpperCase()), o.start == null ? '' : `, ${span(o.start, o.dur)}`, o.start == null ? '' : h('span.dim', {}, ` ${length(o.dur)}`)),
    e.repeat && h('p.dim', {}, repeatText(e.repeat)),
    ses?.ended && h('p.dim', {}, ses.outcome === 'done' ? `Done. It took ${length(ses.actual)}${ses.guess ? `, you guessed ${length(ses.guess)}` : ''}.` : `You started. ${length(ses.actual)} counts.`),
    e.self && !over && h('p.step', {}, h('small', {}, 'First step'), firstStep(e)),
    e.notes && h('p.notes', {}, e.notes),
    e.self && !over && !ses && real && h('button.hint', { onclick: () => { const undo = undoable(() => place(o, { dur: real.dur })); closeSheet(); toast(`Made it ${length(real.dur)}.`, undo); } },
      `Your ${tag.name.toLowerCase()} blocks really take ${real.factor.toFixed(1)}× what you guess. Make this ${length(real.dur)}?`),
    h('div.row', {},
      canStart && h('button.primary', { onclick: () => startFocus({ title: e.title, tag: e.tag, step: firstStep(e), guess: o.dur, eventId: o.id, date: o.date }) }, icon('play'), 'Start'),
      e.self && !ses && o.start != null && !canStart && !over && h('button.primary', { onclick: () => pullNow(o) }, icon('play'), 'Start early'),
      e.self && !ses && o.start != null && h('button', { onclick: () => shrink(o) }, 'Shrink it'),
      o.start != null && !ses && h('button', { onclick: () => moveIt(o) }, 'Move it'),
      e.tag === 'exam' && diffDays(today(), o.date) > 0 && h('button.primary', { onclick: () => planExam(o) }, 'Plan the run-up')),
    h('footer', {}, h('button.link', { onclick: () => editEvent(o) }, 'Edit'), h('button.link', { onclick: () => { const { id, repeat, except, ...rest } = e; closeSheet(); toast('Copied, right after it. Drag it where it goes.', undoable(() => put('event', { ...rest, repeat: null, date: o.date, start: o.start == null ? null : Math.min(1435, o.start + o.dur) }))); } }, 'Duplicate'), h('button.link.warn', { onclick: () => del(o) }, 'Delete'))),
  { label: e.title, at });
}

const pullNow = (o) => { const id = place(o, { date: today(), start: nowMin() }); startFocus({ title: o.ev.title, tag: o.ev.tag, step: firstStep(o.ev), guess: o.dur, eventId: id, date: today() }); };

/** Shrink: the smallest honest version, starting right now. */
export function shrink(o) {
  const id = place(o, { date: today(), start: nowMin(), dur: 10 });
  startFocus({ title: o.ev.title, tag: o.ev.tag, step: firstStep(o.ev), guess: 10, eventId: id, date: today() });
}

/** Move: only to a real time. There is no "later". */
export function moveIt(o) {
  const options = slots(o.dur || 30, 4);
  const pick = (date, start) => { const undo = undoable(() => place(o, { date, start, let: false })); closeSheet(); toast(`${o.ev.title}: ${dayLabel(date)} at ${clock(start)}.`, undo); };
  const when = h('input', { type: 'datetime-local', 'aria-label': 'Another time' });
  sheet(h('div.card', {},
    h('header', {}, h('p.eyebrow', {}, 'Move it'), h('button.round', { 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
    h('h2', {}, 'To when, exactly?'),
    h('p.dim', {}, `${o.ev.title}, ${length(o.dur)}. "Later" isn't a time.`),
    h('div.slots', {}, options.map((s) => h('button', { onclick: () => pick(s.date, s.start) }, h('b', {}, clock(s.start)), h('small', {}, dayLabel(s.date)))),
      !options.length && h('p.dim', {}, 'Nothing free this week. Pick a time below and something will overlap.')),
    h('div.row', {}, when, h('button', { onclick: () => { const [d, t] = when.value.split('T'); if (isDate(d) && toMin(t) != null) pick(d, toMin(t)); } }, 'Use this'))),
  { label: 'Move it' });
}

function planExam(o) {
  const actions = runUp(o);
  closeSheet();
  if (!actions.length) return toast('No free time left before this exam. Clear something first.');
  propose(`${o.ev.title}: ${actions.length} short sessions, closer together near the day. Keep the ones you'd really do.`, actions);
  go(actions[0].event.date);
}

export function del(o) {
  const wipe = (fn, text) => { const undo = undoable(fn); closeSheet(); toast(text, undo); };
  if (!o.ev.repeat) return wipe(() => remove(o.id), 'Deleted.');
  sheet(h('div.card', {}, h('h2', {}, 'Delete which ones?'), h('div.row', {},
    h('button', { onclick: () => wipe(() => patch(o.id, { except: [...(o.ev.except ?? []), o.date] }), 'Deleted that one.') }, 'Just this one'),
    h('button', { onclick: () => wipe(() => (o.date <= o.ev.date ? remove(o.id) : patch(o.id, { repeat: { ...o.ev.repeat, until: addDays(o.date, -1) } })), 'Deleted from here on.') }, 'This and later'),
    h('button', { onclick: () => wipe(() => remove(o.id), 'Deleted all of them.') }, 'All of them'))), { label: 'Delete' });
}

/* ---------- the quick way: a name and Enter ---------- */
/** to: { date, start, dur, days }. The title may carry its own time: "gym 7-8pm every monday". */
export function quickAdd(to, at, { box, onclose } = {}) {
  let slot = { dur: 60, days: 1, ...to }, tag = 'study', touched = false, read = null;
  const title = h('input.title', { placeholder: 'What is it?', 'aria-label': 'Title', maxLength: 200, autocomplete: 'off' }), said = h('p.said');
  const tags = h('div.dots8', { role: 'radiogroup', 'aria-label': 'Kind' }, Object.entries(TAGS).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'data-tag': k, title: t.name, 'aria-label': t.name, style: { '--c': t.color }, onclick: () => { touched = true; tag = k; hue.setTag(k); paint(); title.focus(); } }, h('i')))), kind = h('span.dim');
  let shade = TAGS[tag].color; const hue = colorField({ tag, title: () => now().title, onpaint: (c) => { shade = c; if (form) dress(); } });
  const words = (x) => `${dayLabel(x.date).replace(/^./, (c) => c.toUpperCase())}${x.start == null ? `${x.days > 1 ? ` to ${dayLabel(addDays(x.date, x.days - 1))}` : ', all day'}` : `, ${span(x.start, x.dur)}`}${x.repeat ? `. ${repeatText(x.repeat)}` : ''}`;
  const now = () => ({ ...slot, title: title.value.trim(), ...(read ?? {}) });
  const paint = () => { tags.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tag === tag))); kind.textContent = TAGS[tag].name; const x = now(); said.textContent = words(x); if (box) { box.firstChild.textContent = x.title || 'New'; if (x.start != null) { box.style.setProperty('--t', x.start); box.style.setProperty('--s', x.dur); box.lastChild.textContent = span(x.start, x.dur); } } dress(); };
  const dress = () => { form.style.setProperty('--c', shade); box?.style.setProperty('--c', shade); };
  title.addEventListener('input', () => {
    const v = title.value.trim(), a = v ? checkActions(readText(v, slot.date).slice(0, 1), { events: new Map(), dump: new Map() }).actions[0]?.event : null, day = v && findDate(` ${v} `, today());
    read = a && (a.start != null || a.repeat || day) ? { title: a.title, ...(a.start != null ? { start: a.start, dur: a.dur, days: 1 } : {}), ...(a.repeat ? { repeat: a.repeat, date: a.date } : {}), ...(day && !a.repeat ? { date: day[1] } : {}) } : null;
    if (!touched) { const g = guessTag(v); tag = g === 'other' ? 'study' : g; hue.setTag(tag); } else hue.renamed();
    paint();
  });
  let form = null; form = h('form.card.quick', { onsubmit: (e) => {
    e.preventDefault(); const x = now(); if (!x.title) return title.focus();
    const undo = undoable(() => put('event', { title: x.title, date: x.date, start: x.start ?? null, dur: x.start == null ? 0 : x.dur, days: x.start == null ? x.days : 1, tag, self: SELF_START.has(tag), step: '', notes: '', repeat: x.repeat ?? null, ...hue.save() }));
    closeSheet(); toast(`${x.title}. ${words(x)}.`, undo); requestAnimationFrame(() => reveal(x.date, x.start));
  } }, title, said, h('div.line', {}, tags, kind), hue.el, h('div.row.end', {}, h('button.link', { type: 'button', onclick: () => { const x = now(); closeSheet(); editEvent({ ...x, fill: { title: x.title, tag, self: SELF_START.has(tag), days: x.days, repeat: x.repeat ?? null } }); } }, 'More options'), h('button.primary', {}, 'Save')));
  hue.paint(); paint(); sheet(form, { label: 'New block', at, onclose }); title.focus();
}

/* ---------- making or editing a block ---------- */
export function editEvent(o) {
  const old = o.ev, e = { title: '', tag: 'study', self: true, step: '', notes: '', repeat: null, days: 1, dur: o.dur ?? 60, ...o.fill, ...old, date: o.date, start: o.start === undefined ? 540 : o.start };
  let tag = e.tag, touchedTag = Boolean(old || o.fill?.title), touchedSelf = Boolean(old);
  const f = {
    title: h('input.title', { value: e.title, placeholder: 'What is it?', 'aria-label': 'Title', maxLength: 200, autocomplete: 'off', autofocus: true }),
    date: h('input', { type: 'date', value: e.date, required: true, 'aria-label': 'Date' }),
    start: h('input', { type: 'time', value: toHHMM(e.start ?? 540), 'aria-label': 'Starts' }),
    end: h('input', { type: 'time', value: toHHMM((e.start ?? 540) + (e.dur || 60)), 'aria-label': 'Ends' }),
    all: h('input', { type: 'checkbox', checked: e.start == null }),
    self: h('input', { type: 'checkbox', checked: e.self }),
    loud: h('input', { type: 'checkbox', checked: Boolean(e.loud) }),
    step: h('input', { value: e.step ?? '', placeholder: 'Something under two minutes', maxLength: 200 }),
    notes: h('textarea', { rows: 2, maxLength: 2000 }),
    repeat: h('select', { 'aria-label': 'Repeat' }, [['', "Doesn't repeat"], ['daily', 'Every day'], ['weekly', 'Every week'], ['2', 'Every 2 weeks'], ['monthly', 'Every month'], ['yearly', 'Every year']].map(([v, t]) => h('option', { value: v }, t))),
    alert: h('select', { 'aria-label': 'Nudge' }, [['', 'Usual nudge'], ['0', 'When it starts'], ['10', '10 min before'], ['30', '30 min before'], ['60', '1 hour before'], ['120', '2 hours before'], ['1440', 'A day before'], ['-1', 'No nudge']].map(([v, t]) => h('option', { value: v }, t))),
    until: h('input', { type: 'date', value: e.repeat?.until ?? '', 'aria-label': 'Repeat until' }),
  };
  f.notes.value = e.notes ?? '';
  f.repeat.value = !e.repeat ? '' : e.repeat.freq === 'weekly' && e.repeat.interval === 2 ? '2' : e.repeat.freq;
  if (e.alert != null && ![...f.alert.options].some((o) => o.value === String(e.alert))) f.alert.append(h('option', { value: String(e.alert) }, `${length(e.alert)} before`));
  f.alert.value = e.alert == null ? '' : String(e.alert);
  const days = new Set(e.repeat?.days ?? [dow(e.date)]);
  const wdays = h('div.wdays', {}, [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', { type: 'button', 'aria-pressed': String(days.has(d)), 'aria-label': DAY_NAMES[d],
    onclick: (ev) => { days.has(d) ? days.size > 1 && days.delete(d) : days.add(d); ev.currentTarget.setAttribute('aria-pressed', days.has(d)); } }, DAY_NAMES[d][0])));
  const tags = h('div.tags', { role: 'radiogroup', 'aria-label': 'Kind' }, Object.entries(TAGS).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'data-tag': k, style: { '--c': t.color }, onclick: () => { touchedTag = true; setTag(k); } }, h('i.dot'), t.name)));
  const hue = colorField({ tag, color: e.color ?? null, subject: e.subject ?? undefined, title: () => f.title.value, onpaint: (c) => form?.style.setProperty('--c', c) });
  let form = null;
  const times = h('span.times', {}, f.start, h('span.dim', {}, 'to'), f.end);
  const until = h('label.until', {}, 'until', f.until), stepRow = h('label.field', {}, h('span', {}, 'First step'), f.step);
  const warn = h('p.error', { hidden: true });
  const which = old?.repeat ? h('div.which', {}, ['one', 'all'].map((v) => h('label', {}, h('input', { type: 'radio', name: 'which', value: v, checked: v === 'one' }), v === 'one' ? 'Just this one' : 'All of them'))) : null;
  const refresh = () => {
    const one = which && $('input:checked', which).value === 'one';
    times.hidden = f.all.checked; stepRow.hidden = !f.self.checked; f.repeat.disabled = Boolean(one);
    wdays.hidden = one || !['weekly', '2'].includes(f.repeat.value); until.hidden = one || !f.repeat.value;
  };
  function setTag(k) {
    tag = k;
    tags.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', b.dataset.tag === k));
    hue.setTag(k);
    if (!touchedSelf) { f.self.checked = SELF_START.has(k); refresh(); }
  }
  f.self.addEventListener('change', () => { touchedSelf = true; });
  let gap = e.dur || 60;
  f.end.addEventListener('change', () => { gap = ((toMin(f.end.value) - toMin(f.start.value) + 1440) % 1440) || 60; });
  f.start.addEventListener('change', () => { const s = toMin(f.start.value); if (s != null) f.end.value = toHHMM(s + gap); });
  f.date.addEventListener('change', () => { if (!old && days.size === 1 && isDate(f.date.value)) { days.clear(); days.add(dow(f.date.value)); [1, 2, 3, 4, 5, 6, 0].forEach((d, i) => wdays.children[i].setAttribute('aria-pressed', days.has(d))); } });

  form = h('form.card.edit', { onchange: refresh, onsubmit: (ev) => { ev.preventDefault(); submit(); } },
    h('header', {}, h('p.eyebrow', {}, old ? 'Edit' : 'New block'), h('button.round', { type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))),
    f.title, tags, hue.el,
    h('div.line', {}, f.date, times, h('label.check', {}, f.all, 'All day')),
    h('div.line', {}, f.repeat, f.alert, wdays, until), which,
    h('div.line', {}, h('label.check', {}, f.self, "I have to start this myself"), h('label.check', {}, f.loud, 'Ring like an alarm')), stepRow,
    h('label.field', {}, h('span', {}, 'Notes'), f.notes), warn,
    h('div.row.end', {}, h('button', { type: 'button', onclick: closeSheet }, 'Cancel'), h('button.primary', {}, 'Save')));

  function submit() {
    const fail = (t) => { warn.textContent = t; warn.hidden = false; };
    const title = f.title.value.trim(), date = f.date.value, all = f.all.checked;
    if (!title) { f.title.focus(); return fail('Give it a name.'); }
    if (!isDate(date)) return fail('Pick a date.');
    const start = all ? null : toMin(f.start.value), end = all ? null : toMin(f.end.value);
    if (!all && (start == null || end == null)) return fail('Pick a start and an end.');
    const freq = f.repeat.value;
    let repeat = null, first = date;
    if (freq) {
      repeat = { freq: freq === '2' ? 'weekly' : freq, interval: freq === '2' ? 2 : e.repeat?.freq === freq && freq !== 'weekly' ? e.repeat.interval : 1 };
      if (repeat.freq === 'weekly') repeat.days = [...days].sort();
      if (f.until.value) repeat.until = f.until.value;
    }
    const one = which && $('input:checked', which).value === 'one';
    const set = { title, tag, date, start, dur: all ? 0 : ((end - start + 1440) % 1440) || 1440, days: all ? e.days || 1 : 1, self: f.self.checked, step: f.step.value.trim(), notes: f.notes.value.trim(), loud: f.loud.checked, alert: f.alert.value === '' ? null : +f.alert.value };
    if (old?.repeat && !one) { // keep the series where it began, shifted by however far this day was dragged
      first = addDays(old.date, diffDays(o.date, date));
      if (repeat?.freq === 'weekly' && date !== o.date && old.repeat.days?.length === 1 && days.size === 1) repeat.days = [dow(date)];
    }
    if (repeat?.freq === 'weekly' && !one) while (!repeat.days.includes(dow(first))) first = addDays(first, 1);
    if (repeat?.until && repeat.until < first && !one) return fail('It ends before it starts.');
    const undo = undoable(() => {
      Object.assign(set, hue.save());
      if (!old) put('event', { ...set, date: first, repeat });
      else if (one) place(o, set);
      else patch(o.id, { ...set, date: first, repeat });
    });
    closeSheet();
    toast(old ? 'Saved.' : `${title}, ${dayLabel(first)}${start == null ? '' : ' at ' + clock(start)}.`, undo);
  }
  setTag(tag);
  f.title.addEventListener('input', () => { if (old || touchedTag) return hue.renamed(); const g = guessTag(f.title.value); setTag(g === 'other' ? 'study' : g); hue.renamed(); });
  refresh();
  sheet(form, { label: old ? 'Edit block' : 'New block' });
  if (!old) f.title.focus();
}
