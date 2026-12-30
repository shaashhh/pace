// Lets Pace open with no internet and receive nudges when it is closed.
// VERSION is a fingerprint of every file below. `npm run stamp` refreshes it, and a
// test fails if it is stale: without a new one, devices keep the old Pace.
const VERSION = 'e0014bc128';
const CACHE = `pace-${VERSION}`;
const SHELL = ['/', '/app.css', '/manifest.webmanifest', '/fonts/instrument-sans.woff2', '/fonts/doto.woff2', '/fonts/fraunces.woff2', '/fonts/fraunces-italic.woff2', '/icons/icon.svg', '/icons/icon-192.png', '/icons/badge.png',
  ...['actions', 'alarms', 'blocks', 'calendar', 'charts', 'colors', 'event', 'focus', 'gate', 'goals', 'graph', 'habits', 'hands', 'home', 'ics', 'insights', 'main', 'mini', 'nav', 'notes', 'nudge', 'parse', 'peak', 'plan', 'push', 'quotes', 'reminders', 'ring', 'scene', 'series', 'settings', 'store', 'tags', 'talk', 'tasks', 'time', 'today', 'todo', 'trial', 'ui', 'widgets', 'year'].map((n) => `/js/${n}.js`)];

// All files arrive together or not at all, so versions never mix.
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/__')) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request.mode === 'navigate' ? '/' : e.request)).then((hit) => hit || fetch(e.request)));
});

/* ---------- notifications ---------- */
const show = (n) => self.registration.showNotification(n.title, {
  body: n.body, tag: n.tag ?? n.key, renotify: true, data: n, icon: '/icons/icon-192.png', badge: '/icons/badge.png', timestamp: Date.now(),
  requireInteraction: n.kind === 'start' || Boolean(n.loud), vibrate: n.loud ? [500, 200, 500, 200, 500, 200, 900] : n.kind === 'start' ? [180, 90, 180] : [120],
  // There is no snooze here, and that is the whole idea.
  actions: { start: [{ action: 'start', title: 'Start' }, { action: 'move', title: 'Move it' }], day: [{ action: 'good', title: 'Good' }, { action: 'bad', title: 'Rough' }], habit: [{ action: 'done', title: 'Done' }], todo: n.todo ? [{ action: 'done', title: 'Done' }, { action: 'later', title: 'Tomorrow' }] : [] }[n.kind] ?? [],
});
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let n = null;
    try { n = e.data?.json(); } catch { /* not ours */ }
    if (n?.title) return show(n);
    // An empty knock, from before this device sent its keys: fetch the words.
    let list = [];
    try { const r = await fetch('/api/push/due'); if (r.ok) list = await r.json(); } catch { /* offline */ }
    const up = new Set((await self.registration.getNotifications()).map((x) => x.data?.key)), fresh = list.filter((x) => !up.has(x.key));
    for (const x of fresh.length ? fresh : list.length ? list.slice(0, 1) : [{ key: 'plain', kind: 'plain', title: 'Pace', body: 'Something is starting.' }]) await show(x);
  })());
});
/** Browsers change a device's address now and then. Hand the new one over, or it goes quiet without a word. */
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil((async () => {
    const { key } = await (await fetch('/api/push')).json(), s = e.newSubscription ?? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), j = s.toJSON();
    await fetch('/api/push/on', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, old: e.oldSubscription?.endpoint, name: 'This device' }) });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const n = e.notification.data ?? {}, go = { alarm: n.alarm ?? null, event: n.event ?? null, todo: n.todo ?? null, date: n.date ?? null, kind: n.kind, action: e.action || 'open' };
  e.waitUntil((async () => {
    const [w] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Done, Tomorrow, Good and Rough need no window: press and carry on.
    if (['done', 'later', 'good', 'bad'].includes(e.action)) {
      const r = await fetch('/api/push/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: n.key, act: e.action }) }).catch(() => null);
      if (r?.ok) return w?.postMessage({ changed: true });
    }
    if (w) { w.postMessage({ go }); await w.focus().catch(() => {}); }
    else await self.clients.openWindow('/#go=' + encodeURIComponent(JSON.stringify(go)));
  })());
});
