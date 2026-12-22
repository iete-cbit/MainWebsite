/**
 * Shared pricing rules. Used by the browser to show totals and by the server
 * (/api/create-order) to compute the amount actually charged, so a visitor can
 * never change the price they pay by editing the page.
 */

export const PROMO_CODES = {
  IETE15: 0.15,
};

export class PricingError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

export function promoRate(code) {
  if (!code) return 0;
  return PROMO_CODES[String(code).trim().toUpperCase()] || 0;
}

export function priceMerch(products, items, promoCode) {
  if (!Array.isArray(items) || items.length === 0) throw new PricingError('Your bag is empty.');
  if (items.length > 30) throw new PricingError('Too many different items in one order.');

  const lines = items.map((item) => {
    const product = products.find((p) => p.id === item.id);
    if (!product) throw new PricingError('An item in your bag is no longer available. Please remove it.');
    const qty = Math.floor(Number(item.qty));
    if (!Number.isFinite(qty) || qty < 1 || qty > 20) throw new PricingError('Invalid quantity in bag.');
    if (product.sizes?.length && !product.sizes.includes(item.size)) {
      throw new PricingError(`Size ${item.size} is not available for ${product.title}.`);
    }
    if (product.colors?.length && !product.colors.includes(item.color)) {
      throw new PricingError(`Colour ${item.color} is not available for ${product.title}.`);
    }
    const unitPrice = Number(product.price) || 0;
    return {
      id: product.id,
      title: product.title,
      size: item.size || '',
      color: item.color || '',
      qty,
      unitPrice,
      lineTotal: unitPrice * qty,
    };
  });

  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const rate = promoRate(promoCode);
  const discount = Math.round(subtotal * rate);
  return {
    lines,
    subtotal,
    discount,
    promoCode: rate ? String(promoCode).trim().toUpperCase() : '',
    total: Math.max(0, subtotal - discount),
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
  return { plan, total: Math.max(0, Number(plan.price) || 0) };
}

export const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

/** Whether a membership plan comes with a T-shirt, so we only ask for a size when one is needed. */
export function planIncludesTshirt(plan) {
  return /\bt-?\s?shirt|\btee\b/i.test([plan?.name, plan?.duration, ...(plan?.perks || [])].join(' '));
}

/**
 * Computes the fest registration fee for a specific membership plan using
 * `event.planDiscounts[planId]` ({ mode: 'percent' | 'amount' | 'free' | 'none', value }).
 * Falls back cleanly to legacy `event.isfFee` if no per-plan rule is set.
 */
export function computeFestPlanPricing(event, planId = '') {
  const standardFee = Math.max(0, Number(event?.standardFee) || 0);
  if (!planId) {
    return {
      standardFee,
      discountAmount: 0,
      finalFee: standardFee,
      hasDiscount: false,
      label: '',
    };
  }

  const rule = event?.planDiscounts?.[planId];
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

  // Legacy fallback when an event only configured `isfFee`
  const legacyFee = Math.max(0, Number(event?.isfFee) || 0);
  const discountAmount = Math.max(0, standardFee - legacyFee);
  return {
    standardFee,
    discountAmount,
    finalFee: legacyFee,
    hasDiscount: discountAmount > 0,
    label: legacyFee === 0 && discountAmount > 0 ? 'Free' : discountAmount > 0 ? `₹${discountAmount} off` : '',
  };
}

export function priceFest(events, eventId, opts = false) {
  const event = events.find((e) => e.id === eventId);
  if (!event) throw new PricingError('Selected fest event is no longer open.');
  const isObj = opts && typeof opts === 'object';
  const isIsfMember = isObj ? Boolean(opts.isIsfMember) : Boolean(opts);
  const planId = isObj ? String(opts.planId || '') : '';

  if (!isIsfMember) {
    const standardFee = Math.max(0, Number(event.standardFee) || 0);
    return { event, total: standardFee, standardFee, discountAmount: 0, label: '' };
  }
  const priced = computeFestPlanPricing(event, planId || '__legacy__');
  return {
    event,
    total: priced.finalFee,
    standardFee: priced.standardFee,
    discountAmount: priced.discountAmount,
    label: priced.label,
  };
}
