/**
 * Builds post-payment / post-registration "Next Steps" payloads containing private
 * custom-labeled group links (WhatsApp groups, rulebooks, Discord, etc.), reporting
 * slots, and important instructions.
 *
 * Everything comes from the content as it is now: the admin types each link and instruction once, and
 * the confirmation page and the student portal both show them from here.
 *
 * Called ONLY after payment verification (/api/verify-payment), confirmed free
 * checkout (/api/create-order), seat reservation (/api/submit), or authenticated
 * student lookup (/api/member?action=next-steps).
 */
import { eventFacts, findEvent } from '../../src/utils/events.js';
import { planNameOf } from '../../src/utils/plans.js';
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
    const { event: evt, isFest, divisionSlug = record.divisionSlug || '' } = findEvent(content, record.eventId, record.divisionSlug) || {};
    const { eventName: labelName, eventDate, venue } = eventFacts(record, content);
    const recordOverride = record.whatsappLink
      ? [{ label: `Join ${labelName} WhatsApp Group`, url: record.whatsappLink }]
      : [];
    const eventLinks = normalizeGroupLinks(evt?.groupLinks, '', `Join ${labelName} WhatsApp Group`);
    const groups = dedupeLinks([...recordOverride, ...eventLinks]);
    const isSeat = record.source === 'seat' || Boolean(evt && !isFest);
    const note = String(record.specialNotes || '').trim();

    return {
      ...base,
      badge: isSeat ? 'Event Registration Confirmed' : `${t('home.fest.title')} Registration Confirmed`,
      title: `You're registered for ${labelName}!`,
      subtitle: [eventDate, venue].filter(Boolean).join(' · '),
      slot: String(record.slot || evt?.defaultSlot || '').trim(),
      instructions: [String(evt?.instructions || '').trim(), note && `Note for your team: ${note}`].filter(Boolean).join('\n\n'),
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
      '',
      plan.name ? `Join ${plan.name} WhatsApp Group` : 'Join Members WhatsApp Group'
    );
    const defaultLinks = normalizeGroupLinks(
      about.membershipGroupLinks,
      '',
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
      subtitle: planNameOf(record, content.membershipPlans) || 'IETE–ISF Membership',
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
          '',
          `Join ${prod.title} WhatsApp Group`
        )
      );
      if (String(prod.instructions || '').trim()) {
        itemInstructions.push(String(prod.instructions).trim());
      }
    }
    const defaultLinks = normalizeGroupLinks(
      about.vaultGroupLinks,
      '',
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
