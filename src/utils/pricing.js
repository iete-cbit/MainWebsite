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

/**
 * Computes unit/item price after applying `planDiscounts[planId]`.
 * Never uses the legacy fest `isfFee` fallback unless `allowLegacyIsfFee` is true.
 */
export function computePlanDiscount(
  basePrice,
  planDiscounts,
  planId = '',
  { allowLegacyIsfFee = false, legacyIsfFee } = {}
) {
  const standardFee = Math.max(0, Number(basePrice) || 0);
  if (!planId) {
    return { standardFee, discountAmount: 0, finalFee: standardFee, hasDiscount: false, label: '' };
  }

  const rule = planDiscounts?.[planId];
  if (rule && typeof rule === 'object') {
    const mode = rule.mode || 'none';
    if (mode === 'none') {
      return { standardFee, discountAmount: 0, finalFee: standardFee, hasDiscount: false, label: '' };
    }
    if (mode === 'free') {
      return {
        standardFee,
        discountAmount: standardFee,
        finalFee: 0,
        hasDiscount: standardFee > 0,
        label: 'Free',
      };
    }
    if (mode === 'percent') {
      const pct = Math.min(100, Math.max(0, Number(rule.value) || 0));
      const discountAmount = Math.round((standardFee * pct) / 100);
      const finalFee = Math.max(0, standardFee - discountAmount);
      return {
        standardFee,
        discountAmount,
        finalFee,
        hasDiscount: discountAmount > 0,
        label: pct >= 100 || finalFee === 0 ? 'Free' : pct > 0 ? `${pct}% off` : '',
      };
    }
    if (mode === 'amount') {
      const off = Math.min(standardFee, Math.max(0, Math.round(Number(rule.value) || 0)));
      const finalFee = Math.max(0, standardFee - off);
      return {
        standardFee,
        discountAmount: off,
        finalFee,
        hasDiscount: off > 0,
        label: finalFee === 0 && off > 0 ? 'Free' : off > 0 ? `₹${off} off` : '',
      };
    }
  }

  if (allowLegacyIsfFee && legacyIsfFee !== undefined && legacyIsfFee !== null && legacyIsfFee !== '') {
    const legacyFee = Math.max(0, Number(legacyIsfFee) || 0);
    const discountAmount = Math.max(0, standardFee - legacyFee);
    return {
      standardFee,
      discountAmount,
      finalFee: legacyFee,
      hasDiscount: discountAmount > 0,
      label: legacyFee === 0 && discountAmount > 0 ? 'Free' : discountAmount > 0 ? `₹${discountAmount} off` : '',
    };
  }

  return { standardFee, discountAmount: 0, finalFee: standardFee, hasDiscount: false, label: '' };
}

/**
 * Returns the explicit discount rule for `planId` on `item` (event or product),
 * or derives a clean default (respecting `defaultMode` so merch defaults to `'none'`).
 */
export function resolvePlanDiscountRule(item, planId = '', { defaultMode = 'free', allowLegacyIsfFee = true } = {}) {
  const existing = planId ? item?.planDiscounts?.[planId] : null;
  if (existing && typeof existing === 'object' && existing.mode) {
    const mode = existing.mode;
    const value =
      mode === 'free'
        ? 100
        : mode === 'none'
        ? 0
        : Math.max(0, Number(existing.value) || 0);
    return { mode, value };
  }

  const base = Math.max(0, Number(item?.standardFee ?? item?.price) || 0);
  if (allowLegacyIsfFee && item?.isfFee !== undefined && item?.isfFee !== '' && item?.isfFee !== null) {
    const legacyFee = Math.max(0, Number(item.isfFee) || 0);
    if (base > 0 && legacyFee === 0) return { mode: 'free', value: 100 };
    if (base > 0 && legacyFee < base) {
      return { mode: 'amount', value: Math.round(base - legacyFee) };
    }
    return { mode: 'none', value: 0 };
  }

  if (defaultMode === 'free' && base > 0) return { mode: 'free', value: 100 };
  return { mode: 'none', value: 0 };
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

export const STUDY_YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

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

export const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

/** Whether a membership plan comes with a T-shirt, so we only ask for a size when one is needed. */
export function planIncludesTshirt(plan) {
  return /\bt-?\s?shirt|\btee\b/i.test([plan?.name, plan?.duration, ...(plan?.perks || [])].join(' '));
}

export function computeFestPlanPricing(event, planId = '') {
  return computePlanDiscount(event?.standardFee, event?.planDiscounts, planId, {
    allowLegacyIsfFee: true,
    legacyIsfFee: event?.isfFee,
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
    ? computeFestPlanPricing(event, planId || '__legacy__')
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
