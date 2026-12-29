// The device keeps everything locally and works offline. Changes are sent to the
// server when it can be reached, and changes from other devices are pulled in.
const PRE = 'pace:';
const items = new Map();
const watchers = new Set();
let edits = 0;
/** Goes up with every change, for things worth remembering between changes. */
export const version = () => edits;
let timer, busy = false, again = false;
export const net = { state: 'ok' }; // ok | offline | signed-out

for (let i = 0; i < localStorage.length; i++) {
  const k = localStorage.key(i);
  if (!k.startsWith(PRE + 'i:')) continue;
  try { const r = JSON.parse(localStorage.getItem(k)); items.set(r.id, r); } catch { /* skip a damaged row */ }
}

export const newId = () => crypto.randomUUID().slice(0, 18).replace(/-/g, '');
export const watch = (fn) => watchers.add(fn);
let queued = false;
function changed() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; watchers.forEach((f) => f()); });
}

function save(r) {
  items.set(r.id, r); edits++;
  try { localStorage.setItem(PRE + 'i:' + r.id, JSON.stringify(r)); } catch { net.full = true; }
}

export function all(kind) {
  const out = [];
  for (const r of items.values()) if (r.kind === kind && !r.deleted) out.push({ ...r.data, id: r.id });
  return out;
}
export const get = (id) => { const r = items.get(id); return r && !r.deleted ? { ...r.data, id } : null; };
export const unsent = () => [...items.values()].filter((r) => r.dirty).length;

/* ---------- writing, with undo ---------- */
let log = null;
function write(id, kind, data, deleted = false) {
  const old = items.get(id);
  log?.push([id, kind, old ? { data: old.data, deleted: old.deleted } : { data: {}, deleted: true }]);
  save({ id, kind, data, deleted, mod: Math.max(Date.now(), (old?.mod ?? 0) + 1), dirty: true });
  changed();
  clearTimeout(timer);
  timer = setTimeout(sync, 500);
  return id;
}
export function put(kind, data, id = newId()) { const { id: _, ...rest } = data; return write(id, kind, rest); }
export function patch(id, set) { const r = items.get(id); if (r && !r.deleted) write(id, r.kind, { ...r.data, ...set }); }
export function remove(id) { const r = items.get(id); if (r && !r.deleted) write(id, r.kind, r.data, true); }

/** Runs fn and returns a function that puts everything back. */
export function undoable(fn) {
  log = [];
  try { fn(); } finally { var steps = log; log = null; }
  let used = false;
  const back = () => { if (used) return false; used = true; for (const [id, kind, was] of steps.reverse()) write(id, kind, was.data, was.deleted); return true; };
  if (steps.length) { past.push(back); if (past.length > 60) past.shift(); }
  return back;
}
/** Ctrl+Z: takes back the last thing that was not already taken back. */
const past = [];
export function undoLast() { while (past.length) if (past.pop()()) return true; return false; }

/* ---------- server ---------- */
export async function api(path, body, signal) {
  let res;
  try {
    res = await fetch('/api/' + path, body === undefined ? { signal } : { signal, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw Object.assign(new Error("You're offline."), { code: 'offline' }); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || 'Something went wrong.'), { code: out.code, status: res.status });
  return out;
}

function setNet(s) { if (net.state !== s) { net.state = s; changed(); } }

let stop = null, began = 0, flight = null;
/** Resolves when everything known at the time of the call has been exchanged, or could not be. */
export function sync() {
  if (busy) {
    again = true;
    if (Date.now() - began > 25000) stop?.abort(); // a connection that froze (phone asleep, train tunnel) must not block the next try
    return flight;
  }
  return flight = exchange().then(() => { if (again) { again = false; return sync(); } });
}
async function exchange() {
  busy = true; began = Date.now();
  const mine_ = stop = new AbortController(), late = setTimeout(() => mine_.abort(), 30000);
  try {
    const mine = [...items.values()].filter((r) => r.dirty);
    const batch = mine.slice(0, 200);
    const out = await api('sync', { since: Number(localStorage.getItem(PRE + 'rev')) || 0, changes: batch.map(({ id, kind, data, mod, deleted }) => ({ id, kind, data, mod, deleted })) }, mine_.signal);
    if (!Array.isArray(out.changes)) throw new Error('Not from Pace.'); // a wifi login page, or an answer cut short: nothing counts as sent
    for (const b of batch) { const r = items.get(b.id); if (r.mod === b.mod) save({ ...r, dirty: false }); }
    let moved = false;
    for (const c of out.changes) {
      const r = items.get(c.id);
      if (r && r.mod >= c.mod) continue;
      save({ ...c, dirty: false });
      moved = true;
    }
    if (!net.full) localStorage.setItem(PRE + 'rev', out.rev); // what could not be stored must be fetched again
    setNet('ok');
    if (moved) changed();
    if (mine.length > batch.length) again = true;
  } catch (e) {
    setNet(e.code === 'signed_out' ? 'signed-out' : 'offline');
    if (!mine_.signal.aborted) again = false;
  } finally { clearTimeout(late); busy = false; }
}

/** Another copy of Pace on this device writes to the same store. A copy that was asleep never heard about it. */
function catchUp() {
  let moved = false;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k.startsWith(PRE + 'i:')) continue;
    try { const r = JSON.parse(localStorage.getItem(k)); if ((items.get(r.id)?.mod ?? 0) < r.mod) { items.set(r.id, r); edits++; moved = true; } } catch { /* skip a damaged row */ }
  }
  if (moved) changed();
}
/** Somebody is looking again: everything on screen has to be true now. */
export function wakeSync() { if (document.hidden) return; catchUp(); return sync(); }

export function forget() {
  Object.keys(localStorage).filter((k) => k.startsWith(PRE)).forEach((k) => localStorage.removeItem(k));
  items.clear(); edits++;
}

export function startSync() {
  addEventListener('online', sync);
  setInterval(() => { if (!document.hidden) sync(); }, 15000);
  addEventListener('storage', (e) => { // another tab of Pace on this device
    if (!e.key?.startsWith(PRE + 'i:') || !e.newValue) return;
    const r = JSON.parse(e.newValue);
    if ((items.get(r.id)?.mod ?? 0) <= r.mod) { items.set(r.id, r); edits++; changed(); }
  });
  return sync();
}

/* ---------- settings ---------- */
const DEFAULTS = { dayStart: 9 * 60, dayEnd: 23 * 60, weekStart: 1, nudges: true };
export const settings = () => ({ ...DEFAULTS, ...get('settings') });
export const setSettings = (set) => { const { id, ...s } = { ...get('settings'), ...set }; put('settings', s, 'settings'); };
