// Lets Pace open with no internet and receive nudges when it is closed.
// VERSION is a fingerprint of every file below. `npm run stamp` refreshes it, and a
// test fails if it is stale: without a new one, devices keep the old Pace.
const VERSION = '7c4abb906f';
const CACHE = `pace-${VERSION}`;
const SHELL = ['/', '/app.css', '/manifest.webmanifest', '/fonts/instrument-sans.woff2', '/fonts/doto.woff2', '/fonts/fraunces.woff2', '/fonts/fraunces-italic.woff2', '/icons/icon.svg', '/icons/icon-192.png', '/icons/badge.png',
  ...['actions', 'alarms', 'blocks', 'calendar', 'charts', 'colors', 'event', 'focus', 'gate', 'goals', 'graph', 'habits', 'hands', 'home', 'ics', 'insights', 'main', 'mini', 'nav', 'notes', 'nudge', 'parse', 'peak', 'plan', 'quotes', 'ring', 'scene', 'series', 'settings', 'store', 'tags', 'talk', 'tasks', 'time', 'today', 'todo', 'trial', 'ui', 'widgets', 'year'].map((n) => `/js/${n}.js`)];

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

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let list = [];
    try { const r = await fetch('/api/push/due'); if (r.ok) list = await r.json(); } catch { /* offline */ }
    if (!list.length) list = [{ key: 'plain', kind: 'plain', title: 'Pace', body: 'Something is starting.' }];
    const up = new Set((await self.registration.getNotifications()).map((n) => n.tag));
    const fresh = list.filter((n) => !up.has(n.key));
    for (const n of fresh.length ? fresh : list.slice(0, 1)) {
      await self.registration.showNotification(n.title, {
        body: n.body, tag: n.key, data: n, icon: '/icons/icon-192.png', badge: '/icons/badge.png',
        requireInteraction: n.kind === 'start' || Boolean(n.loud), ...(n.loud ? { vibrate: [500, 200, 500, 200, 500, 200, 900], renotify: true } : {}),
        // There is no snooze here, and that is the whole idea.
        actions: { start: [{ action: 'start', title: 'Start' }, { action: 'move', title: 'Move it' }], day: [{ action: 'good', title: 'Good' }, { action: 'bad', title: 'Rough' }] }[n.kind] ?? [],
      });
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const n = e.notification.data ?? {};
  const go = { alarm: n.alarm ?? null, event: n.event ?? null, date: n.date ?? null, kind: n.kind, action: e.action || 'open' };
  e.waitUntil((async () => {
    const [w] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (w) { await w.focus(); w.postMessage({ go }); }
    else await self.clients.openWindow('/#go=' + encodeURIComponent(JSON.stringify(go)));
  })());
});
