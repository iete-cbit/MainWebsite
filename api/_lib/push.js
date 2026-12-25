/**
 * Browser notifications (Web Push), without extra packages or settings.
 *
 * A push only wakes the browser up; public/chat-sw.js then asks this website what to show. So no
 * names or messages ever pass through Google's, Mozilla's, Microsoft's or Apple's push servers.
 */
import crypto from 'node:crypto';
import { getJSON, setJSON } from './store.js';
import { recoveryEmail } from './brevo.js';

const STORE_KEY = 'chat:push-keys';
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

/** Resolves to 'ok', 'gone' (the browser no longer wants notifications) or 'failed'. */
export async function sendPush(address) {
  if (!isPushAddress(address)) return 'gone';
  try {
    const jwk = await keys();
    const part = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
    const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
      aud: new URL(address).origin,
      exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
      sub: `mailto:${recoveryEmail()}`,
    })}`;
    const signature = crypto
      .sign('sha256', Buffer.from(unsigned), {
        key: crypto.createPrivateKey({ key: jwk, format: 'jwk' }),
        dsaEncoding: 'ieee-p1363',
      })
      .toString('base64url');
    const res = await fetch(address, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${unsigned}.${signature}, k=${await pushKey()}`,
        TTL: String(24 * 60 * 60),
        Urgency: 'high',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return 'ok';
    return res.status === 404 || res.status === 410 ? 'gone' : 'failed';
  } catch (err) {
    console.error('[push]', err?.message || err);
    return 'failed';
  }
}
