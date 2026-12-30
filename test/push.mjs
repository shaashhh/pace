// The whole nudge path on a fresh local server: block -> cron -> push -> notification -> tap.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
/** Playwright's own waitForFunction does not wait for an async answer. */
const until = async (page, fn) => { for (let i = 0; i < 50; i++) { if (await page.evaluate(fn)) return; await page.waitForTimeout(100); } throw new Error(`never happened: ${fn}`); };
const U = 'http://localhost:8788', hits = [], SHOTS = process.env.SHOTS ?? '/tmp/shots', sub = crypto.subtle, u8 = (b) => new Uint8Array(b), utf = (t) => new TextEncoder().encode(t), url64 = (b) => Buffer.from(b).toString('base64url');
// a pretend phone, with keys of its own
const pair = await sub.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), pub = u8(await sub.exportKey('raw', pair.publicKey)), auth = crypto.getRandomValues(u8(16));
const hkdf = async (salt, ikm, info, n) => u8(await sub.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await sub.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
async function open(body) { const salt = body.subarray(0, 16), theirs = body.subarray(21, 86), shared = u8(await sub.deriveBits({ name: 'ECDH', public: await sub.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, pair.privateKey, 256)), ikm = await hkdf(auth, shared, Buffer.concat([utf('WebPush: info\0'), pub, theirs]), 32);
  const box = u8(await sub.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, utf('Content-Encoding: nonce\0'), 12) }, await sub.importKey('raw', await hkdf(salt, ikm, utf('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']), body.subarray(86))); assert.equal(box.at(-1), 2); return JSON.parse(new TextDecoder().decode(box.subarray(0, -1))); }
let answer = 201; const mock = createServer((q, s) => { const l = []; q.on('data', (d) => l.push(d)); q.on('end', async () => { const body = u8(Buffer.concat(l)); hits.push({ url: q.url, headers: q.headers, n: body.length ? await open(body) : null }); s.writeHead(answer); s.end(); }); }).listen(9998);
const b = await chromium.launch({ channel: 'chromium' }), c = await b.newContext({ timezoneId: 'Asia/Kolkata', permissions: ['notifications'], viewport: { width: 1280, height: 860 } }), p = await c.newPage(); let errors = []; p.on('pageerror', (e) => errors.push(e.message));
c.setDefaultTimeout(5000);
await p.goto(U); await p.getByLabel('Passphrase', { exact: true }).fill('correct horse'); await p.getByLabel('Passphrase again').fill('correct horse'); await p.keyboard.press('Enter'); await p.waitForSelector('.app');
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'pace-db', '--local', '--json', '--persist-to', process.env.STATE, '--command', q], { stdio: ['ignore', 'pipe', 'ignore'] }).toString())[0].results, cron = async (n = 1) => { for (let i = 0; i < n; i++) assert.equal((await fetch(U + '/__scheduled?cron=*+*+*+*+*')).status, 200); await new Promise((r) => setTimeout(r, 900)); };
assert.match((await (await p.request.get(U + '/api/push')).json()).key, /^[\w-]{87}$/);
const on = (d) => p.request.post(U + '/api/push/on', { data: d }).then((r) => r.status()), good = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: url64(pub), auth: url64(auth), name: 'Android phone, Chrome' };
assert.equal(await on({ ...good, endpoint: 'http://localhost:9998/x' }), 400, 'odd push hosts are refused'); assert.equal(await on({ ...good, auth: 'x' }), 400); assert.equal(await on(good), 200); assert.equal(await on({ ...good, endpoint: good.endpoint + 'd', name: 'This device', old: good.endpoint }), 200);
let list = await (await p.request.get(U + '/api/push/devices')).json(); assert.deepEqual(list.map((x) => [x.endpoint.slice(-4), x.name]), [['abcd', 'Android phone, Chrome']], 'a new address replaces the old one and keeps its name'); console.log('ok a device signs up, moves address, and strangers are refused');
sql(`UPDATE devices SET endpoint = 'http://localhost:9998/phone'`);
await p.evaluate(async () => { // a block starting this minute, and a to-do due now
  const s = await import('/js/store.js'), T = await import('/js/time.js'); s.setSettings({ evening: false, dayStart: 0, notify: { checkAt: (T.nowMin() + 700) % 1440 } });
  s.put('event', { title: 'Study thermo', date: T.today(), start: T.nowMin(), dur: 30, days: 1, tag: 'study', self: true, step: 'Open it.', repeat: null }, 'evt'); s.put('dump', { text: 'Pay fees', due: T.today(), time: T.nowMin(), tag: 'life', at: 1, repeat: { freq: 'daily', interval: 1 } }, 'fees'); await s.sync();
});
await cron(2); const got = hits.splice(0).filter((h) => h.n.kind !== 'morning'); assert.deepEqual(got.map((h) => [h.n.title, h.n.kind, h.n.body]), [['Study thermo', 'start', 'Open it.'], ['Pay fees', 'todo', 'Now.']]);
assert.match(got[0].headers.authorization, /^vapid t=/); assert.deepEqual([got[0].headers['content-encoding'], got[0].headers.urgency, got[0].headers.ttl], ['aes128gcm', 'high', '1200']); console.log('ok each one arrives once, sealed, and the phone can read it without going online');
const cdp = await c.newCDPSession(p); let reg; cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { reg ??= e.registrations[0]?.registrationId; }); await cdp.send('ServiceWorker.enable'); await p.waitForTimeout(500);
const deliver = async (n) => { await cdp.send('ServiceWorker.deliverPushMessage', { origin: U, registrationId: reg, data: n ? JSON.stringify(n) : '' }); await p.waitForTimeout(500); }, up = () => p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => ({ title: x.title, body: x.body, tag: x.tag, actions: x.actions.map((a) => a.title) })));
await deliver({ ...got[0].n, kind: 'heads-up', body: 'soon' }); await deliver(got[0].n); await deliver(got[1].n);
assert.deepEqual((await up()).map(({ tag, ...x }) => x), [{ title: 'Study thermo', body: 'Open it.', actions: ['Start', 'Move it'] }, { title: 'Pay fees', body: 'Now.', actions: ['Done', 'Tomorrow'] }]); console.log('ok right words and buttons, and a block replaces its own earlier one');
const [sw] = c.serviceWorkers(), press = (title, action) => sw.evaluate(async ([title, action]) => { const n = (await self.registration.getNotifications()).find((x) => x.title === title); self.dispatchEvent(new NotificationEvent('notificationclick', { notification: n, action })); }, [title, action]);
await press('Pay fees', 'done'); await until(p, async () => (await import('/js/store.js')).get('fees').done); const back = await p.evaluate(async () => { const T = await import('/js/time.js'); return (await import('/js/store.js')).all('dump').filter((x) => !x.done).map((x) => [x.text, x.due === T.addDays(T.today(), 1)]); }); assert.deepEqual(back, [['Pay fees', true]]); console.log('ok Done on the notification ticks it, brings the repeating one back, and the open window hears at once');
assert.equal((await fetch(U + '/api/push/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: got[1].n.key, act: 'done' }) })).status, 401, 'only the owner'); await press('Study thermo', 'start'); await p.waitForSelector('.focus'); await p.getByRole('button', { name: 'Stop here' }).click(); console.log('ok Start opens the timer');
// the screen-off test, a device that is gone, and one that fails
await p.request.post(U + '/api/push/test', { data: { later: true } }); await cron(); assert.equal(hits.length, 0, 'not before its time'); sql(`UPDATE meta SET v = '{"at":${Date.now() - 1000},"endpoint":null}' WHERE k = 'testAt'`); await cron(2); assert.deepEqual(hits.splice(0).map((h) => h.n.kind), ['test']);
answer = 500; await p.request.post(U + '/api/push/test', { data: {} }); assert.equal(hits.splice(0).length, 2, 'one more try'); assert.equal((await (await p.request.get(U + '/api/push/devices')).json())[0].code, 500); answer = 410; await p.request.post(U + '/api/push/test', { data: {} }); assert.deepEqual(await (await p.request.get(U + '/api/push/devices')).json(), []); console.log('ok screen-off test, a second try, and a device that is gone is forgotten');
// Settings
sql(`INSERT INTO devices VALUES ('http://localhost:9998/phone', '${url64(pub)}', '${url64(auth)}', 'Android phone, Chrome', 1, ${Date.now() - 600000}, 201)`);
await p.evaluate(async () => { const s = await import('/js/store.js'), T = await import('/js/time.js'); s.put('event', { title: 'Late lab', date: T.today(), start: 1430, dur: 9, days: 1, tag: 'class', self: false, repeat: null }); (await import('/js/settings.js')).openSettings(); });
await p.locator('.devices').getByText('reached 10 min ago').waitFor(); await p.getByLabel('How long before a block').selectOption('30'); await p.waitForTimeout(200); assert.equal(await p.evaluate(async () => (await import('/js/store.js')).settings().notify.lead), 30); await p.getByRole('button', { name: 'What will I still get today?' }).click(); await p.locator('.coming').locator('li, p').first().waitFor(); await p.locator('.nrows').scrollIntoViewIfNeeded(); await p.waitForTimeout(250); await p.screenshot({ path: `${SHOTS}/p1-settings.png` }); assert.deepEqual(errors, []); console.log('ok settings: devices, choices, and what is still to come');
await p.keyboard.press('Escape');
// the button on the notification, pressed without opening Pace
await p.goto(U); await p.waitForSelector('.app');
const date = await p.evaluate(async () => { const s = await import('/js/store.js'), T = await import('/js/time.js'); s.put('alarm', { title: 'Wake up', time: 300, days: [], loud: true, on: true }, 'wake'); s.put('night', { bed: Date.now() - 7 * 3600000, up: null, date: null }, 'night1'); await s.sync(); return T.today(); });
sql(`INSERT INTO nudges VALUES ('r|wake|x', '${JSON.stringify({ kind: 'alarm', alarm: 'wake', date, code: 'c'.repeat(32) })}', ${Date.now()})`);
const ring = (code, act = 'up') => fetch(U + '/api/bell/answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: 'r|wake|x', code, act }) });
assert.equal((await ring('d'.repeat(32))).status, 403); assert.equal((await ring(undefined)).status, 403); assert.equal((await ring('c'.repeat(32))).status, 200);
const l = await p.evaluate(async (d) => { const s = await import('/js/store.js'); await s.sync(); return [s.get('l-' + d), s.get('night1')]; }, date);
assert.deepEqual([l[0].sleep, l[0].answered, l[1].date], [7, ['wake'], date]); assert.ok(l[1].up); console.log("ok I'm up on the notification: right code only, sleep noted, laptop hears about it");
await b.close(); mock.close();
