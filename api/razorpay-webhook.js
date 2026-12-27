/**
 * POST /api/razorpay-webhook
 *
 * Server-to-server webhook from Razorpay (Dashboard → Account & Settings → Webhooks).
 * Guarantees orders, memberships, and fest tickets are marked paid even if a student
 * closes their browser or drops campus Wi-Fi right after entering their UPI PIN.
 *
 * Subscribe to events: payment.captured, order.paid
 * Env var required:    RAZORPAY_WEBHOOK_SECRET
 */
import { route, sendJson, readRawBody, httpError } from './_lib/http.js';
import { verifyWebhookSignature, webhookConfigured } from './_lib/razorpay.js';
import { findRecordByOrderId } from './_lib/store.js';
import { cancelledAfter, markPaid } from './_lib/records.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default route(async (req, res) => {
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  if (!webhookConfigured()) {
    throw httpError(503, 'RAZORPAY_WEBHOOK_SECRET is not configured.');
  }

  const rawBody = await readRawBody(req);
  const signature = req.headers['x-razorpay-signature'];
  if (!verifyWebhookSignature(rawBody, signature)) {
    throw httpError(400, 'Invalid webhook signature.');
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw httpError(400, 'Invalid webhook JSON.');
  }

  const eventType = event?.event || '';
  if (eventType !== 'payment.captured' && eventType !== 'order.paid') {
    return sendJson(res, 200, { ok: true, ignored: eventType });
  }

  const payment = event?.payload?.payment?.entity || null;
  const order = event?.payload?.order?.entity || null;
  const orderId = payment?.order_id || order?.id || '';
  const paymentId = payment?.id || '';

  if (!orderId) {
    return sendJson(res, 200, { ok: true, ignored: 'missing_order_id' });
  }

  const rec = await findRecordByOrderId(orderId);
  if (!rec) {
    // Acknowledge unknown orders so Razorpay does not retry forever.
    return sendJson(res, 200, { ok: true, ignored: 'order_not_found' });
  }

  // Idempotent: already processed via /api/verify-payment or earlier webhook delivery.
  if (rec.status === 'paid' || rec.status === 'confirmed') {
    return sendJson(res, 200, { ok: true, alreadyPaid: true, id: rec.id });
  }
  if (cancelledAfter(rec, paymentId || rec.paymentId)) {
    return sendJson(res, 200, { ok: true, ignored: 'cancelled', id: rec.id });
  }

  // Defense-in-depth: confirm paid amount matches the expected order amount in paise.
  const expectedPaise = Math.round(Number(rec.amount || 0) * 100);
  const paidPaise = Number(payment?.amount ?? order?.amount_paid ?? expectedPaise);
  if (expectedPaise > 0 && paidPaise < expectedPaise) {
    throw httpError(400, 'Webhook payment amount is less than expected order total.');
  }

  const updated = await markPaid(rec, {
    paymentId: paymentId || rec.paymentId || `wh_${orderId}`,
    mode: 'live',
  });

  return sendJson(res, 200, { ok: true, confirmed: true, id: updated.id });
});
