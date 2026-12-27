/**
 * The admin puts an order, a registration, a membership application or a profile request in another status
 * by hand, whatever it was before. The statuses are the ones on the tabs above each list. Interviews and
 * the Executive Board have their own (setStatuses in interviews.js).
 *
 * What was paid online stays noted on a cancelled record, so it can come back as it was, and a late
 * message from Razorpay about that payment does not bring it back by itself (cancelledAfter in records.js).
 */
import { httpError } from './http.js';
import { getPublished, saveSections } from './content.js';
import { emailsOn } from './memberAuth.js';
import { endMembership, isLive, isPaid, loadMembers, undecide } from './memberships.js';
import { collectionFor, getRecord, markPaid, saveRecord } from './records.js';
import { hgetall } from './store.js';
import { rollOf } from '../../src/utils/duplicates.js';

const nameOf = (rec) =>
  rec.teamName || rec.leader?.name || rec.printDetails?.name || rec.customer?.sscName || rec.customer?.name || rec.name || rec.id;

/** Not paid after all, or cancelled. */
function stop(rec, status) {
  if (rec.status === status) return;
  if (status === 'pending') {
    if (!(Number(rec.amount) > 0)) throw httpError(400, `${nameOf(rec)} has nothing to pay, so there is no payment to wait for.`);
    if (rec.paidAt && ['live', 'simulator'].includes(rec.paymentMode)) {
      throw httpError(400, `${nameOf(rec)} paid online, so the payment is not pending. Choose Cancelled if you gave the money back.`);
    }
  }
  if (isPaid(rec)) rec.wasStatus = rec.status;
  rec.status = status;
}

/** One student has one application, and one place at an event. */
async function refuseSecond(rec) {
  const mine = emailsOn(rec);
  const isTheirs = (r) => emailsOn(r).some((email) => mine.includes(email));
  let other;
  if (rec.kind === 'membership') {
    const roll = rollOf(rec.customer?.rollNo);
    other = (await loadMembers()).members
      .find((m) => isLive(m) && (m.rec.applicationId || m.rec.id) !== rec.id && ((roll && m.signs.roll === roll) || isTheirs(m.rec)))?.rec;
  } else if (rec.kind === 'fest') {
    other = (await hgetall(collectionFor('fest'))).find((r) => r.id !== rec.id && r.eventId === rec.eventId && isPaid(r) && isTheirs(r));
  }
  if (other) throw httpError(409, `${nameOf(rec)} already has ${rec.kind === 'fest' ? 'a registration for this event' : 'a paid application'} (${other.id}).`);
}

/** Paid at the desk or some other way, or brought back as it was before it was stopped. */
async function pay(rec) {
  if (isPaid(rec)) return;
  await refuseSecond(rec);
  if (rec.paidAt) rec.status = rec.wasStatus || 'paid';
  else await markPaid(rec, { paymentId: 'OFFLINE', mode: 'offline' });
}

export const personIdOf = (rec) => `person-${rec.id.toLowerCase()}`;

/** Someone whose profile request was approved is on the People list, and leaves it with any other status. */
async function takeOffPeople(rec) {
  const id = personIdOf(rec);
  const { content } = await getPublished();
  if (!content.directory.some((p) => p.id === id)) return {};
  const { updatedAt } = await saveSections({ directory: (list) => list.filter((p) => p.id !== id) }, { what: `Took ${rec.name} off People` });
  return { removed: id, updatedAt };
}

/** kind → { status: change(record) }. A change may give back something the admin's page has to know. */
const CHANGES = {
  merch: {
    pending: (rec) => { stop(rec, 'pending'); rec.fulfilment = 'awaiting_payment'; },
    to_collect: async (rec) => { await pay(rec); rec.fulfilment = 'to_collect'; },
    collected: async (rec) => { await pay(rec); rec.fulfilment = 'collected'; },
    cancelled: (rec) => stop(rec, 'cancelled'),
  },
  fest: {
    pending: (rec) => { stop(rec, 'pending'); Object.assign(rec, { checkedIn: false, checkedInAt: '' }); },
    confirmed: async (rec) => { await pay(rec); Object.assign(rec, { checkedIn: false, checkedInAt: '' }); },
    checked_in: async (rec) => { await pay(rec); Object.assign(rec, { checkedIn: true, checkedInAt: rec.checkedInAt || new Date().toISOString() }); },
    cancelled: (rec) => { stop(rec, 'cancelled'); Object.assign(rec, { checkedIn: false, checkedInAt: '' }); },
  },
  membership: {
    pending: async (rec) => { stop(rec, 'pending'); await endMembership(rec); },
    applied: async (rec) => { await pay(rec); await undecide(rec, 'applied'); },
    in_process: async (rec) => {
      if (!isPaid(rec)) throw httpError(400, `${nameOf(rec)} has not paid. Put them under New first.`);
      await undecide(rec, 'in_process');
    },
    cancelled: async (rec) => { stop(rec, 'cancelled'); await endMembership(rec); },
  },
  profile: {
    pending: async (rec) => { const out = await takeOffPeople(rec); rec.status = 'pending'; return out; },
    rejected: async (rec) => { const out = await takeOffPeople(rec); rec.status = 'rejected'; return out; },
  },
  message: {
    new: (rec) => { rec.status = 'new'; },
    handled: (rec) => { rec.status = 'handled'; },
  },
};

/**
 * { kind, ids, status } → { records, failed: [reason] }, one after the other, so that two of the same student
 * cannot both be marked as paid. A single one that cannot be changed is an error with the reason.
 */
export async function setStatus({ kind, ids, status }) {
  const change = Object.hasOwn(CHANGES, kind) && Object.hasOwn(CHANGES[kind], status) && CHANGES[kind][status];
  if (!change) throw httpError(400, 'This status cannot be set here. Refresh this page.');
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))];
  if (!list.length) throw httpError(400, 'Choose at least one to change.');
  if (list.length > 50) throw httpError(400, 'Please change up to 50 at a time.');
  const records = [];
  const failed = [];
  let more = {};
  for (const id of list) {
    try {
      const rec = await getRecord(kind, id);
      more = { ...more, ...(await change(rec)) };
      records.push(await saveRecord(rec));
    } catch (err) {
      if (list.length === 1 || !(err.status < 500)) throw err;
      failed.push(err.message);
    }
  }
  return { records, failed, ...more };
}
