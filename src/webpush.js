// Sending one notification to one device. The words are sealed for that device alone (RFC 8291),
// so Google's or Mozilla's servers carry them without being able to read them, and a phone that
// was asleep can show them without going online first.
export const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const utf = (s) => new TextEncoder().encode(s), join = (...l) => { const out = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { out.set(x, i); i += x.length; } return out; };
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, DH = { name: 'ECDH', namedCurve: 'P-256' };

export async function makeKeys() {
  const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  return { pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)), jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}
export async function vapidHeader(k, endpoint, subject) {
  const key = await crypto.subtle.importKey('jwk', k.jwk, EC, false, ['sign']), part = (o) => b64(utf(JSON.stringify(o)));
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: subject })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf(body));
  return `vapid t=${body}.${b64(sig)}, k=${k.pub}`;
}
async function hkdf(salt, ikm, info, n) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, n * 8));
}
/** fixed: { salt, pair } only for checking against the example in the standard. */
export async function seal(words, { p256dh, auth }, fixed = {}) {
  const theirs = unb64(p256dh), pair = fixed.pair ?? await crypto.subtle.generateKey(DH, true, ['deriveBits']), mine = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)), salt = fixed.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, DH, false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(unb64(auth), shared, join(utf('WebPush: info\0'), theirs, mine), 32), cek = await hkdf(salt, ikm, utf('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, utf('Content-Encoding: nonce\0'), 12);
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), join(utf(words), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), mine, box);
}
/** Returns the push server's answer: 201 is good, 404 and 410 mean the device is gone, 0 means nobody answered. */
export async function send(k, subject, device, nudge) {
  const body = device.p256dh ? await seal(JSON.stringify(nudge), device) : null;
  const headers = { authorization: await vapidHeader(k, device.endpoint, subject), ttl: String(nudge.ttl ?? 3600), urgency: 'high', ...(body ? { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream' } : {}) };
  for (let i = 0; i < 2; i++) {
    const r = await fetch(device.endpoint, { method: 'POST', headers, body, signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (r && r.status < 500 && r.status !== 429) return r.status;
    if (i) return r?.status ?? 0;
  }
}
