/**
 * Registrations and memberships keep the name of their event or plan as it was that day. Every list,
 * pass, email and page shows them through this, so a renamed or moved event is the same everywhere.
 */
import { eventFacts } from './events.js';
import { planNameOf } from './plans.js';

export function asItIsNow(rec, content) {
  if (!rec) return rec;
  if (rec.eventId) return { ...rec, ...eventFacts(rec, content) };
  if (!rec.planId) return rec;
  const plans = content?.membershipPlans;
  return {
    ...rec,
    planName: planNameOf(rec, plans),
    ...(rec.due && { due: { ...rec.due, planName: planNameOf(rec.due, plans) } }), // the plan they still have to pay for
  };
}
