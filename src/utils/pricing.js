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

export function priceFest(events, eventId, isIsfMember) {
  const event = events.find((e) => e.id === eventId);
  if (!event) throw new PricingError('Selected fest event is no longer open.');
  const fee = isIsfMember ? event.isfFee : event.standardFee;
  return { event, total: Math.max(0, Number(fee) || 0) };
}
