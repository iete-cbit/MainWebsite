/** Orders, memberships, fest registrations, messages and profile requests. */
import { hget, hset } from './store.js';
import { httpError } from './http.js';
import { sendRecordConfirmationEmails } from './brevo.js';

export const KINDS = {
  merch: 'records:merch',
  membership: 'records:membership',
  activeMember: 'records:active_member',
  active_member: 'records:active_member',
  fest: 'records:fest',
  student: 'records:student',
  customCollege: 'records:custom_college',
  message: 'records:message',
  profile: 'records:profile',
  interview: 'records:interview',
  recruitment: 'records:recruitment',
  feedback: 'records:feedback',
  meeting: 'records:meeting',
  topup: 'records:topup',
};

export function collectionFor(kind) {
  const coll = KINDS[kind];
  if (!coll) throw httpError(400, 'Unknown record type.');
  return coll;
}

export async function getRecord(kind, id) {
  const rec = await hget(collectionFor(kind), String(id || ''));
  if (!rec) throw httpError(404, 'Record not found.');
  return rec;
}

export async function saveRecord(rec) {
  rec.updatedAt = new Date().toISOString();
  await hset(collectionFor(rec.kind), rec.id, rec);
  return rec;
}

/**
 * The receipt shown in the payer's browser. Checkout endpoints must send this, never the
 * record itself: records hold Aadhaar numbers, dates of birth, addresses and ID photo links.
 */
export function publicReceipt(rec) {
  const person = (p) => p && { name: p.name || '', rollNo: p.rollNo || '', email: p.email || '' };
  return {
    id: rec.id,
    kind: rec.kind,
    status: rec.status,
    amount: rec.amount,
    paymentId: rec.paymentId,
    paymentMode: rec.paymentMode,
    createdAt: rec.createdAt,
    paidAt: rec.paidAt,
    planName: rec.planName,
    eventId: rec.eventId,
    eventName: rec.eventName,
    eventDate: rec.eventDate,
    venue: rec.venue,
    teamName: rec.teamName,
    track: rec.track,
    customer: person(rec.customer),
    leader: person(rec.leader),
    printDetails: rec.printDetails
      ? { name: rec.printDetails.name || '', rollNo: rec.printDetails.rollNo || '' }
      : undefined,
  };
}

/** The admin cancelled this after it was paid with this payment. Hearing about the payment again changes nothing. */
export const cancelledAfter = (rec, paymentId) => rec.status === 'cancelled' && Boolean(rec.paidAt) && rec.paymentId === paymentId;

export async function markPaid(rec, { paymentId, mode }) {
  rec.status = 'paid';
  rec.paymentId = paymentId;
  rec.paymentMode = mode;
  rec.paidAt = new Date().toISOString();
  if (rec.kind === 'merch') rec.fulfilment = 'to_collect';
  if (rec.kind === 'membership') {
    if (!rec.hqStatus) rec.hqStatus = 'applied';
    if (!rec.appliedAt) rec.appliedAt = rec.paidAt;
  }
  // The membership first: if that fails, this one is still pending and can be confirmed again
  if (rec.kind === 'topup') await (await import('./dues.js')).settleTopup(rec);
  const saved = await saveRecord(rec);
  await sendRecordConfirmationEmails(saved);
  return saved;
}
