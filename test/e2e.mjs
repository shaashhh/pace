// Drives the real app in a real browser. Needs `npm run dev` running with an empty
// local database, and a stand-in AI on port 9999 (started here).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
/** Playwright's own waitForFunction does not wait for an async answer. */
const until = async (page, fn) => { for (let i = 0; i < 50; i++) { if (await page.evaluate(fn)) return; await page.waitForTimeout(100); } throw new Error(`never happened: ${fn}`); };
const URL_ = 'http://localhost:8787', SHOTS = process.env.SHOTS, EXAMS = process.env.EXAMS;
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
const step = (t) => console.log('ok', t);

let reply = () => ({}), seen = [];
const mock = createServer((q, s) => { let b = ''; q.on('data', (x) => (b += x)); q.on('end', () => {
  const body = b ? JSON.parse(b) : {}; seen.push(body);
  const r = reply(body); s.writeHead(r.status ?? 200, { 'content-type': 'application/json' });
  s.end(JSON.stringify(r.status ? { error: { message: 'quota' } } : { choices: [{ message: { content: typeof r === 'string' ? r : JSON.stringify(r) } }] })); }); }).listen(9999);

const real = new Date(), day = (n = 0) => new Date(Date.UTC(real.getFullYear(), real.getMonth(), real.getDate() + n)).toISOString().slice(0, 10);
const at = new Date(`${day()}T15:20:00+05:30`);
const b = await chromium.launch();
const errors = [];
async function device(opts) {
  const c = await b.newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-IN', ...opts }), p = await c.newPage(); c.setDefaultTimeout(5000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/40[139]|502|ERR_INTERNET/.test(m.text()) && errors.push(m.text()));
  await p.clock.install({ time: at }); await p.goto(URL_); return p;
}
const p = await device({ viewport: { width: 1440, height: 900 } });
await p.waitForSelector('.gate'); await shot(p, '01-gate');
await p.getByLabel('Passphrase', { exact: true }).fill('correct horse'); await p.getByLabel('Passphrase again').fill('correct horse'); await p.keyboard.press('Enter');
await p.waitForSelector('.app'); await p.locator('[data-window=calendar]').click(); step('claimed with a passphrase');

const say = async (pg, t) => { if (!(await pg.locator('#say').isVisible())) await pg.locator('.fab').click(); await pg.locator('#say').fill(t); await pg.locator('#say').press('Enter'); };
await say(p, 'have yoga from 4-5pm every tuesday for 5 weeks, team meet at 8 pm tomorrow');
await p.waitForSelector('.offer.pending'); assert.equal(await p.locator('.offer.pending .item').count(), 2);
await p.getByRole('button', { name: 'Yes, all 2' }).click(); await p.waitForSelector('.toast'); step('plain sentences work with no AI');
await say(p, 'buy graph sheets'); await p.locator('[data-window=notes]').click(); await p.locator('.dumpcol .todo', { hasText: 'Buy graph sheets' }).waitFor(); await p.locator('[data-window=calendar]').click(); step('dump keeps a loose thought');

if (EXAMS) {
  await p.getByRole('button', { name: 'Settings' }).first().click(); await p.getByLabel('API key').fill('abc');
  assert.deepEqual(await p.getByLabel('API key').evaluate((e) => [e.type, getComputedStyle(e).webkitTextSecurity]), ['text', 'disc'], 'key box is hidden but is not a password box');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Load a file' }).click()]);
  await fc.setFiles(EXAMS); await p.getByText('Loaded.').waitFor(); step('exam file loads');
}

// drag to make a block that covers now
await p.locator('[data-mode=day]').click(); await p.locator('.nav .today').click();
const drag = async (from, to) => {
  const box = await p.locator('.col.today').boundingBox(); const y = (h) => box.y + h * 52;
  await p.mouse.move(box.x + 300, y(from)); await p.mouse.down(); await p.mouse.move(box.x + 300, y(to) - 8, { steps: 6 }); await p.mouse.move(box.x + 300, y(to)); await p.mouse.up();
};
await drag(15.1, 16);
await p.getByLabel('Title').fill('Study thermo unit 3'); assert.equal(await p.locator('[data-tag=study]').getAttribute('aria-checked'), 'true');
await p.getByRole('button', { name: 'More options' }).click(); assert.equal(await p.getByLabel('Title').inputValue(), 'Study thermo unit 3'); await p.getByLabel('First step').fill('Open the thermo PDF. Just open it.'); await shot(p, '02-edit');
await p.getByRole('button', { name: 'Save' }).click();
await p.locator('.block.lit').waitFor(); assert.match(await p.locator('.block.lit small').textContent(), /3–4pm/); step('drag to create, current block is lit');
await drag(18, 19); await p.getByLabel('Title').fill('Gym'); assert.equal(await p.locator('[data-tag=body]').getAttribute('aria-checked'), 'true'); await p.getByRole('button', { name: 'Save' }).click();
{ // drag it an hour later, then undo
  const g = await p.locator('.block', { hasText: 'Gym' }).boundingBox();
  await p.mouse.move(g.x + 60, g.y + 12); await p.mouse.down(); await p.mouse.move(g.x + 60, g.y + 40, { steps: 4 }); await p.mouse.move(g.x + 60, g.y + 64); await p.mouse.up();
  await p.locator('.block', { hasText: 'Gym' }).getByText('7–8pm').waitFor(); await p.getByRole('button', { name: 'Undo' }).click(); await p.locator('.block', { hasText: 'Gym' }).getByText('6–7pm').waitFor(); step('drag to move, undo');
}

// a repeating event: change one day only
await p.evaluate(async (d) => { const s = await import('/js/store.js'); s.put('event', { title: 'Lab', date: d, start: 660, dur: 60, days: 1, tag: 'class', self: false, repeat: { freq: 'daily', interval: 1 } }, 'lab'); }, day());
await p.locator('.block', { hasText: 'Lab' }).click(); await p.getByRole('button', { name: 'Edit' }).click(); await p.getByLabel('Title').fill('Lab moved'); await p.getByRole('button', { name: 'Save' }).click();
await p.locator('.block', { hasText: 'Lab moved' }).waitFor(); await p.keyboard.press('ArrowRight'); await p.locator('.block', { hasText: /^Lab11/ }).waitFor();
await p.locator('.block', { hasText: /^Lab11/ }).click(); await p.getByRole('button', { name: 'Delete' }).click(); await p.getByRole('button', { name: 'This and later' }).click();
assert.equal(await p.locator('.block', { hasText: 'Lab' }).count(), 0); await p.keyboard.press('t'); step('repeats: just this one, this and later');

// focus
await p.locator('.words .primary').click(); await p.waitForSelector('.focus'); await p.clock.runFor(61000);
assert.match(await p.locator('.clock').textContent(), /^[34]:\d\d$/); await shot(p, '03-focus');
await p.clock.runFor(240000); await p.getByText("That's five.").waitFor(); await shot(p, '04-five'); await p.getByRole('button', { name: 'Keep going' }).click();
await p.clock.runFor(300000); await p.getByRole('button', { name: 'Done' }).click(); await p.getByLabel(/What would you tell a friend/).fill('Entropy only goes up'); await p.keyboard.press('Enter'); await p.getByText('I will ask you again tomorrow').waitFor(); assert.equal(await p.evaluate(async () => (await import('/js/store.js')).all('learn')[0].text), 'Entropy only goes up'); step('start, five minutes, keep going, done, what did you learn');

// a real assistant, via the stand-in
execFileSync('npx', ['wrangler', 'd1', 'execute', 'pace-db', '--local', '--command', `INSERT OR REPLACE INTO meta (k,v) VALUES ('ai','{"provider":"openai","model":"m","baseUrl":"http://localhost:9999","key":"sk-test1234"}')`], { stdio: 'pipe' });
await p.reload(); await p.waitForSelector('.app'); await p.waitForFunction(() => localStorage.getItem('pace-ai') === '1');
let n = 0;
reply = (body) => { // first answer has a bad date, second is fixed
  if (n++ === 0) return { reply: 'x', actions: [{ type: 'add_event', title: 'Study solid mechanics', date: '2027-02-31' }] };
  const gym = /^(\w+) \| .* \| Gym \|/m.exec(body.messages[0].content)[1];
  return '```json\n' + JSON.stringify({ reply: 'Gym moved to 8. Forty minutes of solid mechanics fits before it.', actions: [{ type: 'change_event', id: gym, on: null, set: { start: '20:00', end: '21:00' } }, { type: 'add_event', title: 'Study solid mechanics', date: day(), start: '18:00', end: '18:40', tag: 'study', self_start: true, first_step: 'Find the unit 1 notes.' }] }) + '\n```';
};
await say(p, 'push gym to 8 and fit some solid mech in'); await p.waitForSelector('.offer.pending'); assert.equal(n, 2);
assert.equal(await p.locator('.block.ghost').count(), 2); await shot(p, '05-proposal');
await p.locator('.offer.pending').getByRole('button', { name: 'Yes, all 2' }).click(); await p.locator('.block', { hasText: 'Gym' }).getByText('8–9pm').waitFor(); step('assistant: bad answer retried, preview, confirm');
reply = () => ({ status: 429 }); await say(p, 'dentist friday 5pm'); await p.getByText(/hit its limit/).last().waitFor(); await p.waitForSelector('.offer.pending'); await p.locator('.offer.pending').getByRole('button', { name: 'No' }).click(); step('AI limit reached: falls back to the built-in reader');
assert.ok(!(await (await p.request.get(URL_ + '/api/ai')).text()).includes('sk-test'), 'key must never come back');

if (EXAMS) { // exam run-up
  await p.evaluate(async () => (await import('/js/calendar.js')).go('2027-01-19', 'week')); await p.locator('.block', { hasText: 'Solid Mechanics' }).last().click();
  await shot(p, '06-exam'); await p.getByRole('button', { name: 'Plan the run-up' }).click(); await p.waitForSelector('.offer.pending'); await shot(p, '07-runup'); await p.locator('.offer.pending .primary').click(); step('exam run-up planned');
}
await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.evaluate(async () => (await import('/js/calendar.js')).go((await import('/js/time.js')).today(), 'week')); await p.clock.runFor(10000); await shot(p, '08-week');
await p.evaluate(async () => (await import('/js/calendar.js')).go('2027-01-15', 'month')); await shot(p, '09-month');

// the phone: same data, wrong passphrase refused, edits travel, offline works
const m = await device({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await m.getByLabel('Passphrase').fill('wrong one here'); await m.keyboard.press('Enter'); await m.getByText('Wrong passphrase.').waitFor();
await m.getByLabel('Passphrase').fill('correct horse'); await m.keyboard.press('Enter'); await m.waitForSelector('.app'); await m.locator('[data-window=calendar]').first().click(); await m.locator('.block', { hasText: 'Gym' }).waitFor(); step('phone sees the same plan'); await shot(m, '10-phone-day');
await m.locator('.talkdot').click(); await m.waitForTimeout(400); await shot(m, '11-phone-talk'); await m.locator('[data-window=calendar]').first().click();
await m.locator('.block', { hasText: 'Gym' }).tap(); await m.waitForTimeout(400); await shot(m, '12-phone-event'); await m.getByRole('button', { name: 'Move it' }).click(); await m.waitForTimeout(400); await shot(m, '13-phone-move'); await m.locator('.slots button').first().click();
await m.clock.runFor(3000); await m.waitForTimeout(500);
await p.evaluate(async () => { const s = await import('/js/store.js'); await s.sync(); (await import('/js/calendar.js')).go((await import('/js/time.js')).today(), 'week'); });
assert.equal(await p.locator('.block', { hasText: 'Gym' }).getByText('8–9pm').count(), 0); step('a move on the phone reaches the laptop');
await m.locator('[data-mode=month]').click(); await shot(m, '14-phone-month'); await m.locator('[data-mode=three]').click(); await shot(m, '15-phone-3day');
await until(m, async () => Boolean(await caches.match('/js/year.js')));
await m.context().setOffline(true); await m.reload(); await m.waitForSelector('.app'); await m.evaluate(async () => (await import('/js/store.js')).put('dump', { text: 'offline thought', at: Date.now() }, 'offthought')); await m.context().setOffline(false);
await m.evaluate(async () => (await import('/js/store.js')).sync()); await p.evaluate(async () => (await import('/js/store.js')).sync()); assert.equal(await p.evaluate(async () => (await import('/js/store.js')).get('offthought')?.text), 'offline thought'); step('works offline, syncs after');

const anon = await b.newContext(); assert.equal((await anon.request.post(URL_ + '/api/sync', { data: {} })).status(), 401); assert.equal((await anon.request.post(URL_ + '/api/setup', { data: { salt: 'a'.repeat(32), proof: 'b'.repeat(64) } })).status(), 409);
assert.equal((await p.request.post(URL_ + '/api/sync', { data: {}, headers: { origin: 'https://evil.example' } })).status(), 403); step('strangers are kept out');
assert.deepEqual(errors, []); step('no browser errors');
await b.close(); mock.close();
