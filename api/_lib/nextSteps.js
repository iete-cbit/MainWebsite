/**
 * Builds post-payment / post-registration "Next Steps" payloads containing private
 * custom-labeled group links (WhatsApp groups, rulebooks, Discord, etc.), reporting
 * slots, and important instructions.
 *
 * Called ONLY after payment verification (/api/verify-payment), confirmed free
 * checkout (/api/create-order), seat reservation (/api/submit), or authenticated
 * student lookup (/api/member?action=next-steps).
 */
import { getDhyuthiFestEvents } from '../../src/utils/dhyuthi.js';
import { normalizeGroupLinks } from '../../src/utils/groupLinks.js';
import { makeText } from '../../src/utils/siteText.js';

function dedupeLinks(groups) {
  const seen = new Set();
  const out = [];
  for (const g of groups) {
    const normalized = normalizeGroupLinks([g], '', g?.label || 'Join WhatsApp Group');
    for (const item of normalized) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      out.push(item);
    }
  }
  return out;
}

function findEventAnywhere(content = {}, eventId = '', divisionSlug = '') {
  const allFest = [...getDhyuthiFestEvents(content), ...(content.festEvents || [])];
  if (eventId) {
    const festMatch = allFest.find((e) => e.id === eventId);
    if (festMatch) return { item: festMatch, isRegularEvent: false, divisionSlug: '' };
  }
  const divs = Array.isArray(content.eventDivisions) ? content.eventDivisions : [];
  if (eventId) {
    for (const d of divs) {
      if (divisionSlug && d.slug !== divisionSlug) continue;
      const found = (d.events || []).find((e) => e.id === eventId);
      if (found) return { item: found, isRegularEvent: true, divisionSlug: d.slug };
    }
    for (const d of divs) {
      const found = (d.events || []).find((e) => e.id === eventId);
      if (found) return { item: found, isRegularEvent: true, divisionSlug: d.slug };
    }
  }
  return { item: null, isRegularEvent: false, divisionSlug: divisionSlug || '' };
}

export function resolveNextSteps(record, content = {}) {
  if (!record) return null;
  const about = content.aboutConfig || {};
  const t = makeText(content);

  const base = {
    kind: record.kind,
    referenceId: record.id || '',
    paymentId: record.paymentId || '',
    amount: Number(record.amount || 0),
    isTest: record.paymentMode === 'simulator',
    studentName:
      record.printDetails?.name ||
      record.leader?.name ||
      record.customer?.sscName ||
      record.customer?.name ||
      '',
    rollNo: record.printDetails?.rollNo || record.leader?.rollNo || record.customer?.rollNo || '',
    createdAt: record.paidAt || record.createdAt || new Date().toISOString(),
  };

  if (record.kind === 'fest') {
    const { item: evt, isRegularEvent, divisionSlug } = findEventAnywhere(
      content,
      record.eventId,
      record.divisionSlug
    );
    const labelName = evt?.title || evt?.name || record.eventName || 'Event';
    const recordOverride = record.whatsappLink
      ? [{ label: `Join ${labelName} WhatsApp Group`, url: record.whatsappLink }]
      : [];
    const eventLinks = normalizeGroupLinks(
      evt?.groupLinks,
      evt?.whatsappLink,
      `Join ${labelName} WhatsApp Group`
    );
    const groups = dedupeLinks([...recordOverride, ...eventLinks]);
    const isSeat = record.source === 'seat' || isRegularEvent;

    return {
      ...base,
      badge: isSeat ? 'Event Registration Confirmed' : 'DHYUTHI Registration Confirmed',
      title: `You're registered for ${labelName}!`,
      subtitle: [record.eventDate || evt?.date, record.venue || evt?.venue].filter(Boolean).join(' · '),
      slot: String(record.slot || evt?.defaultSlot || '').trim(),
      instructions: String(record.specialNotes || evt?.instructions || '').trim(),
      whatsappGroups: groups,
      portalHint:
        'You can revisit your entry QR code, instructions, and group links anytime inside the Student Portal or straight from the event page.',
      backTo: isSeat && divisionSlug ? `/events/${divisionSlug}` : '/fest-registrations',
      backLabel: isSeat ? 'Back to Events' : 'Back to Fest Registrations',
    };
  }

  if (record.kind === 'membership') {
    const plan = (content.membershipPlans || []).find((p) => p.id === record.planId) || {};
    const planLinks = normalizeGroupLinks(
      plan.groupLinks,
      plan.whatsappLink,
      plan.name ? `Join ${plan.name} WhatsApp Group` : 'Join Members WhatsApp Group'
    );
    const defaultLinks = normalizeGroupLinks(
      about.membershipGroupLinks,
      about.membershipWhatsappLink,
      'Join IETE–ISF Members WhatsApp Group'
    );
    const groups = dedupeLinks([...planLinks, ...defaultLinks]);
    const instructions = [plan.instructions, about.membershipInstructions]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .join('\n\n');
    return {
      ...base,
      badge: t('shared.confirm.membershipBadge'),
      title: t('shared.confirm.membershipTitle'),
      subtitle: record.planName || plan.name || 'IETE–ISF Membership',
      slot: '',
      instructions,
      whatsappGroups: groups,
      portalHint: t('shared.confirm.membershipHint'),
      backTo: '/membership',
      backLabel: 'Back to Membership',
    };
  }

  if (record.kind === 'merch') {
    const catalog = [...(content.merchProducts || []), ...(content.vaultIds || [])];
    const catalogMap = new Map(catalog.map((p) => [p.id, p]));
    const itemLinks = [];
    const itemInstructions = [];
    for (const line of record.lines || []) {
      const prod = catalogMap.get(line.id);
      if (!prod) continue;
      itemLinks.push(
        ...normalizeGroupLinks(
          prod.groupLinks,
          prod.whatsappLink,
          `Join ${prod.title} WhatsApp Group`
        )
      );
      if (String(prod.instructions || '').trim()) {
        itemInstructions.push(String(prod.instructions).trim());
      }
    }
    const defaultLinks = normalizeGroupLinks(
      about.vaultGroupLinks,
      about.vaultWhatsappLink,
      'Join IETE Vault Updates Group'
    );
    const groups = dedupeLinks([...itemLinks, ...defaultLinks]);
    const instructions = [...itemInstructions, String(about.vaultInstructions || '').trim()]
      .filter(Boolean)
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .join('\n\n');
    return {
      ...base,
      badge: t('shared.confirm.orderBadge'),
      title: t('shared.confirm.orderTitle'),
      subtitle: (record.lines || []).map((l) => `${l.qty}× ${l.title}`).join(' · '),
      slot: t('shared.confirm.orderPickup'),
      instructions,
      whatsappGroups: groups,
      portalHint: t('shared.confirm.orderHint'),
      backTo: '/vault',
      backLabel: 'Back to IETE Vault',
    };
  }

  return null;
}
