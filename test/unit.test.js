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
  assert.deepEqual(go(599), []);
  assert.deepEqual(go(600), ['start:st', 'heads-up:ex']);
  assert.deepEqual(go(603), []);
  assert.deepEqual(go(600, [{ id: 's', eventId: 'st', date: t, ended: 1 }]), ['heads-up:ex']);
  assert.deepEqual(go(600, [], { nudges: false }), []);
  assert.deepEqual(go(1430), ['heads-up:nt']);
  assert.deepEqual(go(60, [{ id: 's', eventId: null, date: t, started: 1e12 - 5.5 * 60000 }]), ['five:null']);

  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const head = await vapidHeader({ jwk: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: 'P' }, 'https://fcm.googleapis.com/x', 'https://a.b');
  const [a, b, sig] = /t=(.+?), k=P$/.exec(head)[1].split('.');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(sig, 'base64url'), Buffer.from(`${a}.${b}`)));
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
});

test('picks the newest free Gemini model, with a spare', async () => {
  const { pickGemini, readJson } = await import('../src/ai.js');
  assert.deepEqual(pickGemini(['gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-3.8-flash-tts', 'gemini-3.5-flash-lite', 'gemini-3.8-pro']), ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
  assert.deepEqual(readJson('Sure!\n```json\n{"reply":"a"}\n```'), { reply: 'a' });
  assert.equal(readJson('no'), null);
});
