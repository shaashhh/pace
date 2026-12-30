// Nothing on screen may be out of date: midnight, waking up, other devices, a stuck connection. Needs PORT, SHOTS.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
/** Playwright's own waitForFunction does not wait for an async answer. */
const until = async (page, fn) => { for (let i = 0; i < 50; i++) { if (await page.evaluate(fn)) return; await page.waitForTimeout(100); } throw new Error(`never happened: ${fn}`); };
const U = `http://localhost:${process.env.PORT}`, bad = [], errors = [];
const step = async (t, fn) => { try { await fn(); console.log('ok', t); } catch (e) { bad.push(t); console.log('NOT OK', t, '->', String(e.message).split('\n').slice(0, 9).join(' ').slice(0, 330)); } };
const b = await chromium.launch(), WED = '2026-12-30T00:39:00+05:30';
const device = async (o = {}, at = WED) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Kolkata', ...o }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errors.push(e.message)); await p.clock.install({ time: new Date(at) }); await p.goto(U); return p; };
const p = await device();
await p.getByLabel('Passphrase', { exact: true }).fill('correct horse'); await p.getByLabel('Passphrase again').fill('correct horse'); await p.keyboard.press('Enter'); await p.waitForSelector('.app');
const put = (q, rows) => q.evaluate(async (rows) => { const s = await import('/js/store.js'); rows.forEach(([k, d, id]) => s.put(k, d, id)); await s.sync(); await s.sync(); }, rows);
const habit = (name, days, at) => ['habit', { name, tag: 'body', days, target: 1, at }, `h-${name}`], ev = (title, date, start, more = {}) => ['event', { title, date, start, dur: start == null ? 0 : 60, days: 1, tag: 'body', self: false, repeat: null, ...more }, `e-${title.replace(/ /g, '')}`];
await put(p, [habit('Read', [], 1), habit('Stretch', [], 2), habit('Gym', [1, 5], 3), ev('Thermo lab', '2026-12-30', 600), ev('Badminton', '2026-12-28', 1080, { repeat: { freq: 'weekly', interval: 1, days: [1, 3, 5] } }), ev('Fest', '2026-12-30', null), ev('Swim', '2026-12-31', 420),
  ['log', { date: '2026-12-29', screen: 7, water: 5 }, 'l-2026-12-29'], ['dump', { text: 'Fix cycle', today: '2026-12-29', at: 5, tag: 'life' }, 'd-fix']]);
const box = (q, id) => q.locator(`[data-block=${id}]`), text = (q, id) => box(q, id).innerText(), wake = (q) => q.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });

await step('12:39am on Wednesday is Wednesday', async () => { assert.match(await p.locator('.hello').innerText(), /WEDNESDAY 30|Wednesday 30/i); assert.doesNotMatch(await text(p, 'screen'), /\b7\b/); });
await step('next shows the sessions of the day, all-day ones too', async () => { const t = await text(p, 'now'); assert.match(t, /Thermo lab/); assert.match(t, /Badminton/); assert.match(t, /Fest/); assert.doesNotMatch(t, /Nothing/); });
await step('every habit has a tile, on its day off too', async () => { assert.equal(await p.locator('.tile').count(), 3); for (const n of [0, 1, 2]) { await p.locator('.tile').nth(n).scrollIntoViewIfNeeded(); assert.ok(await p.locator('.tile').nth(n).isVisible()); } });
await step('an unfinished "today" thing from yesterday is offered, not lost', async () => { assert.match(await text(p, 'three'), /Fix cycle/); });
await p.locator('.today').first().evaluate(() => { document.querySelector('#stage').scrollTop = 0; }); await p.screenshot({ path: `${process.env.SHOTS}/f1-today.png` });

await step('midnight passes while Pace is open: Today', async () => { await p.clock.setSystemTime(new Date('2026-12-30T23:59:50+05:30')); await p.clock.runFor(21000); assert.match(await p.locator('.hello').innerText(), /thursday 31/i); assert.match(await text(p, 'now'), /Swim/); });
await step('midnight passes on the other windows, into a new year', async () => {
  await p.evaluate(async () => (await import('/js/nav.js')).openWindow('year')); assert.match(await p.locator('#title').innerText(), /2026/);
  await p.clock.setSystemTime(new Date('2026-12-31T23:59:50+05:30')); await p.clock.runFor(21000); assert.match(await p.locator('#title').innerText(), /2027/);
  await p.evaluate(async () => (await import('/js/nav.js')).openWindow('habits')); await p.clock.setSystemTime(new Date('2027-01-01T23:59:50+05:30')); await p.clock.runFor(21000); assert.match(await p.locator('.plothead .now').innerText(), /2/);
});
await step('a phone that slept for two days is right the moment it wakes', async () => { await p.evaluate(async () => (await import('/js/nav.js')).openWindow('today')); await p.clock.setSystemTime(new Date('2027-01-04T09:00:00+05:30')); await wake(p); assert.match(await p.locator('.hello').innerText(), /monday 4/i); assert.match(await text(p, 'now'), /Badminton/); });

// the other device
const m = await device({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true }, '2027-01-04T09:00:00+05:30');
await m.getByLabel('Passphrase').fill('correct horse'); await m.keyboard.press('Enter'); await m.waitForSelector('.app'); await m.waitForFunction(() => document.querySelectorAll('.tile').length >= 2);
await step('phone: every habit too', async () => { await m.locator('.ptabs [data-part=habits]').click(); assert.equal(await m.locator('.tile:visible').count(), 3); await m.screenshot({ path: `${process.env.SHOTS}/f2-phone.png` }); });
await step('a change on the phone reaches the laptop when you look at it', async () => { await put(m, [ev('Dentist', '2027-01-04', 660)]); await wake(p); await box(p, 'now').getByText('Dentist').waitFor({ timeout: 2500 }); });
await step('and within 20 seconds if you were already looking', async () => { await put(m, [ev('Haircut', '2027-01-04', 720)]); await p.clock.runFor(20000); await box(p, 'now').getByText('Haircut').waitFor({ timeout: 2500 }); });
await step('a connection that froze does not stop syncing', async () => {
  await p.route('**/api/sync', () => {}); await p.evaluate(async () => { (await import('/js/store.js')).sync(); }); await p.waitForTimeout(150); await p.unroute('**/api/sync');
  await put(m, [ev('Call home', '2027-01-04', 780)]); await p.clock.runFor(45000); await box(p, 'now').getByText('Call home').waitFor({ timeout: 2500 });
});
await step('a wifi login page does not swallow a change', async () => {
  await p.route('**/api/sync', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Log in to the wifi</h1>' })); await put(p, [ev('Kept safe', '2027-01-04', 840)]); await p.unroute('**/api/sync');
  assert.equal(await p.evaluate(async () => (await import('/js/store.js')).unsent()), 1); await wake(p); await until(p, async () => (await import('/js/store.js')).unsent() === 0); await wake(m); await until(m, async () => (await import('/js/store.js')).get('e-Kept safe') || (await import('/js/store.js')).all('event').some((e) => e.title === 'Kept safe'));
});
await step('two copies of Pace on one device: the sleeping one catches up', async () => {
  // written behind p's back, as another copy would while p was frozen: the shared bookmark has already moved on
  await p.evaluate(async () => { const T = await import('/js/time.js'); localStorage.setItem('pace:i:e-Quiet', JSON.stringify({ id: 'e-Quiet', kind: 'event', data: { title: 'Quiet hour', date: T.today(), start: 630, dur: 30, days: 1, tag: 'life', self: false, repeat: null }, mod: Date.now(), deleted: false, dirty: false })); });
  await wake(p); await box(p, 'now').getByText('Quiet hour').waitFor({ timeout: 2500 });
});
await step('no browser errors', async () => assert.deepEqual(errors, []));
await b.close(); if (bad.length) { console.log(`${bad.length} failed`); process.exit(1); }
