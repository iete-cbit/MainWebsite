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

    const myMemberships = allMembers
      .filter((m) => {
        if (m.status !== 'paid' && m.status !== 'confirmed') return false;
        const mEmail = String(m.customer?.email || '').trim().toLowerCase();
        const mRoll = String(m.customer?.rollNo || '').trim().toUpperCase();
        return mEmail === session.email || (session.rollNo && mRoll === session.rollNo);
      })
      .sort((a, b) => String(b.paidAt || b.createdAt).localeCompare(String(a.paidAt || a.createdAt)));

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

    const festRegistrations = allFest
      .filter((f) => {
        if (f.status !== 'paid' && f.status !== 'confirmed') return false;
        const fEmail = String(f.leader?.email || f.customer?.email || '').trim().toLowerCase();
        const fRoll = String(f.leader?.rollNo || f.customer?.rollNo || '').trim().toUpperCase();
        return emailSet.has(fEmail) || (fRoll && rollSet.has(fRoll));
      })
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((f) => {
        const evt = festEventMap.get(f.eventId);
        const leaderRoll = String(f.leader?.rollNo || f.customer?.rollNo || '').trim().toUpperCase();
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
          qrPayload: `CBIT-IETE:FEST:${f.id}:${leaderRoll}`,
          paymentId: f.paymentId || '',
          paymentMode: f.paymentMode || 'live',
          createdAt: f.paidAt || f.createdAt,
        };
      });

    const merchOrders = allMerch
      .filter((o) => {
        if (o.status !== 'paid' && o.status !== 'confirmed') return false;
        const oEmail = String(o.customer?.email || '').trim().toLowerCase();
        const oRoll = String(o.customer?.rollNo || '').trim().toUpperCase();
        return emailSet.has(oEmail) || (oRoll && rollSet.has(oRoll));
      })
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((o) => ({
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
    const latestMerch = allMerch
      .filter((o) => {
        if (o.status !== 'paid' && o.status !== 'confirmed') return false;
        const oEmail = String(o.customer?.email || '').trim().toLowerCase();
        const oRoll = String(o.customer?.rollNo || '').trim().toUpperCase();
        return emailSet.has(oEmail) || (oRoll && rollSet.has(oRoll));
      })
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];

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

    return sendJson(res, 200, {
      authed: true,
      isMember: memberships.length > 0,
      profile,
      activeMembership: primary,
      memberships,
      festRegistrations,
      merchOrders,
    });
  }

  throw httpError(400, 'Unknown member action.');
});
