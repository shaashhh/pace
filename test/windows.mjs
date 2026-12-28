// Habits, Priorities, Year, Notes, Insights, and the assistant's hands in all of them.
// Needs an empty server at PORT; STATE is its --persist-to folder.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = `http://localhost:${process.env.PORT}`, SHOTS = process.env.SHOTS, step = (t) => console.log('ok', t);
let reply = {};
const mock = createServer((q, s) => { q.resume(); q.on('end', () => { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] })); }); }).listen(9997);
const real = new Date(), at = new Date(new Date(Date.UTC(real.getFullYear(), real.getMonth(), real.getDate())).toISOString().slice(0, 10) + 'T17:35:00+05:30');
const b = await chromium.launch(), errors = [];
async function device(o) {
  const c = await b.newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-IN', ...o }), p = await c.newPage(); c.setDefaultTimeout(5000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/40[139]/.test(m.text()) && errors.push(m.text()));
  await p.clock.install({ time: at }); await p.goto(U); return p;
}
const shot = async (p, n) => { if (SHOTS) { await p.clock.runFor(1500); await p.waitForTimeout(350); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const p = await device({ viewport: { width: 1440, height: 900 } });
await p.getByLabel('Passphrase', { exact: true }).fill('correct horse'); await p.getByLabel('Passphrase again').fill('correct horse'); await p.keyboard.press('Enter'); await p.waitForSelector('.app');
const win = (pg, k) => pg.locator(`[data-window=${k}]`).click(), say = async (t) => { if (!(await p.locator('#say').isVisible())) await p.locator('.fab').click(); await p.locator('#say').fill(t); await p.locator('#say').press('Enter'); };
await win(p, 'habits'); await shot(p, 'w0-habits-empty'); await win(p, 'graph'); await shot(p, 'w0-graph-empty'); await win(p, 'insights'); await win(p, 'year'); await win(p, 'notes');

// by hand
await win(p, 'habits'); await p.getByRole('button', { name: 'New habit' }).click(); await p.getByLabel('Name').fill('Glass of water'); await p.getByLabel('How many', { exact: true }).fill('3'); await p.getByRole('button', { name: 'Save' }).click();
for (let i = 1; i <= 3; i++) { await p.locator('.habit .ringbtn').click(); await p.locator(`.habit .ringbtn[aria-label$="${i} of 3"]`).waitFor(); }
await p.locator('.habit .ringbtn.full').waitFor(); step('habit: made, counted up, done');
await p.locator('#mood button').first().click(); await p.locator('#mood [aria-pressed=true]').waitFor(); await win(p, 'year'); await p.locator('.sq.now.on').waitFor();
assert.ok([365, 366].includes(await p.locator('.sq').count())); await p.locator('.sq.now').click(); await p.getByLabel('One line about the day').fill('Started pace'); await p.getByRole('button', { name: 'So-so' }).last().click(); await p.locator('.sq[aria-label*="So-so. Started pace"]').waitFor(); step('day coloured, note kept, shows on the wall');
await win(p, 'graph'); await p.getByRole('button', { name: 'CGPA above 9' }).click(); await p.locator('.ranks button', { hasText: 'CGPA' }).click(); await p.getByRole('button', { name: 'Branch' }).click(); await p.getByLabel('Name').last().fill('Solid Mechanics'); await p.getByRole('button', { name: 'Add', exact: true }).click(); await p.locator('.kin').getByText('CGPA above 9').waitFor(); step('priority map: node, branch, link');
{ const q = () => p.evaluate(async () => (await import('/js/store.js')).all('node').find((n) => n.title.startsWith('CGPA'))); await p.clock.runFor(6000);
  const box = await p.locator('.map canvas').boundingBox(); await p.evaluate(() => 0); let found = false;
  for (let y = 60; y < box.height && !found; y += 14) for (let x = 60; x < box.width && !found; x += 14) { await p.mouse.move(box.x + x, box.y + y); if (await p.evaluate(() => document.querySelector('.map canvas').style.cursor === 'pointer')) { await p.mouse.down(); await p.mouse.move(box.x + x + 60, box.y + y + 30, { steps: 4 }); await p.mouse.up(); found = true; } }
  assert.ok(found); const n = await p.evaluate(async () => (await import('/js/store.js')).all('node').filter((x) => x.x != null).length); assert.equal(n, 1); void q; step('priority map: dragging keeps its place'); }
await win(p, 'notes'); await p.getByRole('button', { name: 'List' }).click(); await p.getByLabel('Title').fill('Exam bag'); await p.getByLabel('Item').fill('Calculator'); await p.keyboard.press('Enter'); await p.getByLabel('Item').last().fill('ID card'); await p.keyboard.press('Escape'); await p.locator('.note li').nth(1).waitFor(); await p.locator('.note .tick').first().click(); await p.getByText('1 left').waitFor(); step('list: made, saved by closing, ticked');

// through the assistant
execFileSync('npx', ['wrangler', 'd1', 'execute', 'pace-db', '--local', '--persist-to', process.env.STATE, '--command', `INSERT OR REPLACE INTO meta (k,v) VALUES ('ai','{"provider":"openai","model":"m","baseUrl":"http://localhost:9997","key":"sk-test1234"}')`], { stdio: 'pipe' });
await p.evaluate(() => localStorage.setItem('pace-ai', '1'));
const cg = await p.evaluate(async () => (await import('/js/store.js')).all('node').find((n) => n.title.startsWith('CGPA')).id);
reply = { reply: 'Three things that feed it.', actions: [{ type: 'add_node', ref: 'th', title: 'Thermodynamics', weight: 4, tag: 'study' }, { type: 'link', a: 'th', b: cg }, { type: 'add_habit', name: 'Read 10 pages', days: [], time: '21:00', target: 1, tag: 'study' }] };
await say('link thermo to my cgpa goal and make me read 10 pages every day'); await p.locator('.offer.pending').getByText('Thermodynamics and CGPA above 9').waitFor(); await shot(p, 'w0-offer'); await p.getByRole('button', { name: 'Yes, all 3' }).click();
assert.deepEqual(await p.evaluate(async () => { const s = await import('/js/store.js'); return [s.all('link').length, s.all('habit').length, s.all('node').length]; }), [2, 2, 3]); step('assistant: priority, link and habit in one go');
reply = { reply: 'Kept.', actions: [{ type: 'set_day', date: await p.evaluate(async () => (await import('/js/time.js')).feltDay()), mood: 'good', note: 'gym happened' }] }; await say('today was good, gym happened'); await p.locator('#mood [aria-label="Today was good"][aria-pressed=true]').waitFor(); step('assistant: colours the day without asking twice');

// two months of made-up life, to look at
await p.evaluate(async () => {
  const s = await import('/js/store.js'), T = await import('/js/time.js'), { markId } = await import('/js/plan.js'), t = T.feltDay(), r = (await import('/js/scene.js')).random('seed');
  const old = Date.now() - 70 * 864e5; s.all('habit').forEach((h) => s.patch(h.id, { at: old })); s.put('habit', { name: 'Walk', tag: 'body', days: [1, 3, 5], target: 1, unit: '', time: null, step: 'To the gate and back', at: old + 1 }, 'walk'); s.put('habit', { name: 'Phone away at 11', tag: 'life', days: [], target: 1, unit: '', time: 1380, step: '', at: old + 2 }, 'phone');
  for (let i = 1; i < 66; i++) { const d = T.addDays(t, -i); s.all('habit').forEach((h, k) => { if (r() < 0.82 - k * 0.13) s.put('mark', { habit: h.id, date: d, n: h.target }, markId(h.id, d)); });
    if (r() < 0.9) s.put('day', { date: d, mood: r() < 0.45 ? 'good' : r() < 0.6 ? 'ok' : 'bad', note: '' }, 'd-' + d);
    for (let k = 0; k < Math.floor(r() * 3.4); k++) { const g = [25, 40, 50][Math.floor(r() * 3)], tag = ['study', 'study', 'project', 'body', 'life'][Math.floor(r() * 5)], a = Math.round(g * (tag === 'study' ? 1.3 + r() * 0.8 : 0.8 + r() * 0.5)), h = [11, 15, 17, 21, 22, 23][Math.floor(r() * 6)], ms = new Date(`${d}T${h}:10:00`).getTime(); s.put('session', { title: 'x', tag, guess: g, actual: a, started: ms, ended: ms + a * 6e4, outcome: r() < 0.8 ? 'done' : 'stopped', date: d, eventId: null }, `s${i}-${k}`); } }
  [['Study statistics', 1050, 50, 'study', true], ['Gym', 1170, 60, 'body', false], ['Dinner with friends', 1260, 75, 'people', false], ['Lab', 660, 60, 'class', false], ['Revise units 1 and 2', 870, 40, 'study', true]].forEach(([title, start, dur, tag, self], i) => s.put('event', { title, date: t, start, dur, days: 1, tag, self, step: '', notes: '', repeat: i === 1 ? { freq: 'weekly', interval: 1, days: [1, 3, 5] } : null }, 'e' + i));
  for (let i = 1; i < 6; i++) s.put('event', { title: ['Thermo past paper', 'Solid mechanics', 'CAD project', 'Self-test: Statistics', 'Call home'][i - 1], date: T.addDays(t, i), start: 660 + i * 75, dur: 50, days: 1, tag: ['study', 'study', 'project', 'study', 'people'][i - 1], self: true, step: '', notes: '', repeat: null }, 'f' + i);
  const cg = s.all('node').find((n) => n.title.startsWith('CGPA')).id, add = (title, weight, tag, to) => { const id = s.put('node', { title, weight, tag, note: '', done: false, at: Date.now() }); if (to) s.put('link', { a: to, b: id }); return id; };
  s.patch(cg, { weight: 5, x: null, y: null }); add('Statistics', 4, 'exam', cg); const me = add('Good engineer', 5, 'project'); s.put('link', { a: me, b: cg }); const cad = add('Learn CAD', 3, 'project', me); add('Internship', 4, 'project', me); add('Portfolio', 2, 'project', cad); const fit = add('Get fit', 3, 'body'); add('Gym 3x', 2, 'body', fit); const sl = add('Sleep like a person', 4, 'life', fit); add('Phone out of the room', 3, 'life', sl); s.put('link', { a: sl, b: cg });
  s.put('note', { title: 'Laplace, the short version', body: 'L{1} = 1/s\nL{t^n} = n!/s^(n+1)\nL{e^at} = 1/(s-a)\n\nShift first, then look it up.', items: [], pinned: true, at: Date.now() }); s.put('note', { title: '', body: 'Ask Rohan about the metrology drawing sheets.', items: [], at: Date.now() - 1 }); ['Return library book', 'Call home', 'Fix cycle brakes'].forEach((x, i) => s.put('dump', { text: x, tag: 'life', at: Date.now() - i }));
  await s.sync();
});
await p.locator('.talk').getByRole('button', { name: 'Close' }).click();
for (const k of ['calendar', 'habits', 'graph', 'year', 'notes', 'insights']) { await win(p, k); if (k === 'year') await p.waitForTimeout(1100); if (k === 'graph') await p.clock.runFor(4000); await shot(p, `w1-${k}`); }
await p.locator('[data-window=calendar]').click(); await p.locator('.lantern').first().waitFor(); assert.ok(await p.locator('.lantern').count() >= 4); await p.locator('.words .primary').click(); await p.clock.runFor(90000); await shot(p, 'w1-focus'); step('lanterns and the walk');
await p.getByRole('button', { name: 'Stop here' }).click();

const m = await device({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await m.getByLabel('Passphrase').fill('correct horse'); await m.keyboard.press('Enter'); await m.waitForSelector('.lantern');
for (const k of ['calendar', 'habits', 'graph', 'year', 'notes', 'insights']) {
  await win(m, k); if (k === 'graph') await m.clock.runFor(4000); await shot(m, `w2-${k}`);
  assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#stage').scrollWidth <= document.querySelector('#stage').clientWidth + 1), `${k} is wider than the phone`);
}
step('every window fits a phone');
assert.deepEqual(errors, []); step('no browser errors');
await b.close(); mock.close();
