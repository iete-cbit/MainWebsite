/**
 * Shared pricing & membership-plan discount rules. Used by the browser to display
 * live totals and by the server (/api/create-order) to compute the exact amount
 * charged — a visitor can never alter their price by editing client code.
 */

export class PricingError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

const NO_RULE = { mode: 'none', value: 0 };
const cleanRule = ({ mode, value }) => ({ mode, value: mode === 'free' ? 100 : mode === 'none' ? 0 : Math.max(0, Number(value) || 0) });

/** The rule every plan has, when they all have the same one. */
function sharedRule(planDiscounts) {
  const rules = Object.values(planDiscounts || {}).filter((r) => r?.mode).map(cleanRule);
  return rules.length > 0 && rules.every((r) => r.mode === rules[0].mode && r.value === rules[0].value) ? rules[0] : null;
}

/**
 * What the members of one plan get on an event or a product. The admin panel shows this rule and the
 * server charges by it, so they cannot differ:
 *   1. what the admin chose for the plan
 *   2. on events only: the older single "member fee", or what every other plan gets (for a plan
 *      that was added after the event)
 *   3. `defaultMode`
 */
export function resolvePlanDiscountRule(item, planId = '', { defaultMode = 'none', allowLegacyIsfFee = true } = {}) {
  const chosen = planId ? item?.planDiscounts?.[planId] : null;
  if (chosen?.mode) return cleanRule(chosen);

  const base = Math.max(0, Number(item?.standardFee ?? item?.price) || 0);
  if (allowLegacyIsfFee) {
    if (item?.isfFee !== undefined && item.isfFee !== '' && item.isfFee !== null) {
      const memberFee = Math.max(0, Number(item.isfFee) || 0);
      if (memberFee >= base) return NO_RULE;
      return memberFee === 0 ? cleanRule({ mode: 'free' }) : { mode: 'amount', value: Math.round(base - memberFee) };
    }
    const shared = sharedRule(item?.planDiscounts);
    if (shared) return shared;
  }
  return defaultMode === 'free' && base > 0 ? cleanRule({ mode: 'free' }) : NO_RULE;
}

/** The price of one item for the members of a plan. Without a plan it is the full price. */
export function computePlanDiscount(
  basePrice,
  planDiscounts,
  planId = '',
  { allowLegacyIsfFee = false, legacyIsfFee, defaultMode } = {}
) {
  const standardFee = Math.max(0, Number(basePrice) || 0);
  const { mode, value } = planId
    ? resolvePlanDiscountRule({ standardFee, planDiscounts, isfFee: legacyIsfFee }, planId, { defaultMode, allowLegacyIsfFee })
    : NO_RULE;
  const off = mode === 'free' ? standardFee : mode === 'percent' ? (standardFee * Math.min(100, value)) / 100 : mode === 'amount' ? value : 0;
  const discountAmount = Math.min(standardFee, Math.round(off));
  const finalFee = standardFee - discountAmount;
  const hasDiscount = discountAmount > 0;
  const free = mode === 'free' || (hasDiscount && finalFee === 0);
  return {
    standardFee,
    discountAmount,
    finalFee,
    hasDiscount,
    label: free ? 'Free' : !hasDiscount ? '' : mode === 'percent' ? `${value}% off` : `₹${discountAmount} off`,
  };
}

/** Builds a normalized `planDiscounts` map covering every current membership plan. */
export function buildNormalizedPlanDiscounts(plans = [], item = {}, opts = {}) {
  const out = {};
  for (const plan of plans) {
    if (!plan?.id) continue;
    out[plan.id] = resolvePlanDiscountRule(item, plan.id, opts);
  }
  return out;
}

export function priceMerch(products, items, opts = {}) {
  if (!Array.isArray(items) || items.length === 0) throw new PricingError('Your bag is empty.');
  if (items.length > 30) throw new PricingError('Too many different items in one order.');

  const activePlanId = opts?.isActiveMember ? String(opts.activePlanId || '') : '';

  const lines = items.map((item) => {
    const product = products.find((p) => p.id === item.id);
    if (!product) throw new PricingError('An item in your bag is no longer available. Please remove it.');
    if (product.availability === 'hidden') {
      throw new PricingError(`${product.title} is no longer available. Please remove it from your bag.`);
    }
    if (product.availability === 'out_of_stock') {
      throw new PricingError(`${product.title} is currently out of stock. Please remove it from your bag.`);
    }
    const qty = Math.floor(Number(item.qty));
    if (!Number.isFinite(qty) || qty < 1 || qty > 20) throw new PricingError('Invalid quantity in bag.');
    if (product.sizes?.length && !product.sizes.includes(item.size)) {
      throw new PricingError(`Size ${item.size} is not available for ${product.title}.`);
    }
    if (product.colors?.length && !product.colors.includes(item.color)) {
      throw new PricingError(`Colour ${item.color} is not available for ${product.title}.`);
    }
    const unitPrice = Number(product.price) || 0;
    const mem = activePlanId
      ? computePlanDiscount(unitPrice, product.planDiscounts, activePlanId, { allowLegacyIsfFee: false })
      : { standardFee: unitPrice, discountAmount: 0, finalFee: unitPrice, label: '' };
    const lineSubtotal = unitPrice * qty;
    const lineMemberDiscount = mem.discountAmount * qty;
    const lineTotal = mem.finalFee * qty;
    return {
      id: product.id,
      title: product.title,
      size: item.size || '',
      color: item.color || '',
      qty,
      unitPrice,
      memberUnitPrice: mem.finalFee,
      memberDiscount: lineMemberDiscount,
      lineSubtotal,
      lineTotal,
    };
  });

  const subtotal = lines.reduce((s, l) => s + l.lineSubtotal, 0);
  const memberDiscount = lines.reduce((s, l) => s + l.memberDiscount, 0);
  return {
    lines,
    subtotal,
    memberDiscount,
    discount: memberDiscount,
    total: Math.max(0, subtotal - memberDiscount),
  };
}

export function normalizeStudyYear(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s.includes('1')) return '1st Year';
  if (s.includes('2')) return '2nd Year';
  if (s.includes('3')) return '3rd Year';
  if (s.includes('4')) return '4th Year';
  return '';
}

export function planMatchesYear(plan, year) {
  const target = normalizeStudyYear(year);
  if (!target) return false;
  const planYear = normalizeStudyYear(plan?.year || plan?.badge || plan?.name || '');
  return planYear === target;
}

export function priceMembership(plans, planId) {
  const plan = plans.find((p) => p.id === planId);
  if (!plan) throw new PricingError('Selected membership plan is no longer available.');
  const total = Math.max(0, Number(plan.price) || 0);
  return { plan, subtotal: total, total };
}


/** Whether a membership plan comes with a T-shirt, so we only ask for a size when one is needed. */
export function planIncludesTshirt(plan) {
  return /\bt-?\s?shirt|\btee\b/i.test([plan?.name, plan?.duration, ...(plan?.perks || [])].join(' '));
}

export function computeFestPlanPricing(event, planId = '') {
  return computePlanDiscount(event?.standardFee, event?.planDiscounts, planId, {
    allowLegacyIsfFee: true,
    legacyIsfFee: event?.isfFee,
    defaultMode: event?.memberDefault,
  });
}

export function priceFest(events, eventId, opts = false) {
  const event = events.find((e) => e.id === eventId);
  if (!event) throw new PricingError('Selected fest event is no longer open.');
  const isObj = opts && typeof opts === 'object';
  const isIsfMember = isObj ? Boolean(opts.isIsfMember) : Boolean(opts);
  const planId = isObj ? String(opts.planId || '') : '';

  const standardFee = Math.max(0, Number(event.standardFee) || 0);
  const mem = isIsfMember
    ? computeFestPlanPricing(event, planId || 'no-plan')
    : { standardFee, discountAmount: 0, finalFee: standardFee, label: '' };

  return {
    event,
    standardFee,
    memberDiscount: mem.discountAmount,
    discountAmount: mem.discountAmount,
    total: mem.finalFee,
    label: mem.label,
  };
}
