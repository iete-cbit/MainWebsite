/**
 * /api/member?action=...
 *   POST request-otp – { identifier } (Email, Roll No., or ISF ID) -> emails 6-digit OTP
 *   POST verify-otp  – { identifier, code } -> sets signed `iete_member` HttpOnly cookie
 *   GET  me          – returns logged-in member's profile, memberships, validity, fest passes & orders
 *   POST logout      – clears `iete_member` cookie
 */
import { route, sendJson, readBody, httpError, getQuery, clean } from './_lib/http.js';
import { getPublished } from './_lib/content.js';
import { hgetall } from './_lib/store.js';
import { KINDS } from './_lib/records.js';
import {
  getMemberSession,
  createMemberCookie,
  clearMemberCookie,
  requestMemberOtp,
  verifyMemberOtp,
  computeMembershipValidity,
  safeExternalUrl,
} from './_lib/memberAuth.js';

function sanitizeMembership(rec, planObj) {
  const validity = computeMembershipValidity(rec, planObj);
  return {
    id: rec.id,
    planId: rec.planId || '',
    planName: rec.planName || planObj?.name || 'IETE-ISF Membership',
    amount: rec.amount || 0,
    paymentId: rec.paymentId || '',
    paymentMode: rec.paymentMode || 'live',
    status: rec.status,
    cardIssued: Boolean(rec.cardIssued),
    certificateIssued: Boolean(rec.certificateIssued),
    certificateTitle: String(rec.certificateTitle || '').trim(),
    certificateUrl: safeExternalUrl(rec.certificateUrl || ''),
    customer: {
      name: rec.customer?.name || '',
      rollNo: rec.customer?.rollNo || '',
      branch: rec.customer?.branch || '',
      year: rec.customer?.year || '',
      email: rec.customer?.email || '',
      phone: rec.customer?.phone || '',
      wing: rec.customer?.wing || '',
      tshirtSize: rec.customer?.tshirtSize || '',
    },
    perks: planObj?.perks || [],
    ...validity,
  };
}

export default route(async (req, res) => {
  const { action } = getQuery(req);

  if (action === 'request-otp' && req.method === 'POST') {
    const body = await readBody(req);
    const identifier = clean(body.identifier, 120);
    if (!identifier) throw httpError(400, 'Enter your Email, CBIT Roll No., or ISF Member ID.');
    const result = await requestMemberOtp(req, identifier);
    return sendJson(res, 200, result);
  }

  if (action === 'verify-otp' && req.method === 'POST') {
    const body = await readBody(req);
    const identifier = clean(body.identifier, 120);
    const code = clean(body.code, 10);
    if (!identifier || !/^\d{6}$/.test(code)) {
      throw httpError(400, 'Enter the 6-digit code sent to your email.');
    }
    const { email, rollNo } = await verifyMemberOtp(req, identifier, code);
    return sendJson(
      res,
      200,
      { ok: true, authed: true },
      { 'Set-Cookie': createMemberCookie(req, { email, rollNo }) }
    );
  }

  if (action === 'logout' && req.method === 'POST') {
    return sendJson(res, 200, { authed: false }, { 'Set-Cookie': clearMemberCookie(req) });
  }

  if (action === 'me' && req.method === 'GET') {
    const session = getMemberSession(req);
    if (!session) return sendJson(res, 200, { authed: false });

    const [{ content }, allMembers, allFest, allMerch] = await Promise.all([
      getPublished(),
      hgetall(KINDS.membership),
      hgetall(KINDS.fest),
      hgetall(KINDS.merch),
    ]);

    const isPaidStatus = (s) => s === 'paid' || s === 'confirmed';
    const matchesPerson = (rec, emailSet, rollSet) => {
      const email = String(rec.customer?.email || rec.leader?.email || '').trim().toLowerCase();
      const roll = String(rec.customer?.rollNo || rec.leader?.rollNo || '').trim().toUpperCase();
      return emailSet.has(email) || (roll && rollSet.has(roll));
    };

    const seedEmails = new Set([session.email].filter(Boolean));
    const seedRolls = new Set([session.rollNo].filter(Boolean));

    const myAllMembers = allMembers
      .filter((m) => matchesPerson(m, seedEmails, seedRolls))
      .sort((a, b) => String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || '')));

    const myMemberships = myAllMembers.filter((m) => isPaidStatus(m.status));

    const planMap = new Map((content.membershipPlans || []).map((p) => [p.id, p]));
    const memberships = myMemberships.map((m) => sanitizeMembership(m, planMap.get(m.planId)));
    const primary = memberships[0] || null;

    const rollSet = new Set(
      [
        session.rollNo,
        ...memberships.map((m) => m.customer.rollNo.toUpperCase()),
      ].filter(Boolean)
    );
    const emailSet = new Set(
      [
        session.email,
        ...memberships.map((m) => m.customer.email.toLowerCase()),
      ].filter(Boolean)
    );

    const festEventMap = new Map((content.festEvents || []).map((evt) => [evt.id, evt]));

    const myAllFest = allFest
      .filter((f) => matchesPerson(f, emailSet, rollSet))
      .sort((a, b) => String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || '')));

    const festRegistrations = myAllFest
      .filter((f) => isPaidStatus(f.status))
      .map((f) => {
        const evt = festEventMap.get(f.eventId);
        const leaderRoll = String(f.leader?.rollNo || f.customer?.rollNo || '').trim().toUpperCase();
        const certTitle = String(f.certificateTitle || '').trim();
        const certUrl = safeExternalUrl(f.certificateUrl || '');
        const certIssued = Boolean(f.certificateIssued || certUrl || f.checkedIn);
        return {
          id: f.id,
          eventId: f.eventId || '',
          eventName: f.eventName || evt?.name || 'Fest Event',
          eventDate: f.eventDate || evt?.date || '',
          eventTime: evt?.time || '',
          venue: f.venue || evt?.venue || '',
          teamName: f.teamName || '',
          college: f.college || '',
          track: f.track || '',
          leader: {
            name: f.leader?.name || f.customer?.name || '',
            rollNo: leaderRoll,
            email: f.leader?.email || f.customer?.email || '',
            phone: f.leader?.phone || f.customer?.phone || '',
          },
          teammates: Array.isArray(f.teammates) ? f.teammates : [],
          amount: f.amount || 0,
          isIsfMember: Boolean(f.isIsfMember),
          checkedIn: Boolean(f.checkedIn),
          slot: String(f.slot || evt?.defaultSlot || '').trim(),
          whatsappLink: safeExternalUrl(f.whatsappLink || evt?.whatsappLink || ''),
          eventInstructions: String(evt?.instructions || '').trim(),
          specialNotes: String(f.specialNotes || '').trim(),
          certificateIssued: certIssued,
          certificateTitle: certTitle,
          certificateUrl: certUrl,
          qrPayload: `CBIT-IETE:FEST:${f.id}:${leaderRoll}`,
          paymentId: f.paymentId || '',
          paymentMode: f.paymentMode || 'live',
          createdAt: f.paidAt || f.createdAt,
        };
      });

    const myAllMerch = allMerch
      .filter((o) => matchesPerson(o, emailSet, rollSet))
      .sort((a, b) => String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || '')));

    const paidMerchRaw = myAllMerch.filter((o) => isPaidStatus(o.status));
    const merchOrders = paidMerchRaw.map((o) => ({
      id: o.id,
      lines: o.lines || [],
      amount: o.amount,
      fulfilment: o.fulfilment || 'to_collect',
      paymentId: o.paymentId || '',
      createdAt: o.paidAt || o.createdAt,
    }));

    if (!memberships.length && !festRegistrations.length && !merchOrders.length) {
      return sendJson(res, 200, { authed: false });
    }

    const latestFest = festRegistrations[0];
    const latestMerch = paidMerchRaw[0];

    const profile = primary?.customer || {
      name: latestFest?.leader?.name || latestMerch?.customer?.name || '',
      rollNo: latestFest?.leader?.rollNo || latestMerch?.customer?.rollNo || session.rollNo || '',
      email: latestFest?.leader?.email || latestMerch?.customer?.email || session.email || '',
      phone: latestFest?.leader?.phone || latestMerch?.customer?.phone || '',
      branch: '',
      year: '',
      wing: '',
      tshirtSize: '',
    };

    // Build unified Certificates list (Membership + Checked-in / Issued Event Certificates)
    const certificates = [
      ...memberships.map((m) => ({
        id: `CERT-${m.id}`,
        recordId: m.id,
        type: 'membership',
        badge: 'Membership Certificate',
        title: m.certificateTitle || 'Certificate of Membership',
        subtitle: m.planName,
        recipientName: m.customer.name || profile.name || 'Student Member',
        rollNo: m.customer.rollNo || profile.rollNo || '',
        issuedAt: m.takenAt,
        expiresAt: m.expiresAt,
        eventDate: '',
        teamName: '',
        track: '',
        wing: m.customer.wing || '',
        fileUrl: m.certificateUrl || '',
      })),
      ...festRegistrations
        .filter((f) => f.certificateIssued)
        .map((f) => ({
          id: `CERT-${f.id}`,
          recordId: f.id,
          type: 'event',
          badge: f.certificateTitle ? 'Event Certificate' : 'Participation Certificate',
          title: f.certificateTitle || 'Certificate of Participation',
          subtitle: f.eventName,
          recipientName: f.leader.name || profile.name || 'Participant',
          rollNo: f.leader.rollNo || profile.rollNo || '',
          issuedAt: f.createdAt,
          expiresAt: '',
          eventDate: f.eventDate,
          teamName: f.teamName,
          track: f.track,
          wing: '',
          fileUrl: f.certificateUrl || '',
        })),
    ].sort((a, b) => String(b.issuedAt || '').localeCompare(String(a.issuedAt || '')));

    const pendingCertificates = festRegistrations
      .filter((f) => !f.certificateIssued)
      .map((f) => ({ id: f.id, eventName: f.eventName, eventDate: f.eventDate }));

    // Build unified Payment History across Membership, Fest Events & Merch (including pending/cancelled attempts)
    const payments = [
      ...myAllMembers.map((m) => ({
        id: m.id,
        category: 'membership',
        categoryLabel: 'Membership',
        title: m.planName || 'IETE-ISF Membership',
        subtitle: [m.customer?.wing, m.customer?.year].filter(Boolean).join(' · ') || 'Student Forum Membership',
        amount: Number(m.amount || 0),
        subtotal: null,
        discount: null,
        promoCode: '',
        status: m.status || 'pending',
        paymentId: m.paymentId || '',
        paymentMode: m.paymentMode || (Number(m.amount || 0) === 0 ? 'free' : 'live'),
        createdAt: m.paidAt || m.createdAt || '',
      })),
      ...myAllFest.map((f) => ({
        id: f.id,
        category: 'fest',
        categoryLabel: 'Fest Event',
        title: f.eventName || festEventMap.get(f.eventId)?.name || 'Fest Event Registration',
        subtitle: [f.teamName && `Team: ${f.teamName}`, f.track].filter(Boolean).join(' · ') || 'Event Registration',
        amount: Number(f.amount || 0),
        subtotal: null,
        discount: null,
        promoCode: '',
        status: f.status || 'pending',
        paymentId: f.paymentId || '',
        paymentMode:
          Number(f.amount || 0) === 0
            ? 'free'
            : f.paymentMode || 'live',
        createdAt: f.paidAt || f.createdAt || '',
      })),
      ...myAllMerch.map((o) => ({
        id: o.id,
        category: 'merch',
        categoryLabel: 'Merch Order',
        title:
          (o.lines || []).length > 0
            ? (o.lines || []).map((l) => `${l.qty}× ${l.title}`).join(', ')
            : 'Club Merch Order',
        subtitle:
          (o.lines || []).length > 0
            ? (o.lines || []).map((l) => [l.size, l.color].filter(Boolean).join(' / ')).filter(Boolean).join(', ')
            : 'CBIT IETE Store',
        amount: Number(o.amount || 0),
        subtotal: o.subtotal != null ? Number(o.subtotal) : null,
        discount: o.discount != null ? Number(o.discount) : null,
        promoCode: o.promoCode || '',
        status: o.status || 'pending',
        paymentId: o.paymentId || '',
        paymentMode: o.paymentMode || 'live',
        createdAt: o.paidAt || o.createdAt || '',
      })),
    ].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const paidPayments = payments.filter((x) => isPaidStatus(x.status));
    const paymentSummary = {
      totalPaid: paidPayments.reduce((sum, x) => sum + Number(x.amount || 0), 0),
      paidCount: paidPayments.length,
      pendingCount: payments.filter((x) => x.status === 'pending').length,
    };

    return sendJson(res, 200, {
      authed: true,
      isMember: memberships.length > 0,
      profile,
      activeMembership: primary,
      memberships,
      festRegistrations,
      merchOrders,
      certificates,
      pendingCertificates,
      payments,
      paymentSummary,
    });
  }

  throw httpError(400, 'Unknown member action.');
});
