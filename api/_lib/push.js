/**
 * Browser notifications (Web Push), without extra packages or settings.
 *
 * Every message is locked with the keys of the browser that receives it (RFC 8291), so Google,
 * Mozilla, Microsoft and Apple pass it on without being able to read it.
 */
import crypto from 'node:crypto';
import { getJSON, setJSON } from './store.js';
import { recoveryEmail } from './brevo.js';

const STORE_KEY = 'chat:push-keys';
const KEEP_SECONDS = 3 * 24 * 60 * 60; // for a phone that is switched off
const PUSH_HOSTS = /^(fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/;

let loading = null;

/** This website's own key pair, made the first time it is needed. */
function keys() {
  loading ??= (async () => {
    const saved = await getJSON(STORE_KEY);
    if (saved?.d) return saved;
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = privateKey.export({ format: 'jwk' });
    await setJSON(STORE_KEY, jwk);
    return jwk;
  })().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}

/** The public key a browser needs to accept notifications from this website. */
export async function pushKey() {
  const { x, y } = await keys();
  return Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString('base64url');
}

/** Only the push services of real browsers, so the server cannot be made to call other addresses. */
export function isPushAddress(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.test(url.hostname) && String(value).length < 1000;
  } catch {
    return false;
  }
}

/** The keys a browser hands out for locking its messages. */
export const areDeviceKeys = (key, auth) =>
  Buffer.from(String(key || ''), 'base64url').length === 65 && Buffer.from(String(auth || ''), 'base64url').length === 16;

/** Locks a text so that only the browser with these keys can open it. */
function lock(text, device) {
  const theirs = Buffer.from(device.key, 'base64url');
  const pair = crypto.createECDH('prime256v1');
  const ours = pair.generateKeys();
  const salt = crypto.randomBytes(16);
  const derive = (secret, from, info, size) => Buffer.from(crypto.hkdfSync('sha256', secret, from, info, size));
  const secret = derive(
    pair.computeSecret(theirs), Buffer.from(device.auth, 'base64url'),
    Buffer.concat([Buffer.from('WebPush: info\0'), theirs, ours]), 32
  );
  const cipher = crypto.createCipheriv(
    'aes-128-gcm',
    derive(secret, salt, 'Content-Encoding: aes128gcm\0', 16),
    derive(secret, salt, 'Content-Encoding: nonce\0', 12)
  );
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  return Buffer.concat([
    salt, recordSize, Buffer.from([ours.length]), ours,
    cipher.update(text, 'utf8'), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag(),
  ]);
}

/**
 * Sends `alert` ({ title, body, url, tag, ... }) to one device: { address, key, auth }.
 * Resolves to 'ok', 'gone' (the browser no longer wants notifications) or 'failed'.
 */
export async function sendPush(device, alert) {
  if (!isPushAddress(device?.address) || !areDeviceKeys(device.key, device.auth)) return 'gone';
  try {
    const jwk = await keys();
    const part = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
    const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
      aud: new URL(device.address).origin,
      exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
      sub: `mailto:${recoveryEmail()}`,
    })}`;
    const signature = crypto
      .sign('sha256', Buffer.from(unsigned), {
        key: crypto.createPrivateKey({ key: jwk, format: 'jwk' }),
        dsaEncoding: 'ieee-p1363',
      })
      .toString('base64url');
    const res = await fetch(device.address, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${unsigned}.${signature}, k=${await pushKey()}`,
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'aes128gcm',
        TTL: String(KEEP_SECONDS),
        Urgency: 'high',
        // A phone that was switched off gets only the newest message of each chat
        Topic: crypto.createHash('sha256').update(alert.tag).digest('base64url').slice(0, 32),
      },
      body: lock(JSON.stringify(alert), device),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return 'ok';
    if (res.status !== 404 && res.status !== 410) console.error('[push]', res.status, (await res.text().catch(() => '')).slice(0, 200));
    return res.status === 404 || res.status === 410 ? 'gone' : 'failed';
  } catch (err) {
    console.error('[push]', err?.message || err);
    return 'failed';
  }
}
