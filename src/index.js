import { db, Oops } from './db.js';
import * as auth from './auth.js';
import * as ai from './ai.js';
import * as push from './push.js';
import { sync } from './sync.js';

const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });

async function route(req, env, url) {
  const d = await db(env);
  const at = `${req.method} ${url.pathname}`;
  let body = {};
  if (req.method !== 'GET') {
    const origin = req.headers.get('origin');
    if (origin && new URL(origin).host !== url.host) throw new Oops(403, 'Wrong site.');
    if (!(req.headers.get('content-type') || '').includes('application/json')) throw new Oops(415, 'Expected JSON.');
    try { body = (await req.json()) ?? {}; } catch { throw new Oops(400, 'Expected JSON.'); }
  }
  switch (at) {
    case 'GET /api/status': return json(await auth.status(d, req));
    case 'POST /api/setup': return json({ ok: true }, 200, { 'set-cookie': await auth.setup(d, body, url) });
    case 'POST /api/bell/answer': await push.answerBell(d, body); return json({ ok: true });
    case 'POST /api/login': return json({ ok: true }, 200, { 'set-cookie': await auth.login(d, body, url) });
  }
  if (!(await auth.isOwner(d, req))) throw new Oops(401, 'Sign in first.', 'signed_out');
  switch (at) {
    case 'POST /api/logout': return json({ ok: true }, 200, { 'set-cookie': await auth.logout(d, req, url) });
    case 'POST /api/sync': return json(await sync(d, body));
    case 'POST /api/chat': return json(await ai.chat(d, body));
    case 'GET /api/ai': return json(await ai.getConfig(d));
    case 'POST /api/ai/trial': return json(await ai.trial(d, body));
    case 'POST /api/ai': return json(await ai.saveConfig(d, body));
    case 'GET /api/push': return json({ key: (await push.keys(d)).pub });
    case 'POST /api/push/on': await push.subscribe(d, body, url); return json({ ok: true });
    case 'POST /api/push/off': await push.unsubscribe(d, body); return json({ ok: true });
    case 'POST /api/push/test': return json(await push.test(d, body));
    case 'POST /api/push/act': await push.act(d, body); return json({ ok: true });
    case 'GET /api/push/devices': return json(await push.devices(d));
    case 'GET /api/bell': return json(await push.getBell(d));
    case 'POST /api/bell': return json(await push.setBell(d, body, url));
    case 'POST /api/bell/test': await push.testBell(d); return json({ ok: true });
    case 'GET /api/push/due': return json(await push.recent(d));
  }
  throw new Oops(404, 'Not here.');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await route(req, env, url); }
    catch (e) {
      if (e instanceof Oops) return json({ error: e.message, code: e.code }, e.status);
      console.error(e);
      return json({ error: 'Something broke on the server.' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(db(env).then((d) => push.tick(d, event.scheduledTime)));
  },
};
