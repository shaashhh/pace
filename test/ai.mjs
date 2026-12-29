// Several AIs behind Pace: order, falling back, who answered, and "Test my AI". Needs PORT, STATE, SHOTS.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = `http://localhost:${process.env.PORT}`, step = (t) => console.log('ok', t), log = [];
const swim = { type: 'add_event', title: 'Swimming', date: '2026-12-30', start: '6pm', end: '19:00:00', tag: 'body', repeat: { freq: 'weekly', weekdays: ['mon', 'wed', 'fri'], until: null } };
let one = () => ({ reply: 'From one.', actions: [swim] }), two = () => ({ reply: 'From two.', actions: [swim] });
const mock = (port, name, say) => createServer((q, s) => { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', () => { const b = JSON.parse(t); log.push(`${name}:${b.model}`); const r = say()(b); s.writeHead(r.status ?? 200, { 'content-type': 'application/json' }); s.end(JSON.stringify(r.status ? { error: { message: 'Rate limit reached: requests per minute' } } : { choices: [{ message: { content: JSON.stringify(r) } }] })); }); }).listen(port);
const servers = [mock(9996, 'one', () => one), mock(9995, 'two', () => two)];
const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage(), errors = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/status of|Failed to load/.test(m.text())) errors.push(m.text()); }); p.setDefaultTimeout(6000);
await p.goto(U); await p.getByLabel('Passphrase', { exact: true }).fill('correct horse'); await p.getByLabel('Passphrase again').fill('correct horse'); await p.keyboard.press('Enter'); await p.waitForSelector('.app');
const say = async (t) => { await p.locator('#say').fill(t); await p.keyboard.press('Enter'); }, last = () => p.locator('.msg.pace').last(), openTalk = () => p.evaluate(async () => (await import('/js/nav.js')).openWindow('talk'));

// no AI at all: the backup reader
await openTalk(); await say('gym on tuesdays and thursdays 7 to 8 pm every week forever'); await last().waitFor(); assert.match(await last().innerText(), /Gym[^]*Tue, Thu/); assert.match(await last().locator('.by').textContent(), /Backup reader/);
await say('gym 3 times a week at 6pm'); await last().getByText(/haven't guessed/).waitFor(); assert.equal(await p.locator('.offer.pending').count(), 0);
await say('please move gym to 8'); await last().getByText(/only add things/).waitFor(); step('backup reader: reads several days, refuses to guess');

// an old single AI is carried over, a second is added behind it
const ai = (port, id, model) => ({ id, provider: 'openai', model, baseUrl: `http://localhost:${port}`, key: `sk-secret${port}` });
const sql = (q) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'pace-db', '--local', '--persist-to', process.env.STATE, '--command', q], { stdio: 'pipe' });
const { id: _, ...old } = ai(9996, '', 'big, small'); sql(`INSERT OR REPLACE INTO meta (k,v) VALUES ('ai','${JSON.stringify(old)}')`);
let c = await p.evaluate(async () => (await import('/js/store.js')).api('ai')); assert.deepEqual([c.connected, c.list.length, c.list[0].using], [true, 1, ['big', 'small']]); assert.ok(!JSON.stringify(c).includes('sk-secret'), 'keys never come back');
sql(`INSERT OR REPLACE INTO meta (k,v) VALUES ('ais','${JSON.stringify([ai(9996, 'a', 'big, small'), ai(9995, 'b', 'other')])}')`);
await p.reload(); await p.waitForFunction(() => localStorage.getItem('pace-ai') === '1'); await openTalk(); log.length = 0;
await say('swimming mon wed fri 6-7pm forever'); await last().getByText('From one.').waitFor(); assert.deepEqual(log, ['one:big']);
one = () => ({ status: 429 }); log.length = 0; await say('again'); await last().getByText('From two.').waitFor(); assert.deepEqual(log, ['one:big', 'one:small', 'two:other']);
log.length = 0; await say('and again'); await p.waitForFunction(() => document.querySelectorAll('.msg.pace').length >= 6 && !document.querySelector('.walk')); assert.deepEqual(log, ['two:other'], 'one at its limit is left alone'); step('two AIs: the second steps in, and the first is left to rest');
two = () => ({ status: 503 }); await say('chess friday 5pm'); await last().getByText(/hit its limit.*overloaded.*I read it as this/).waitFor(); await p.screenshot({ path: `${process.env.SHOTS}/a1-talk.png` }); step('both down: says why, and the backup reader takes over');

// settings: order, test, change, remove
await p.evaluate(async () => (await import('/js/settings.js')).openSettings()); const li = p.locator('.ais > li'); await li.nth(1).waitFor();
two = (q) => { const t = q.messages.at(-1).content; return { reply: 'ok', actions: [t.includes('swimming') && swim, t.includes('skip gym') && { type: 'remove_event', id: 'gym1', on: '2027-01-01' }].filter(Boolean) }; };
log.length = 0; await li.nth(1).getByRole('button', { name: 'Test my AI' }).click(); await li.nth(1).getByText('2 of 18 right').waitFor(); assert.equal(log.length, 3); assert.equal(await li.nth(1).locator('.score li').count(), 16);
await li.nth(1).scrollIntoViewIfNeeded(); await p.screenshot({ path: `${process.env.SHOTS}/a2-settings.png` }); step('test my AI: a score, and what it got wrong');
await li.nth(1).getByRole('button', { name: 'Ask first' }).click(); await p.getByText(/goes first/).waitFor(); c = await p.evaluate(async () => (await import('/js/store.js')).api('ai')); assert.deepEqual(c.list.map((x) => x.id), ['b', 'a']);
await p.getByRole('button', { name: 'Add another AI' }).click(); assert.equal(await p.getByLabel('Model', { exact: true }).inputValue(), 'openai/gpt-oss-120b, qwen/qwen3.8-27b'); await p.screenshot({ path: `${process.env.SHOTS}/a3-add.png` });
await p.getByRole('button', { name: 'Connect' }).click(); await p.getByText('Paste an API key first.').waitFor(); await p.getByRole('button', { name: 'Back' }).click();
await li.nth(1).getByRole('button', { name: 'Change' }).click(); await p.getByLabel('Address').fill('https://elsewhere.invalid/v1'); await p.getByRole('button', { name: 'Connect' }).click(); await p.getByText('Paste an API key first.').waitFor(); await p.getByRole('button', { name: 'Back' }).click(); // a key never follows a new address
await li.nth(1).getByRole('button', { name: 'Remove' }).click(); await p.waitForFunction(() => document.querySelectorAll('.ais > li').length === 1); await li.first().getByRole('button', { name: 'Remove' }).click(); await p.getByRole('button', { name: 'Connect' }).waitFor();
assert.deepEqual(await p.evaluate(async () => (await import('/js/store.js')).api('ai')), { connected: false, list: [] }); step('order, change, remove');
assert.deepEqual(errors, []); step('no browser errors'); await b.close(); servers.forEach((s) => s.close());
