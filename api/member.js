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
  requireMember,
  createMemberCookie,
  clearMemberCookie,
  requestMemberOtp,
  verifyMemberOtp,
  requestSignupOtp,
  verifySignupOtp,
  updateStudentRollNo,
  getStudentByEmail,
  normalizeRollNo,
  computeMembershipValidity,
  safeExternalUrl,
} from './_lib/memberAuth.js';

function sanitizeMembership(rec, planObj, fromActiveDataset = false) {
  const validity = computeMembershipValidity(rec, planObj);
  const hqStatus = fromActiveDataset ? 'accepted' : rec.hqStatus || 'applied';
  return {
    id: rec.id,
    ieteMemberId: String(rec.ieteMemberId || '').trim(),
    planId: rec.planId || '',
    planName: rec.planName || planObj?.name || 'IETE-ISF Membership',
    amount: rec.amount || 0,
    paymentId: rec.paymentId || '',
    paymentMode: rec.paymentMode || 'live',
    status: rec.status,
    hqStatus,
    appliedAt: rec.appliedAt || rec.paidAt || rec.createdAt || '',
    acceptedAt: rec.acceptedAt || rec.activatedAt || '',
    rejectedAt: rec.rejectedAt || '',
    rejectionReason: String(rec.rejectionReason || '').trim(),
    cardIssued: Boolean(rec.cardIssued),
    certificateIssued: Boolean(rec.certificateIssued),
    certificateTitle: String(rec.certificateTitle || '').trim(),
    certificateUrl: safeExternalUrl(rec.certificateUrl || ''),
    customer: {
      name: rec.customer?.sscName || rec.customer?.name || '',
      sscName: rec.customer?.sscName || rec.customer?.name || '',
      officialEmail: rec.customer?.officialEmail || '',
      rollNo: rec.customer?.rollNo || '',
      fatherName: rec.customer?.fatherName || '',
      dob: rec.customer?.dob || '',
      address: rec.customer?.address || '',
      branch: rec.customer?.branch || '',
      section: rec.customer?.section || '',
      year: rec.customer?.year || '',
      email: rec.customer?.email || '',
      phone: rec.customer?.phone || '',
      aadharName: rec.customer?.aadharName || '',
      aadharMasked: rec.customer?.aadharMasked || '',
      wing: rec.customer?.wing || '',
      tshirtSize: rec.customer?.tshirtSize || '',
    },
    perks: planObj?.perks || [],
    ...validity,
  };
}

export default route(async (req, res) => {
  const { action } = getQuery(req);

  if (action === 'signup-request-otp' && req.method === 'POST') {
    const body = await readBody(req);
    const result = await requestSignupOtp(req, {
      email: clean(body.email, 160),
      rollNo: clean(body.rollNo, 30),
      name: clean(body.name, 100),
    });
    return sendJson(res, 200, result);
  }

  if (action === 'signup-verify-otp' && req.method === 'POST') {
    const body = await readBody(req);
    const email = clean(body.email, 160);
    const code = clean(body.code, 10);
    if (!email || !/^\d{6}$/.test(code)) {
      throw httpError(400, 'Enter the 6-digit verification code sent to your email.');
    }
    const account = await verifySignupOtp(req, { email, code });
    return sendJson(
      res,
      200,
      { ok: true, authed: true, ...account },
      { 'Set-Cookie': createMemberCookie(req, account) }
    );
  }

  if (action === 'update-rollno' && req.method === 'POST') {
    const session = requireMember(req);
    const body = await readBody(req);
    const updated = await updateStudentRollNo(session, clean(body.rollNo, 30));
    return sendJson(
      res,
      200,
      { ok: true, ...updated },
      { 'Set-Cookie': createMemberCookie(req, updated) }
    );
  }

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

    const [{ content }, studentAccount, allActiveMembers, allMembers, allFest, allMerch] = await Promise.all([
      getPublished(),
      getStudentByEmail(session.email),
      hgetall(KINDS.activeMember),
      hgetall(KINDS.membership),
      hgetall(KINDS.fest),
      hgetall(KINDS.merch),
    ]);

    const currentRollNo = studentAccount?.rollNo || session.rollNo || '';
    const isPaidStatus = (s) => s === 'paid' || s === 'confirmed';
    const matchesPerson = (rec, emailSet, rollNormSet) => {
      const email = String(rec.customer?.email || rec.leader?.email || '').trim().toLowerCase();
      const rNorm = normalizeRollNo(rec.customer?.rollNo || rec.leader?.rollNo || '');
      return emailSet.has(email) || (rNorm && rollNormSet.has(rNorm));
    };

    const seedEmails = new Set([session.email].filter(Boolean));
    const seedRollNorms = new Set([normalizeRollNo(currentRollNo)].filter(Boolean));

    const myAllMembers = allMembers
      .filter((m) => matchesPerson(m, seedEmails, seedRollNorms))
      .sort((a, b) => String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || '')));

    const myActiveFromDataset = allActiveMembers
      .filter((m) => isPaidStatus(m.status) && matchesPerson(m, seedEmails, seedRollNorms))
      .sort((a, b) => String(b.acceptedAt || b.createdAt || '').localeCompare(String(a.acceptedAt || a.createdAt || '')));

    const activeIds = new Set(myActiveFromDataset.map((m) => m.applicationId || m.id));
    const planMap = new Map((content.membershipPlans || []).map((p) => [p.id, p]));

    const myMemberships = [
      ...myActiveFromDataset.map((m) => sanitizeMembership(m, planMap.get(m.planId), true)),
      ...myAllMembers
        .filter((m) => isPaidStatus(m.status) && !activeIds.has(m.id))
        .map((m) => sanitizeMembership(m, planMap.get(m.planId), m.hqStatus === 'accepted')),
    ];

    const memberships = myMemberships;
    const primary = memberships.find((m) => m.hqStatus === 'accepted') || memberships[0] || null;
    const hasActiveMembership = memberships.some((m) => m.hqStatus === 'accepted');

    const rollNormSet = new Set(
      [
        normalizeRollNo(currentRollNo),
        ...memberships.map((m) => normalizeRollNo(m.customer.rollNo)),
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
      .filter((f) => matchesPerson(f, emailSet, rollNormSet))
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
      .filter((o) => matchesPerson(o, emailSet, rollNormSet))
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

    if (!studentAccount && !memberships.length && !festRegistrations.length && !merchOrders.length) {
      return sendJson(res, 200, { authed: false });
    }

    const latestFest = festRegistrations[0];
    const latestMerch = paidMerchRaw[0];

    const baseProfile = primary?.customer || {
      name: studentAccount?.name || latestFest?.leader?.name || latestMerch?.customer?.name || '',
      rollNo: currentRollNo || latestFest?.leader?.rollNo || latestMerch?.customer?.rollNo || '',
      email: session.email || latestFest?.leader?.email || latestMerch?.customer?.email || '',
      phone: latestFest?.leader?.phone || latestMerch?.customer?.phone || '',
      branch: '',
      year: '',
      wing: '',
      tshirtSize: '',
    };
    const profile = {
      ...baseProfile,
      email: session.email || baseProfile.email || '',
      rollNo: currentRollNo || baseProfile.rollNo || '',
      name: baseProfile.name || studentAccount?.name || '',
    };

    // Build unified Certificates list (Accepted/Active Membership + Checked-in / Issued Event Certificates)
    const certificates = [
      ...memberships
        .filter((m) => m.hqStatus === 'accepted' || m.certificateIssued || m.certificateUrl)
        .map((m) => ({
          id: `CERT-${m.ieteMemberId || m.id}`,
          recordId: m.id,
          type: 'membership',
          badge: 'Membership Certificate',
          title: m.certificateTitle || 'Certificate of Membership',
          subtitle: m.planName,
          recipientName: m.customer.name || profile.name || 'Student Member',
          rollNo: m.customer.rollNo || profile.rollNo || '',
          issuedAt: m.acceptedAt || m.takenAt,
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
      hasActiveMembership,
      hasAccount: Boolean(studentAccount),
      studentAccount: {
        email: session.email,
        rollNo: currentRollNo,
        name: profile.name,
        hasAccount: Boolean(studentAccount),
      },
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
