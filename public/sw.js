// Lets Pace open with no internet and receive nudges when it is closed.
const CACHE = 'pace-v2';
const SHELL = ['/', '/app.css', '/manifest.webmanifest', '/fonts/instrument-sans.woff2', '/fonts/doto.woff2', '/icons/icon.svg', '/icons/icon-192.png',
  ...['main', 'store', 'time', 'tags', 'plan', 'ui', 'parse', 'actions', 'calendar', 'event', 'talk', 'focus', 'settings', 'nudge', 'gate'].map((n) => `/js/${n}.js`)];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Newest version first; the saved copy only when the network fails or is very slow.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(e.request).then((r) => { if (r.ok && !r.redirected) cache.put(key, r.clone()); return r; });
    const slow = new Promise((ok) => setTimeout(ok, 2500)).then(() => cache.match(key));
    try { return (await Promise.race([net, slow])) || (await net); }
    catch { return (await cache.match(key)) || Response.error(); }
  })());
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
        requireInteraction: n.kind === 'start',
        // There is no snooze here, and that is the whole idea.
        actions: n.kind === 'start' ? [{ action: 'start', title: 'Start' }, { action: 'move', title: 'Move it' }] : [],
      });
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const n = e.notification.data ?? {};
  const go = { event: n.event ?? null, date: n.date ?? null, kind: n.kind, action: e.action || 'open' };
  e.waitUntil((async () => {
    const [w] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (w) { await w.focus(); w.postMessage({ go }); }
    else await self.clients.openWindow('/#go=' + encodeURIComponent(JSON.stringify(go)));
  })());
});
