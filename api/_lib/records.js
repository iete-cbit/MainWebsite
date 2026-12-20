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
  message: 'records:message',
  profile: 'records:profile',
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
  const saved = await saveRecord(rec);
  await sendRecordConfirmationEmails(saved);
  return saved;
}
