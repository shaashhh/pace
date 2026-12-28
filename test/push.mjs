// The whole nudge path on a fresh local server: block -> cron -> push -> notification -> tap.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = 'http://localhost:8788', hits = [];
const mock = createServer((q, s) => { hits.push(q.headers); s.writeHead(201); s.end(); }).listen(9998);
const b = await chromium.launch({ channel: 'chromium' }), c = await b.newContext({ timezoneId: 'Asia/Kolkata', permissions: ['notifications'] }), p = await c.newPage();
c.setDefaultTimeout(5000);
await p.goto(U); await p.getByLabel('Passphrase', { exact: true }).fill('correct horse'); await p.getByLabel('Passphrase again').fill('correct horse'); await p.keyboard.press('Enter'); await p.waitForSelector('.app');
assert.match((await (await p.request.get(U + '/api/push')).json()).key, /^[\w-]{87}$/);
assert.equal((await p.request.post(U + '/api/push/on', { data: { endpoint: 'http://localhost:9998/x' } })).status(), 400, 'odd push hosts are refused');
execFileSync('npx', ['wrangler', 'd1', 'execute', 'pace-db', '--local', '--persist-to', process.env.STATE, '--command', "INSERT INTO subs VALUES ('http://localhost:9998/x', 1)"], { stdio: 'pipe' });
await p.evaluate(async () => { // a block starting this minute; mark it seen so only the notification reacts
  const s = await import('/js/store.js'), T = await import('/js/time.js');
  s.put('event', { title: 'Study thermo', date: T.today(), start: T.nowMin(), dur: 30, days: 1, tag: 'study', self: true, step: 'Open it.', repeat: null }, 'evt'); await s.sync();
});
for (let i = 0; i < 2; i++) assert.equal((await fetch(U + '/__scheduled?cron=*+*+*+*+*')).status, 200);
await new Promise((r) => setTimeout(r, 800));
assert.equal(hits.length, 1, 'one push, not two'); assert.match(hits[0].authorization, /^vapid t=/); console.log('ok cron sends exactly one push');
const cdp = await c.newCDPSession(p); let reg; cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { reg ??= e.registrations[0]?.registrationId; }); await cdp.send('ServiceWorker.enable'); await p.waitForTimeout(500);
await cdp.send('ServiceWorker.deliverPushMessage', { origin: U, registrationId: reg, data: '' }); await p.waitForTimeout(800);
const n = await p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => ({ title: x.title, body: x.body, actions: x.actions.map((a) => a.title), data: x.data })));
assert.deepEqual(n.map(({ data, ...x }) => x), [{ title: 'Study thermo', body: 'Open it.', actions: ['Start', 'Move it'] }]); console.log('ok notification has the right words and buttons');
await p.goto('about:blank'); await p.goto(U + '/#go=' + encodeURIComponent(JSON.stringify({ event: 'evt', date: n[0].data.date, kind: 'start', action: 'start' }))); await p.waitForSelector('.focus'); console.log('ok tapping Start opens the timer');
// the button on the notification, pressed without opening Pace
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'pace-db', '--local', '--json', '--persist-to', process.env.STATE, '--command', q], { stdio: ['ignore', 'pipe', 'ignore'] }).toString())[0].results;
await p.goto(U); await p.waitForSelector('.app');
const date = await p.evaluate(async () => { const s = await import('/js/store.js'), T = await import('/js/time.js'); s.put('alarm', { title: 'Wake up', time: 300, days: [], loud: true, on: true }, 'wake'); s.put('night', { bed: Date.now() - 7 * 3600000, up: null, date: null }, 'night1'); await s.sync(); return T.today(); });
sql(`INSERT INTO nudges VALUES ('r|wake|x', '${JSON.stringify({ kind: 'alarm', alarm: 'wake', date, code: 'c'.repeat(32) })}', ${Date.now()})`);
const press = (code, act = 'up') => fetch(U + '/api/bell/answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: 'r|wake|x', code, act }) });
assert.equal((await press('d'.repeat(32))).status, 403); assert.equal((await press(undefined)).status, 403); assert.equal((await press('c'.repeat(32))).status, 200);
const l = await p.evaluate(async (d) => { const s = await import('/js/store.js'); await s.sync(); return [s.get('l-' + d), s.get('night1')]; }, date);
assert.deepEqual([l[0].sleep, l[0].answered, l[1].date], [7, ['wake'], date]); assert.ok(l[1].up); console.log("ok I'm up on the notification: right code only, sleep noted, laptop hears about it");
await b.close(); mock.close();
