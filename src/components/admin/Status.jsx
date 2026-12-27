import React from 'react';

/** Changing how it stands with someone, in the same way on every list: the status itself is the control. */

/** choices: [[status, words, tone]], with the tones of a Badge. onPick hears the new status. */
export function StatusSelect({ name, what = 'Status', value, choices, disabled, onPick }) {
  const tone = choices.find(([id]) => id === value)?.[2];
  return (
    <select
      className={`adm-pick ${tone ? `adm-pick--${tone}` : ''}`}
      aria-label={`${what} of ${name}`}
      title="Change the status"
      value={value}
      disabled={disabled}
      onChange={(e) => onPick(e.target.value)}
    >
      {choices.map(([id, words]) => <option key={id} value={id}>{words}</option>)}
    </select>
  );
}

/** For the bar above a list: puts all ticked rows in one status. */
export function StatusTicked({ count, label = 'Change status', choices, disabled, onPick }) {
  return (
    <select className="adm-pick adm-pick--many" aria-label={label} value="?" disabled={!count || disabled} onChange={(e) => onPick(e.target.value)}>
      <option value="?">{label} ({count})</option>
      {choices.map(([id, words]) => <option key={id} value={id}>{words}</option>)}
    </select>
  );
}

const isPaid = (rec) => rec.status === 'paid' || rec.status === 'confirmed';
const paidOnline = (rec) => Boolean(rec.paidAt) && (rec.paymentMode === 'live' || rec.paymentMode === 'simulator');

/** The choices for one record. A payment that is free or came in online cannot be pending. */
export const choicesFor = (rec, choices) =>
  choices.filter(([id]) => id !== 'pending' || rec.status === 'pending' || (Number(rec.amount) > 0 && !paidOnline(rec)));

/**
 * What the admin should know before records with a payment get another status, or '' when nothing else
 * happens. to: 'paid' | 'pending' | 'cancelled'. ends: what stops for those who were paid.
 */
export function questionBefore(records, to, { name, ends }) {
  const who = records.length === 1 ? name : `these ${records.length}`;
  const wasPaid = records.some(isPaid);
  if (to === 'paid') {
    const first = records.filter((r) => !isPaid(r) && !r.paidAt);
    if (!first.length) return '';
    return `Did ${who} pay in another way, for example at the desk? This marks ${first.length === 1 ? `₹${Number(first[0].amount || 0).toLocaleString('en-IN')}` : `${first.length} of them`} as paid and sends the usual email.`;
  }
  if (!wasPaid) return '';
  return [
    to === 'cancelled' ? `Cancel ${who}?` : `Put ${who} back to Payment pending?`,
    ends,
    to === 'cancelled' && records.some((r) => isPaid(r) && r.paymentMode === 'live' && Number(r.amount) > 0) && 'The money is not given back by itself: do that in Razorpay.',
    'No email is sent.',
  ].filter(Boolean).join(' ');
}

/** Puts records in a status, a few at a time. `run` comes from useRecords. */
export async function sendStatus(run, ids, status) {
  let done = 0;
  let last;
  const failed = [];
  for (let i = 0; i < ids.length; i += 25) {
    last = await run('set-status', { ids: ids.slice(i, i + 25), status });
    done += last.records.length;
    failed.push(...last.failed);
  }
  if (failed.length) throw new Error(`${done} of ${ids.length} were changed. ${failed.slice(0, 3).join(' ')}${failed.length > 3 ? ` And ${failed.length - 3} more.` : ''}`);
  return last;
}
