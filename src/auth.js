// One owner, one passphrase. The browser stretches the passphrase (PBKDF2) before
// sending it, so the passphrase itself never leaves the device.
import { getMeta, setMeta, Oops } from './db.js';

const YEAR = 31536000;
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const same = (a, b) => {
  let x = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length);
  return x === 0;
};
const tokenOf = (req) => /(?:^|;\s*)pace=([a-f0-9]{64})/.exec(req.headers.get('cookie') || '')?.[1];

async function open(d, url) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await d.prepare('INSERT INTO logins (token, created) VALUES (?, ?)').bind(await sha(token), Date.now()).run();
  return cookie(token, YEAR, url);
}
const cookie = (v, age, url) => `pace=${v}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict${url.protocol === 'https:' ? '; Secure' : ''}`;

export async function isOwner(d, req) {
  const token = tokenOf(req);
  if (!token) return false;
  return Boolean(await d.prepare('SELECT 1 FROM logins WHERE token = ? AND created > ?').bind(await sha(token), Date.now() - YEAR * 1000).first());
}

export async function status(d, req) {
  const lock = await getMeta(d, 'lock');
  return { setup: !lock, salt: lock?.salt ?? null, owner: await isOwner(d, req) };
}

const isHex = (s, n) => typeof s === 'string' && s.length === n && /^[a-f0-9]+$/.test(s);

export async function setup(d, { salt, proof }, url) {
  if (!isHex(salt, 32) || !isHex(proof, 64)) throw new Oops(400, 'That passphrase could not be read.');
  // INSERT OR IGNORE: only the very first person to arrive can claim this copy.
  const r = await d.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('lock', ?)").bind(JSON.stringify({ salt, hash: await sha(proof) })).run();
  if (!r.meta.changes) throw new Oops(409, 'This Pace already has an owner. Sign in instead.');
  return open(d, url);
}

export async function login(d, { proof }, url) {
  const lock = await getMeta(d, 'lock');
  if (!lock) throw new Oops(409, 'Set a passphrase first.');
  const tries = (await getMeta(d, 'tries')) ?? { n: 0, at: 0 };
  const fresh = Date.now() - tries.at > 15 * 60000;
  if (!fresh && tries.n >= 10) throw new Oops(429, 'Too many wrong tries. Wait 15 minutes.');
  if (!isHex(proof, 64) || !same(await sha(proof), lock.hash)) {
    await setMeta(d, 'tries', { n: fresh ? 1 : tries.n + 1, at: Date.now() });
    throw new Oops(403, 'Wrong passphrase.');
  }
  await setMeta(d, 'tries', { n: 0, at: 0 });
  return open(d, url);
}

export async function logout(d, req, url) {
  const token = tokenOf(req);
  if (token) await d.prepare('DELETE FROM logins WHERE token = ?').bind(await sha(token)).run();
  return cookie('', 0, url);
}
