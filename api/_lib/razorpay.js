/** Server-side Razorpay helpers. The key secret never leaves the server. */
import crypto from 'node:crypto';
import { httpError } from './http.js';

const keyId = () => process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || '';
const keySecret = () => process.env.RAZORPAY_KEY_SECRET || '';

/**
 * 'live'      – Razorpay keys are set (test keys rzp_test_… or live keys rzp_live_…).
 * 'simulator' – no keys, and this is local dev or a Vercel preview: a fake checkout is allowed.
 * 'disabled'  – no keys on the production site: payments are refused instead of faked.
 */
export function paymentMode() {
  if (keyId() && keySecret()) return 'live';
  if (process.env.VERCEL_ENV === 'production' || process.env.RENDER === 'true' || process.env.NODE_ENV === 'production') {
    return 'disabled';
  }
  return 'simulator';
}

export function publicKeyId() {
  return keyId();
}

function authHeader() {
  return `Basic ${Buffer.from(`${keyId()}:${keySecret()}`).toString('base64')}`;
}

export async function createRazorpayOrder({ amountPaise, receipt, notes }) {
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: authHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw httpError(502, data?.error?.description || 'Could not create Razorpay order.');
  }
  return data;
}

export function verifySignature(orderId, paymentId, signature) {
  if (!orderId || !paymentId || !signature || !keySecret()) return false;
  const expected = crypto
    .createHmac('sha256', keySecret())
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const webhookSecret = () => process.env.RAZORPAY_WEBHOOK_SECRET || '';

export function webhookConfigured() {
  return Boolean(webhookSecret());
}

export function verifyWebhookSignature(rawBody, signature) {
  const secret = webhookSecret();
  if (!secret || !signature || !rawBody) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Asks Razorpay whether an order has a successful payment (used by the admin "Re-check"). */
export async function findCapturedPayment(orderId) {
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
    headers: { Authorization: authHeader() },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw httpError(502, data?.error?.description || 'Could not reach Razorpay.');
  }
  return (data.items || []).find((p) => p.status === 'captured' || p.status === 'authorized') || null;
}
