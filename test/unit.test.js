import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/js/time.js';
import { readText } from '../public/js/parse.js';
import { checkActions } from '../public/js/actions.js';

const t = '2026-12-28'; // a Monday
const ctx = { events: new Map(), dump: new Map() };
const read = (s, day = t) => { const r = checkActions(readText(s, day), ctx); assert.deepEqual(r.problems, []); return r.actions.map((a) => a.event ?? a); };

test('dates', () => {
  assert.equal(T.dow(t), 1);
  assert.equal(T.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(T.addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(T.isDate('2027-02-29'), false);
  assert.equal(T.weekStartOf('2027-01-03', 1), '2026-12-28');
  assert.equal(T.span(660, 120), '11am–1pm');
  assert.equal(T.span(960, 60), '4–5pm');
});

test('repeats', () => {
  const ev = { id: 'a', date: '2027-01-05', start: 960, dur: 60, repeat: { freq: 'weekly', interval: 1, days: [2], until: '2027-01-31' }, except: ['2027-01-12'] };
  assert.deepEqual(T.expand([ev], '2027-01-01', '2027-02-28').map((o) => o.date), ['2027-01-05', '2027-01-19', '2027-01-26']);
  const two = { id: 'b', date: '2027-01-06', start: 0, dur: 60, repeat: { freq: 'weekly', interval: 2, days: [1, 3] } };
  assert.deepEqual(T.expand([two], '2027-01-01', '2027-01-31').map((o) => o.date), ['2027-01-06', '2027-01-18', '2027-01-20']);
  assert.deepEqual(T.expand([{ id: 'c', date: '2027-01-30', start: null, days: 3 }], '2027-01-31', '2027-02-28').map((o) => o.date), ['2027-01-31', '2027-02-01']);
  assert.deepEqual(T.expand([{ id: 'd', date: '2027-01-31', start: 1, dur: 1, repeat: { freq: 'monthly' } }], '2027-02-01', '2027-04-30').map((o) => o.date), ['2027-03-31']);
});

test('free slots skip busy time, including blocks that cross midnight', () => {
  const evs = [{ id: 'a', date: t, start: 600, dur: 60 }, { id: 'b', date: t, start: 1380, dur: 660 }];
  const s = T.freeSlots(evs, { date: t, from: 590, dur: 30, dayStart: 540, dayEnd: 1320, count: 1 });
  assert.deepEqual(s, [{ date: t, start: 675 }]);
  const n = T.freeSlots(evs, { date: '2026-12-29', dur: 30, dayStart: 540, dayEnd: 1320, count: 1 });
  assert.deepEqual(n, [{ date: '2026-12-29', start: 615 }]);
});

test("the owner's own example sentences", () => {
  const [yoga, meet, exam] = read('have yoga from 4-5pm every tuesday this month, team meet at 8 pm tomorrow, or class test on 18th aug', '2027-06-01');
  assert.deepEqual([yoga.title, yoga.date, yoga.start, yoga.dur, yoga.repeat.days, yoga.repeat.until, yoga.tag], ['Yoga', '2027-06-01', 960, 60, [2], '2027-06-30', 'body']);
  assert.deepEqual([meet.title, meet.date, meet.start], ['Team meet', '2027-06-02', 1200]);
  assert.deepEqual([exam.title, exam.date, exam.start, exam.tag], ['Class test', '2027-08-18', null, 'exam']);
});

test('other sentences', () => {
  const f = (s) => { const e = read(s)[0]; return [e.title, e.date, e.start, e.dur]; };
  assert.deepEqual(f('extra class thursday 3pm'), ['Extra class', '2026-12-31', 900, 60]);
  assert.deepEqual(f('study thermo 11-1pm tomorrow'), ['Study thermo', '2026-12-29', 660, 120]);
  assert.deepEqual(f('study thermo 11am-1 tomorrow'), ['Study thermo', '2026-12-29', 660, 120]);
  assert.deepEqual(f('sleep from 11pm to 6am'), ['Sleep', t, 1380, 420]);
  assert.deepEqual(f('dentist at 5 on friday for 30 mins'), ['Dentist', '2027-01-01', 1020, 30]);
  assert.deepEqual(f('party tonight at 9'), ['Party', t, 1260, 60]);
  assert.deepEqual(f('mock test next monday 14:00'), ['Mock test', '2027-01-04', 840, 60]);
  assert.deepEqual(f('viva 5/2 10.30am'), ['Viva', '2027-02-05', 630, 60]);
  assert.equal(read('gym every mon, wed and fri 7am')[0].repeat.days.length, 3);
  assert.equal(read('gym every mon, wed and fri 7am').length, 1);
  assert.equal(read('buy a calculator')[0].type, 'add_dump');
  assert.equal(read('read chapter 4')[0].type, 'add_dump');
  assert.equal(checkActions(readText('gym at 9am', t, 720), ctx).actions[0].event.date, '2026-12-29');
});

test('bad AI output is refused, good output is kept', () => {
  const events = new Map([['e1', { id: 'e1', date: t, start: 600, dur: 45, repeat: { freq: 'daily' } }]]);
  const r = checkActions([
    { type: 'add_event', title: 'x', date: '2027-02-30' },
    { type: 'add_event', title: 'x', date: t, start: '25:00' },
    { type: 'remove_event', id: 'nope' }, { type: 'rm -rf' }, null,
    { type: 'change_event', id: 'e1', on: t, set: { start: '18:00' } },
    { type: 'add_event', title: 'W', date: t, start: '23:00', end: '01:00', repeat: { freq: 'weekly', weekdays: ['Thursday'] } },
  ], { events, dump: new Map() });
  assert.equal(r.problems.length, 5);
  assert.deepEqual(r.actions[0], { type: 'change_event', id: 'e1', on: t, set: { start: 1080, dur: 45 } });
  assert.equal(r.actions[1].event.date, '2026-12-31');
  assert.equal(r.actions[1].event.dur, 120);
});

test('nudges: at the start for your own blocks, early for exams, once each', async () => {
  const { due, vapidHeader } = await import('../src/push.js');
  const events = [
    { id: 'st', title: 'Study', date: t, start: 600, dur: 60, tag: 'study', self: true },
    { id: 'ex', title: 'Exam', date: t, start: 720, dur: 180, tag: 'exam' },
    { id: 'nt', title: 'Early class', date: '2026-12-29', start: 5, dur: 60, tag: 'class' },
  ];
  const go = (min, sessions = [], settings = {}) => due({ events, sessions, settings, date: t, min, at: 1e12 }).map((n) => `${n.kind}:${n.event}`);
  assert.deepEqual(go(589), []); assert.deepEqual(go(590), ['heads-up:st']);
  assert.deepEqual(go(600), ['start:st', 'heads-up:ex']); assert.deepEqual(go(604), []);
  assert.deepEqual(go(610), ['start:st']); assert.deepEqual(go(690), ['heads-up:ex']); // still not begun; the exam in half an hour
  assert.deepEqual(go(600, [{ id: 's', eventId: 'st', date: t, ended: 1 }]), ['heads-up:ex']);
  assert.deepEqual(go(600, [], { nudges: false }), []); assert.deepEqual(go(600, [], { notify: { blocks: false } }), ['heads-up:ex']); assert.deepEqual(go(570, [], { notify: { lead: 30 } }), ['heads-up:st']);
  assert.deepEqual(go(1435), ['heads-up:nt']); // 12:05am, told on the evening before
  assert.deepEqual(go(60, [{ id: 's', eventId: null, date: t, started: 1e12 - 5.5 * 60000 }]), ['five:null']);

  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const head = await vapidHeader({ jwk: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: 'P' }, 'https://fcm.googleapis.com/x', 'https://a.b');
  const [a, b, sig] = /t=(.+?), k=P$/.exec(head)[1].split('.');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(sig, 'base64url'), Buffer.from(`${a}.${b}`)));
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
});

test('picks the newest free Gemini model, with a spare', async () => {
  const { pickGemini, readJson } = await import('../src/ai.js');
  assert.deepEqual(pickGemini(['gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-3.8-flash-tts', 'gemini-3.5-flash-lite', 'gemini-3.8-pro']), ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-3.5-flash-lite']);
  assert.deepEqual(readJson('Sure!\n```json\n{"reply":"a"}\n```'), { reply: 'a' });
  assert.equal(readJson('no'), null);
});

test('the sentence that went wrong in real life', () => {
  const [gym, din, buy, sleep] = read('gym 7-8pm every mon wed fri till end of jan, dinner with friends saturday 8pm, buy graph sheets\nsleep 1am to 9am every day this week');
  assert.deepEqual([gym.title, gym.start, gym.dur, gym.repeat.days, gym.repeat.until], ['Gym', 1140, 60, [1, 3, 5], '2027-01-31']);
  assert.deepEqual([din.title, din.date, din.start], ['Dinner with friends', '2027-01-02', 1200]);
  assert.equal(buy.item.text, 'Buy graph sheets');
  assert.deepEqual([sleep.title, sleep.start, sleep.dur, sleep.repeat.until], ['Sleep', 60, 480, '2027-01-03']);
  assert.deepEqual(read('gym every mon, wed and fri 7am, dinner saturday 8pm').map((e) => e.title), ['Gym', 'Dinner']);
  assert.equal(read('meet Sam, the designer, friday 5pm').length, 1);
  assert.equal(read('today was pretty good')[0].mood, 'good');
  assert.equal(read('habit: read 10 pages')[0].habit.name, 'Read 10 pages');
});

test('habits, priorities and notes from the assistant', () => {
  const known = { events: new Map(), dump: new Set(), habits: new Set(['h1']), nodes: new Set(['n1']), notes: new Set() };
  const r = checkActions([
    { type: 'add_node', ref: 'cg', title: 'CGPA', weight: 9 }, { type: 'link', a: 'cg', b: 'n1' }, { type: 'link', a: 'cg', b: 'zz' },
    { type: 'tick_habit', id: 'h1', date: t }, { type: 'tick_habit', id: 'h2', date: t }, { type: 'set_day', date: t, mood: 'purple' },
    { type: 'add_habit', name: 'Read', days: ['mon', 'Tuesday'], time: '21:00', target: 10, unit: 'pages' }, { type: 'add_note', title: 'Bag', items: ['pen', { t: 'calculator' }] },
  ], known);
  assert.equal(r.problems.length, 3);
  assert.equal(r.actions[0].node.weight, 5);
  assert.deepEqual(r.actions[3].habit, { name: 'Read', days: [1, 2], time: 1260, target: 10, unit: 'pages', step: '', tag: 'study' });
  assert.equal(r.actions[4].note.items.length, 2);
});

test('nudges: custom warnings, all-day events, habits, the evening question', async () => {
  const { due } = await import('../src/push.js');
  const base = { date: t, at: 1e12, settings: {} }, kinds = (x) => due({ ...base, ...x }).map((n) => n.key.slice(0, 1) + ':' + (n.event ?? n.habit ?? ''));
  assert.deepEqual(kinds({ events: [{ id: 'a', title: 'A', date: '2026-12-29', start: 600, dur: 60, alert: 1440 }], min: 600 }), ['f:a']);
  assert.deepEqual(kinds({ events: [{ id: 'a', title: 'A', date: t, start: 600, dur: 60, alert: -1 }], min: 585 }), []);
  assert.deepEqual(kinds({ events: [{ id: 'a', title: 'A', date: '2026-12-29', start: null, days: 1 }], min: 1200 }), ['a:a']);
  const habits = [{ id: 'h', name: 'Read', days: [1], time: 60 }];
  assert.deepEqual(kinds({ habits, min: 60 }), ['h:h']); // the day changes at midnight
  assert.deepEqual(kinds({ habits, date: '2026-12-29', min: 60 }), []);
  assert.deepEqual(kinds({ habits, min: 60, marks: [{ habit: 'h', date: t, n: 1 }] }), []);
  assert.deepEqual(kinds({ min: 1320 }), ['d:']);
  assert.deepEqual(kinds({ min: 1320, days: [{ id: `d-${t}`, mood: 'ok' }] }), []);
  const late = due({ ...base, min: 30, settings: { eveningAt: 30 } })[0]; assert.deepEqual([late.date, late.title], ['2026-12-27', 'How was yesterday?']);
});

test('the AIs are asked in order, and one at its limit is left alone for a while', async () => {
  const { askInTurn, buildSystem } = await import('../src/ai.js'), { Oops } = await import('../src/db.js');
  const list = [{ id: 'g', provider: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: 'big, small', key: 'k' }, { id: 'm', provider: 'gemini', auto: ['flash'], key: 'k' }], log = [];
  let bad = {};
  const run = async (c, model) => { log.push(model); if (bad[model]) throw Object.assign(new Oops(502, 'has hit its limit for now', bad[model]), { rest: bad[model] === 'ai_limit' ? 45000 : 0 }); return 'x'; };
  assert.deepEqual([(await askInTurn(list, '', [], run, 0)).by, log.splice(0)], ['Groq', ['big']]);
  bad = { big: 'ai_limit', small: 'ai_down' };
  const r = await askInTurn(list, '', [], run, 1000); assert.deepEqual([r.by, r.model, log.splice(0)], ['Gemini', 'flash', ['big', 'small', 'flash']]);
  bad = {}; assert.equal((await askInTurn(list, '', [], run, 2000)).model, 'small'); assert.equal((await askInTurn(list, '', [], run, 60000)).model, 'big');
  bad = { big: 'ai_limit', small: 'ai_down', flash: 'ai_key' };
  await assert.rejects(askInTurn(list, '', [], run, 200000), (e) => e.code === 'ai_limit' && /^Groq has .*Gemini /.test(e.message));
  await assert.rejects(askInTurn(list, '', [], async () => { throw new TypeError('bug'); }, 900000), TypeError);
  const size = buildSystem({ today: '2026-12-29' }).length / 4; assert.ok(size < 2600, `the instructions grew to about ${Math.round(size)} tokens; free plans count them`);
});

test('the app is stamped and lists every file (run `npm run stamp` if this fails)', async () => {
  const { fingerprint, stamped } = await import('../stamp.mjs'), fs = await import('node:fs');
  const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const f of fs.readdirSync(new URL('../public/js/', import.meta.url))) assert.ok(sw.includes(`'${f.replace('.js', '')}'`), `${f} is missing from SHELL`);
  assert.equal(stamped(), fingerprint());
});

test('alarms: come back until answered, stay quiet after', async () => {
  const { due, push, dodged, ringBell } = await import('../src/push.js');
  const wake = { id: 'wake', title: 'Wake up', time: 300, days: [], loud: true, on: true }, bed = { id: 'bed', title: 'Phone down', time: 1380, days: [], loud: false, on: true };
  const go = (min, x = {}) => due({ alarms: [wake, bed], date: t, min, at: 1e12, settings: { evening: false, name: 'Sam', notify: { alarms: true } }, ...x }).map((n) => `${n.key}:${n.loud}`);
  assert.deepEqual(go(299), []); assert.deepEqual(go(300), [`r|wake|${t}|300|0:true`]); assert.deepEqual(go(305), [`r|wake|${t}|300|2:true`]); assert.deepEqual(go(330), []);
  assert.deepEqual(go(302, { logs: [{ id: `l-${t}`, answered: ['wake'] }] }), []);
  assert.deepEqual(go(300, { alarms: [{ ...wake, on: false }] }), []); assert.deepEqual(go(300, { alarms: [{ ...wake, days: [0] }] }), []);
  assert.deepEqual(go(1350), [`r|bed|${t}|soon:false`]); assert.deepEqual(go(1380), [`r|bed|${t}:false`]);
  assert.deepEqual(go(300, { settings: { nudges: false, notify: { alarms: true } } }).length, 1, 'alarms ignore the nudge switch');

  const block = (id, date) => ({ id, title: 'Thermo', date, start: 600, dur: 30, tag: 'study', self: true, step: 'Open it.' }), evs = [block('a', '2026-12-26'), block('b', '2026-12-27'), block('c', t)];
  assert.equal(dodged(evs, [], evs[2], t, 600), 2); assert.equal(dodged(evs, [{ eventId: 'b', date: '2026-12-27' }], evs[2], t, 600), 1);
  assert.equal(push('mix', 0, evs[2]), 'Open it.'); assert.match(push('mix', 2, evs[2]), /2 dodged/); assert.equal(push('calm', 5, evs[2]), 'Open it.');

  const real = globalThis.fetch; let sent;
  globalThis.fetch = async (u, o) => { sent = { u, o, body: JSON.parse(o.body) }; return new Response('', { status: 200 }); };
  try {
    const d = { prepare: () => ({ bind: () => ({ first: async () => ({ v: '"https://pace.example"' }) }) }) };
    assert.equal(await ringBell(d, { topic: 'pace-x', token: 'tk_1' }, { kind: 'alarm', alarm: 'wake', date: t, title: 'Wake up', body: 'Up.' }), 200);
  } finally { globalThis.fetch = real; }
  assert.equal(sent.u, 'https://ntfy.sh'); assert.equal(sent.body.priority, 5); assert.equal(sent.o.headers.authorization, 'Bearer tk_1'); assert.ok(sent.body.click.startsWith('https://pace.example/#go='));
});

test('goals, logs and alarms from the assistant', () => {
  const r = checkActions([
    { type: 'add_goal', title: 'Less scrolling', emoji: '📵', steps: ['Delete one app', { t: 'Phone in the hall', by: '2027-01-02' }], measure: { start: 7, target: 3, unit: 'h', from: 'screen' } },
    { type: 'log', date: t, sleep: 6.5, move: { type: 'Gym', minutes: 45 } }, { type: 'log', date: t }, { type: 'add_alarm', title: 'Leave', time: '13:00', date: '2027-01-11' }, { type: 'add_alarm', title: 'x', time: '25:99' }, { type: 'tick_step', id: 'nope', step: 'a' }, { type: 'add_joy', text: 'Rain' },
  ], { events: new Map(), dump: new Set(), goals: new Set() });
  assert.equal(r.problems.length, 3); assert.equal(r.actions[0].goal.steps[1].by, '2027-01-02'); assert.equal(r.actions[0].goal.measure.from, 'screen');
  assert.deepEqual(r.actions[1], { type: 'log', date: t, set: { sleep: 6.5 }, move: { type: 'Gym', mins: 45 } }); assert.equal(r.actions[2].alarm.loud, true);
});

test('one day can be moved or skipped without touching the rest', async () => {
  const { ringing, nextRing } = await import('../public/js/alarms.js');
  const w = { id: 'wake', title: 'Wake', time: 300, days: [], loud: true, on: true }, at = (a, min, x = {}) => ringing({ alarms: [a], date: t, min, ...x }).length, n = '2026-12-29';
  assert.equal(at({ ...w, only: { [t]: 420 } }, 300), 0); assert.equal(at({ ...w, only: { [t]: 420 } }, 420), 1);
  assert.equal(at({ ...w, only: { [t]: null } }, 300), 0); assert.equal(at({ ...w, only: { [n]: null } }, 300), 1); assert.equal(at(w, 300, { settings: { alarmsOff: true } }), 0);
  assert.deepEqual(nextRing(w, t, 600), { date: n, time: 300, moved: false }); assert.deepEqual(nextRing({ ...w, only: { [n]: null } }, t, 600), { date: n, time: null, skipped: true });
  assert.equal(nextRing({ ...w, on: false }, t, 0), null); assert.equal(nextRing({ ...w, date: '2026-12-01' }, t, 0), null); assert.equal(nextRing({ ...w, days: [0] }, t, 0).date, '2027-01-03');
});

test('nights: hours come from the two buttons', async () => {
  const { wakeUp, asleep } = await import('../public/js/alarms.js'), { due } = await import('../src/push.js'), H = 3600000, bed = 1e12;
  const w = wakeUp({ nights: [{ id: 'n', bed, up: null }], log: { water: 2 }, at: bed + 6.1 * H, date: t, min: 305, alarm: 'wake' });
  assert.deepEqual(w.log, { water: 2, date: t, up: 305, answered: ['wake'], sleep: 6 }); assert.equal(w.night.up, bed + 6.1 * H);
  assert.equal(wakeUp({ nights: [{ id: 'n', bed, up: null }], log: {}, at: bed + 20 * H, date: t, min: 1 }).log.sleep, undefined); // forgot the button
  assert.equal(wakeUp({ nights: [{ id: 'm', bed, up: bed + 5 * H, date: t }, { id: 'n', bed: bed + 8 * H, up: null }], log: {}, at: bed + 9 * H, date: t, min: 1 }).log.sleep, 6); // a nap adds up
  assert.equal(asleep([{ bed, up: null }], bed + H).bed, bed);
  const events = [{ id: 'st', title: 'S', date: t, start: 600, dur: 60, tag: 'study', self: true }];
  assert.equal(due({ events, date: t, min: 600, at: bed + H, nights: [{ bed, up: null }], settings: {} }).length, 0, 'nothing buzzes while asleep');
});

test('repeating events: change all, or from a day on', async () => {
  const { reseries, lanes, columns, gaps } = await import('../public/js/series.js');
  const ev = { id: 'a', title: 'Lab', date: '2026-12-28', start: 600, dur: 60, repeat: { freq: 'weekly', interval: 1, days: [1, 3], until: '2027-01-31' }, except: ['2027-01-06'] };
  const all = reseries(ev, '2027-01-04', { date: '2027-01-05', start: 660, dur: 60 }, 'all');
  assert.deepEqual([all.patch.date, all.patch.start, all.patch.repeat.days, all.patch.except, all.create], ['2026-12-29', 660, [2, 4], ['2027-01-07'], null]);
  const later = reseries(ev, '2027-01-04', { date: '2027-01-04', start: 700, dur: 30 }, 'later');
  assert.equal(later.patch.repeat.until, '2027-01-03'); assert.deepEqual([later.create.date, later.create.start, later.create.id, later.create.except], ['2027-01-04', 700, undefined, ['2027-01-06']]);
  assert.equal(reseries(ev, '2026-12-28', { date: '2026-12-27', start: 0, dur: 5 }, 'later').patch.repeat.days[0], 0);
  assert.deepEqual(lanes([{ a: 0, b: 3 }, { a: 2, b: 2 }, { a: 4, b: 5 }]).map((x) => x.lane), [0, 1, 0]);
  const c = columns([{ top: 0, size: 120 }, { top: 0, size: 30 }, { top: 60, size: 30 }, { top: 0, size: 30 }]); assert.deepEqual(c.map((x) => [x.top, x.col, x.wide]), [[0, 0, 1], [0, 1, 1], [0, 2, 1], [60, 1, 2]]);
  assert.deepEqual(gaps([[600, 660], [650, 700], [720, 800]], 540, 900), [[540, 600], [800, 900]]);
});

test('calendar files from Google come in, and go out again', async () => {
  const { readIcs, writeIcs } = await import('../public/js/ics.js');
  const file = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1@g', 'DTSTART;TZID=Asia/Kolkata:20270111T090000', 'DTEND;TZID=Asia/Kolkata:20270111T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4', 'EXDATE;TZID=Asia/Kolkata:20270113T090000', 'SUMMARY:Thermo lecture\\, room 4', ' 02', 'DESCRIPTION:Bring notes\\nand pen', 'BEGIN:VALARM', 'DESCRIPTION:no', 'END:VALARM', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:2', 'DTSTART;VALUE=DATE:20270201', 'DTEND;VALUE=DATE:20270204', 'SUMMARY:Fest', 'END:VEVENT', 'BEGIN:VEVENT', 'SUMMARY:broken', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const [a, b, none] = readIcs(file); assert.equal(none, undefined);
  assert.deepEqual([a.data.title, a.data.date, a.data.start, a.data.dur, a.data.repeat, a.data.except, a.data.notes], ['Thermo lecture, room 402', '2027-01-11', 540, 60, { freq: 'weekly', interval: 1, days: [1, 3], until: '2027-01-20' }, ['2027-01-13'], 'Bring notes\nand pen']);
  assert.deepEqual([b.data.start, b.data.days], [null, 3]); assert.equal(readIcs(file)[0].id, a.id); assert.match(a.id, /^[\w-]{1,64}$/);
  const again = readIcs(writeIcs([{ ...a.data, id: 'x' }, { ...b.data, id: 'y' }])); assert.deepEqual(again.map((x) => [x.data.title, x.data.date, x.data.start, x.data.dur, x.data.days, x.data.repeat, x.data.except]), [a, b].map((x) => [x.data.title, x.data.date, x.data.start, x.data.dur, x.data.days, x.data.repeat, x.data.except]));
});

test('the backup reader gets all fifteen messy sentences right', async () => {
  const { TRIAL, NOW, grade } = await import('../public/js/trial.js');
  const bad = TRIAL.filter((c) => !c.ai).filter((c) => { const r = checkActions(readText(c.say, NOW.today, NOW.min), ctx).actions; return !grade([c], r)[0].ok || r.length !== c.want.length; });
  assert.deepEqual(bad.map((c) => `${c.say} -> ${JSON.stringify(readText(c.say, NOW.today, NOW.min).map((a) => [a.title, a.date, a.start, a.end, a.repeat]))}`), []);
});

test('the backup reader says so when it is not sure', async () => {
  const { sure } = await import('../public/js/parse.js');
  const ok = (s) => { const a = checkActions(readText(s, '2026-12-29', 700), ctx).actions; return a.length > 0 && sure(s, a); }; // checked first, as talk.js does
  for (const s of ['gym 3 times a week at 6pm', 'gym every day except sunday 6pm', 'skip gym this friday', 'gym twice a week', 'gym monday or tuesday 6pm', 'move my lab from 3pm to 5pm on thursday', 'swimming on alternate days from 6 to 7pm']) assert.equal(ok(s), false, s);
  for (const s of ['gym 7-8pm every mon wed fri till end of jan, dinner with friends saturday 8pm, buy graph sheets', 'please add gym on tuesdays 6pm', 'every monday and thursday 7am swimming', 'yoga tue and thu 7-8am and sat 10am every week', 'buy a calculator', 'club meeting friday 5pm', 'gym monday 6pm and tuesday 7pm', 'piano on fridays at 5 until march 20', 'parents visiting 5 jan', 'chess every other week on friday 6pm', 'physics lab every wed 2-4pm for 8 weeks']) assert.equal(ok(s), true, `${s} -> ${JSON.stringify(readText(s, '2026-12-29', 700))}`);
  const y = checkActions(readText('yoga tue and thu 7-8am and sat 10am every week', '2026-12-29', 700), ctx).actions.map((a) => [a.event.title, a.event.repeat.days, a.event.start]); assert.deepEqual(y, [['Yoga', [2, 4], 420], ['Yoga', [6], 600]]);
  const one = checkActions(readText('gym monday 6pm and tuesday 7pm', '2026-12-29', 700), ctx).actions.map((a) => [a.event.title, a.event.date, a.event.start, a.event.repeat]); assert.deepEqual(one, [['Gym', '2027-01-04', 1080, null], ['Gym', '2026-12-29', 1140, null]]);
  const p = checkActions(readText('piano on fridays at 5 until march 20', '2026-12-29', 700), ctx).actions[0].event; assert.deepEqual([p.title, p.start, p.repeat.days, p.repeat.until], ['Piano', 1020, [5], '2027-03-20']);
  const c = checkActions(readText('chess every other week on friday 6pm', '2026-12-29', 700), ctx).actions[0].event; assert.deepEqual([c.title, c.repeat.interval, c.repeat.days], ['Chess', 2, [5]]);
});

test('quotes: two hard, one hopeful, gentle at night, no quick repeats', async () => {
  const { nextQuote, QUOTES } = await import('../public/js/quotes.js');
  assert.equal(new Set(QUOTES.map((q) => q.text)).size, QUOTES.length); assert.ok(QUOTES.every((q) => q.text.length <= 125));
  assert.deepEqual([0, 1, 2, 3].map((turn) => nextQuote({ turn }).mood), ['h', 'h', 'c', 'h']);
  const past = []; for (let turn = 0; turn < 60; turn++) { const q = nextQuote({ turn: 0, past }); assert.ok(!past.slice(-10).includes(q.text)); past.push(q.text); }
  for (let i = 0; i < 30; i++) assert.notEqual(nextQuote({ min: 1400, turn: i }).mood, 'h');
  assert.equal(nextQuote({ off: QUOTES.map((q) => q.text), own: [{ text: 'Mine' }], min: 1400 }).text, 'Mine'); assert.equal(nextQuote({ off: QUOTES.map((q) => q.text) }), null);
});

test('subjects and colours', async () => {
  const { subjectIn, subjectName, readable, asColor, toLch, SHADES } = await import('../public/js/tags.js');
  const l = [{ name: 'Thermo', tag: 'study' }, { name: 'Thermo lab', tag: 'class' }, { name: 'CAD', tag: 'project' }, { name: 'Leg day', tag: 'body' }], of = (t, k) => subjectIn(l, t, k)?.name;
  assert.deepEqual([of('Thermodynamics', 'study'), of('Thermo lab 3', 'class'), of('Thermo exam', 'exam'), of('Cadbury run', 'project'), of('finish cad', 'study'), of('LEG DAY', 'body'), of('Leg day', 'life'), of('a+b (c)', 'study')], ['Thermo', 'Thermo lab', undefined, undefined, 'CAD', 'Leg day', undefined, undefined]);
  assert.deepEqual(['Study thermo unit 3', 'Thermo lab', 'revise the statistics notes', 'Gym'].map(subjectName), ['Thermo', 'Thermo', 'Statistics', 'Gym']);
  assert.ok(toLch(readable('#000022'))[0] >= 0.54); assert.equal(readable('red'), null); assert.equal(asColor('Blue'), '#5b9df0');
  for (const s of Object.values(SHADES)) { assert.equal(new Set(s).size, 6); s.forEach((c) => assert.equal(readable(c), c)); }
  const r = checkActions([{ type: 'set_subject', name: 'Statistics', color: 'blue' }, { type: 'set_subject', name: 'X', color: 'nice' }, { type: 'add_event', title: 'Swim', date: t, color: 'teal' }], ctx);
  assert.deepEqual([r.actions[0].tag, r.actions[1].event.color, r.problems.length], ['study', '#4dbba7', 1]);
});

test('to-dos: reading a line, repeating, grouping', async () => {
  const { readTodo, nextDue, group, topOf } = await import('../public/js/tasks.js'), T = '2026-12-29', r = (s) => readTodo(s, T); // a Tuesday
  assert.deepEqual(r('lab report friday 5pm'), [{ text: 'Lab report', tag: 'class', due: '2027-01-01', time: 1020 }]);
  assert.deepEqual([r('buy milk!')[0].star, r('buy milk!')[0].text, r('todo: buy milk')[0].text, r('buy milk')[0].due], [true, 'Buy milk', 'Buy milk', undefined]);
  assert.deepEqual([r('laundry every sunday')[0].due, r('laundry every sunday')[0].repeat], ['2027-01-03', { freq: 'weekly', interval: 1, days: [0] }]);
  assert.equal(r('gym 3 times a week')[0].text, 'Gym 3 times a week'); assert.equal(r('habit: read')[0].text, 'Habit: read'); assert.deepEqual(r('  '), []);
  const l = r('laundry every sunday')[0]; assert.equal(nextDue(l, T), '2027-01-10'); assert.equal(nextDue({ ...l, due: '2026-12-13' }, T), '2027-01-03'); assert.equal(nextDue({ due: T }, T), null); assert.equal(nextDue({ due: '2026-01-31', repeat: { freq: 'daily', interval: 1 } }, T), '2026-12-30');
  const x = [{ id: 1, due: '2026-12-20' }, { id: 2, due: T }, { id: 3, today: T, due: '2026-12-20' }, { id: 4, due: '2027-01-02' }, { id: 5, due: '2027-03-01' }, { id: 6, at: 1 }, { id: 7, at: 2 }, { id: 8, at: 0, star: true }, { id: 9, done: true }];
  assert.deepEqual(group(x, T).map(([k, , i]) => [k, i.map((q) => q.id)]), [['late', [1]], ['today', [3, 2]], ['week', [4]], ['later', [5]], ['any', [8, 7, 6]]]); assert.deepEqual(topOf(x, T).map((q) => q.id), [3, 2, 1, 4]);
  const { due } = await import('../src/push.js'), at = (min, todos) => due({ todos, date: T, min, at: 1e12 }).map((n) => n.title);
  assert.deepEqual([at(540, [{ id: 'a', text: 'Report', due: T }, { id: 'b', text: 'Fees', due: T }, { id: 'c', text: 'Old', due: '2026-12-01' }]), at(540, [{ id: 'a', text: 'Report', due: T, done: true }]), at(1020, [{ id: 'a', text: 'Report', due: T, time: 1020 }])], [['Today: 2 to-dos'], [], ['Report']]);
  const a = checkActions([{ type: 'add_dump', text: 'Report', due: '2027-01-01', time: '17:00', star: true, steps: ['Outline'] }, { type: 'change_dump', id: 'd', set: { due: null, star: false } }, { type: 'change_dump', id: 'd', set: { due: 'soon' } }], { events: new Map(), dump: new Set(['d']) });
  assert.deepEqual([a.actions[0].item.due, a.actions[0].item.time, a.actions[0].item.star, a.actions[0].item.steps, a.actions[1].set, a.problems.length], ['2027-01-01', 1020, true, [{ t: 'Outline', done: false }], { due: null, star: false }, 1]);
});

test('notifications are sealed the way the standard says, and only that device can read them', async () => {
  const { seal, unb64, b64 } = await import('../src/webpush.js');
  // the worked example in RFC 8291, appendix A
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', raw = unb64(pub), jwk = (d) => ({ kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)), ...(d ? { d } : {}) }), DH = { name: 'ECDH', namedCurve: 'P-256' };
  const pair = { publicKey: await crypto.subtle.importKey('jwk', jwk(), DH, true, []), privateKey: await crypto.subtle.importKey('jwk', jwk('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), DH, true, ['deriveBits']) };
  const box = await seal('When I grow up, I want to be a watermelon', { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, { pair, salt: unb64('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(b64(box), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('a whole day of notifications: the right ones, in order, once each, never a flood', async () => {
  const { rest, due } = await import('../public/js/reminders.js'), D = '2027-01-08', H = 3600000; // a Friday
  const data = { date: D, min: 0, at: 1e12, settings: { dayStart: 480, push: 'mix' }, events: [
    { id: 'lab', title: 'Thermo lab', date: D, start: 600, dur: 120, tag: 'class' }, { id: 'st', title: 'Study statistics', date: D, start: 1020, dur: 50, tag: 'study', self: true, step: 'Open unit 3.' }, { id: 'no', title: 'Quiet one', date: D, start: 900, dur: 30, tag: 'life', alert: -1 },
    { id: 'ex', title: 'Statistics exam', date: '2027-01-11', start: 840, dur: 180, tag: 'exam' }, { id: 'e2', title: 'Mechanics exam', date: '2027-01-09', start: 840, dur: 180, tag: 'exam' }],
  todos: [{ id: 'a', text: 'Return book', due: D }, { id: 'b', text: 'Lab report', due: D, time: 1020 }, { id: 'c', text: 'Pay fees', due: '2027-01-15' }], goals: [{ id: 'g', title: 'Finish CAD', by: '2027-01-11' }], habits: [{ id: 'h', name: 'Read', days: [], time: 1290 }] };
  const day = rest(data).map(([m, n]) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} ${n.title}`);
  assert.deepEqual(day, ['8:00 Today: 2 blocks, 1 to-do', '9:50 Thermo lab', '16:00 Lab report', '16:50 Study statistics', '17:00 Study statistics', '17:00 Lab report', '17:10 Study statistics', '18:00 Statistics exam: in 3 days, Mon 11 Jan', '20:00 Tomorrow: Mechanics exam', '21:30 Read', '22:00 How was today?'].map((x) => (x.startsWith('8:00') ? '8:00 Today: 3 blocks, 1 to-do' : x)));
  const morning = due({ ...data, min: 480 })[0]; assert.match(morning.body, /^10am {2}Thermo lab\n3pm {2}Quiet one\n5pm {2}Study statistics\nTo do: Return book\nMechanics exam: tomorrow\nStatistics exam: in 3 days/);
  assert.match(due({ ...data, min: 1080 })[0].body, /Finish CAD: in 3 days.*\nPay fees: in 7 days.*\nStill open today: Return book/);
  // a clock that skips a minute loses nothing; one that asks twice changes nothing
  const keys = (step) => { const s = new Set(); for (let m = 0; m < 1440; m += step) due({ ...data, min: m, at: 1e12 + m * 60000 }).forEach((n) => s.add(n.key)); return [...s].sort(); }; assert.deepEqual(keys(3), keys(1));
  // "going to sleep" at 1am and never "I woke up": the early hours are quiet, a class still gets through, and the day is not lost
  const night = [{ id: 'n', bed: 1e12 + H, up: null }], asleep = rest({ ...data, events: [...data.events, { id: 'cl', title: 'Early class', date: D, start: 375, dur: 60, tag: 'class' }, { id: 'se', title: 'Early study', date: D, start: 370, dur: 60, tag: 'study', self: true }], nights: night }).map(([, n]) => n.title);
  assert.deepEqual(asleep.slice(0, 2), ['Early class', 'Today: 3 blocks, 1 to-do']); assert.ok(!asleep.includes('Early study')); assert.equal(asleep.length, day.length + 1);
  assert.equal(rest({ ...data, settings: { nudges: false } }).length, 0); assert.deepEqual(rest({ ...data, settings: { evening: false, notify: { blocks: false, todos: false, deadlines: false, habits: false, morning: false } } }), []);
  // loud alarms are left to a real alarm clock unless asked for
  const wake = { alarms: [{ id: 'wake', title: 'Wake up', time: 300, days: [], loud: true }, { id: 'med', title: 'Tablet', time: 300, days: [] }], date: D, min: 300, at: 1e12 }; assert.deepEqual(due(wake).map((n) => n.title), ['Tablet']); assert.equal(due({ ...wake, settings: { notify: { alarms: true } } }).length, 2);
});
