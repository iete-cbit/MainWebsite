/**
 * POST /api/verify-payment
 *
 * Confirms a checkout started by /api/create-order.
 * - Live: checks the Razorpay HMAC signature AND that it belongs to this record's order.
 * - Simulator (local dev / previews without keys only): accepts { simulated: true }.
 *
 * Body: { kind, recordId, razorpay_order_id, razorpay_payment_id, razorpay_signature }
 *
 * The proof of payment is checked before anything is returned, even for records that are
 * already paid: an ID alone must never be enough to read someone's details.
 */
import crypto from 'node:crypto';
import { route, sendJson, readBody, httpError } from './_lib/http.js';
import { cancelledAfter, getRecord, markPaid, publicReceipt } from './_lib/records.js';
import { paymentMode, verifySignature } from './_lib/razorpay.js';
import { getPublished } from './_lib/content.js';
import { resolveNextSteps } from './_lib/nextSteps.js';

const CANCELLED = 'This was cancelled. Please ask at the IETE desk.';

export default route(async (req, res) => {
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const body = await readBody(req);
  if (!['merch', 'membership', 'fest', 'topup'].includes(body.kind)) throw httpError(400, 'Unknown checkout type.');

  const record = await getRecord(body.kind, body.recordId);

  // Already confirmed (e.g. the webhook arrived first, or the browser retried): don't mark it twice.
  const alreadyPaid = record.status === 'paid' || record.status === 'confirmed';

  if (body.simulated) {
    if (paymentMode() !== 'simulator' || record.paymentMode !== 'simulator') {
      throw httpError(400, 'Simulated payments are only allowed in local testing.');
    }
    if (cancelledAfter(record, record.paymentId)) throw httpError(409, CANCELLED);
    const paid = alreadyPaid
      ? record
      : await markPaid(record, {
          paymentId: `sim_${crypto.randomBytes(5).toString('hex')}`,
          mode: 'simulator',
        });
    const { content } = await getPublished();
    return sendJson(res, 200, {
      verified: true,
      record: publicReceipt(paid),
      nextSteps: resolveNextSteps(paid, content),
    });
  }

  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body;
  if (!record.razorpayOrderId || orderId !== record.razorpayOrderId) {
    throw httpError(400, 'This payment does not match your order.');
  }
  if (!verifySignature(orderId, paymentId, signature)) {
    throw httpError(400, 'Payment signature verification failed.');
  }

  if (cancelledAfter(record, paymentId)) throw httpError(409, CANCELLED);
  const paid = alreadyPaid ? record : await markPaid(record, { paymentId, mode: 'live' });
  const { content } = await getPublished();
  return sendJson(res, 200, {
    verified: true,
    record: publicReceipt(paid),
    nextSteps: resolveNextSteps(paid, content),
  });
});
