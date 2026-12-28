/**
 * /api/member?action=...
 *   POST request-otp – { identifier } (Email, Roll No., or ISF ID) -> emails 6-digit OTP
 *   POST verify-otp  – { identifier, code } -> sets signed `iete_member` HttpOnly cookie
 *   GET  me          – returns logged-in member's profile, memberships, validity, fest passes & orders,
 *                      `panel` for team heads and other interview panel members, `meetings` for those
 *                      whose group has online meetings, and `recruitment`: whether they may fill in
 *                      the Executive Board recruitment form
 *                      While a difference is still to pay (dues.js) it only sends `due`
 *   POST update-rollno, update-year, update-profile – also correct the membership in the admin panel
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
  updateStudentCbitStatus,
  updateStudentCollege,
  accountYear,
  getStudentByEmail,
  emailsOn,
  uidOf,
  computeMembershipValidity,
  dueOf,
  safeExternalUrl,
} from './_lib/memberAuth.js';
import { catchUp, changeOwnProfile, changeOwnRoll, changeOwnYear, outdated, requireOpenPortal } from './_lib/dues.js';
import { studentInterview } from './_lib/interviews.js';
import { recruitmentStatus } from './_lib/recruitment.js';
import { feedbackFor, hasCertificate } from './_lib/feedback.js';
import { clearChatCookie } from './_lib/chat.js';
import { clearPanelCookie } from './_lib/panel.js';
import { getDhyuthiFestEvents } from '../src/utils/dhyuthi.js';
import { resolveNextSteps } from './_lib/nextSteps.js';
import { interviewPanel } from '../src/utils/interviewPanel.js';
import { detailsStatus } from '../src/utils/people.js';
import { meetingGroupsOf } from '../src/utils/meetings.js';
import { CBIT_FULL_NAME, CBIT_AISHE_CODE, validateFullCollegeName } from '../src/utils/collegeValidation.js';
import { STUDY_YEARS, currentStudyYear } from '../src/utils/studyYear.js';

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
    processingAt: rec.processingAt || '',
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
      year: STUDY_YEARS[currentStudyYear(rec) - 1] || rec.customer?.year || '',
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
      college: clean(body.college, 140),
      name: clean(body.name, 100),
      year: clean(body.year, 24),
      isCbitStudent: Boolean(body.isCbitStudent),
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
      { 'Set-Cookie': [createMemberCookie(req, account), clearPanelCookie(req)] }
    );
  }

  if (action === 'update-rollno' && req.method === 'POST') {
    const session = requireMember(req);
    const body = await readBody(req);
    const updated = await changeOwnRoll(session, clean(body.rollNo, 30));
    return sendJson(
      res,
      200,
      { ok: true, ...updated },
      { 'Set-Cookie': createMemberCookie(req, updated) }
    );
  }

  if (action === 'update-cbit' && req.method === 'POST') {
    const session = await requireOpenPortal(req);
    const body = await readBody(req);
    const updated = await updateStudentCbitStatus(session, Boolean(body.isCbitStudent));
    return sendJson(res, 200, { ok: true, ...updated });
  }

  if (action === 'update-college' && req.method === 'POST') {
    const session = await requireOpenPortal(req);
    const body = await readBody(req);
    const updated = await updateStudentCollege(session, {
      college: clean(body.college, 140),
      aisheCode: clean(body.aisheCode, 30),
      isCustom: Boolean(body.isCustom),
    });
    return sendJson(
      res,
      200,
      { ok: true, ...updated },
      { 'Set-Cookie': createMemberCookie(req, { email: updated.email, rollNo: updated.rollNo }) }
    );
  }

  if (action === 'update-year' && req.method === 'POST') {
    const session = await requireOpenPortal(req);
    const { year } = await readBody(req);
    return sendJson(res, 200, { ok: true, ...(await changeOwnYear(session, year)) });
  }

  if (action === 'update-profile' && req.method === 'POST') {
    const session = await requireOpenPortal(req);
    const body = await readBody(req);
    const saved = await changeOwnProfile(session, body);
    return sendJson(res, 200, { ok: true, student: saved });
  }

  if (action === 'request-otp' && req.method === 'POST') {
    const body = await readBody(req);
    const identifier = clean(body.identifier, 120);
    if (!identifier) throw httpError(400, 'Enter your Email, Roll No., or ISF Member ID.');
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
      { 'Set-Cookie': [createMemberCookie(req, { email, rollNo }), clearPanelCookie(req)] }
    );
  }

  if (action === 'logout' && req.method === 'POST') {
    return sendJson(res, 200, { authed: false }, { 'Set-Cookie': [clearMemberCookie(req), clearChatCookie(req), clearPanelCookie(req)] });
  }

  if (action === 'next-steps' && req.method === 'GET') {
    const session = await requireOpenPortal(req);
    const { kind, id, eventId } = getQuery(req);
    if (!['fest', 'membership', 'merch'].includes(kind)) {
      throw httpError(400, 'Invalid record kind.');
    }
    const [{ content }, records] = await Promise.all([
      getPublished(),
      hgetall(KINDS[kind]),
    ]);
    const isMine = (rec) => emailsOn(rec).includes(session.email);
    const isPaidStatus = (s) => s === 'paid' || s === 'confirmed';
    const match = records.find(
      (r) =>
        isPaidStatus(r.status) &&
        isMine(r) &&
        ((id && r.id === id) || (kind === 'fest' && eventId && r.eventId === eventId))
    );
    if (!match) {
      throw httpError(404, 'Registration not found for your account.');
    }
    return sendJson(res, 200, { nextSteps: resolveNextSteps(match, content) });
  }

  if (action === 'me' && req.method === 'GET') {
    const session = getMemberSession(req);
    if (!session) return sendJson(res, 200, { authed: false });

    const readMembership = () => Promise.all([hgetall(KINDS.activeMember), hgetall(KINDS.membership), recruitmentStatus(session.email)]);
    const [{ content }, studentAccount, before, allFest, allMerch, allTopups, interview] = await Promise.all([
      getPublished(),
      getStudentByEmail(session.email),
      readMembership(),
      hgetall(KINDS.fest),
      hgetall(KINDS.merch),
      hgetall(KINDS.topup),
      studentInterview(session.email),
    ]);
    const isChanged = await catchUp(studentAccount, [...before[1], ...before[0]]);
    const [allActiveMembers, allMembers, recruitment] = isChanged ? await readMembership() : before;
    const isMe = (p) => p.email && uidOf(p.email) === uidOf(session.email);
    const panelMember = interviewPanel(content).find(isMe) || null;
    const person = content.directory.find((p) => (panelMember ? p.id === panelMember.id : isMe(p)));
    const details = detailsStatus(person);
    const meetings = meetingGroupsOf(person).map((g) => g.name).join(' and ');
    const panel = panelMember && {
      title: panelMember.title, team: panelMember.team, isHead: panelMember.isHead, page: panelMember.isHead ? '/team-head' : '/interview',
    };

    const currentRollNo = studentAccount?.rollNo || session.rollNo || '';
    const isPaidStatus = (s) => s === 'paid' || s === 'confirmed';
    // Only the email proved by the one-time code decides what this person may see. Anyone can type
    // any roll number at sign-up, and the other emails on a record were typed by whoever filled in
    // the form, so neither may be used to pull in further records.
    const isMine = (rec) => emailsOn(rec).includes(session.email);

    // Something is still to pay: nothing of the portal is sent, only what to pay
    const owed = [...allMembers, ...allActiveMembers].find((m) => dueOf(m) && isMine(m));
    if (owed) {
      const name = studentAccount?.name || owed.customer?.sscName || owed.customer?.name || '';
      const { amount, paid, price, year, planName } = owed.due;
      return sendJson(res, 200, {
        authed: true,
        panel,
        details,
        meetings,
        due: { amount, paid, price, year, planName, paidPlan: owed.planName || '', rollNo: owed.customer?.rollNo || '' },
        membershipState: 'dues',
        isMember: true,
        hasActiveMembership: false,
        isCbitStudent: Boolean(studentAccount?.isCbitStudent),
        hasAccount: Boolean(studentAccount),
        studentAccount: { email: session.email, rollNo: currentRollNo, name },
        profile: { email: session.email, rollNo: currentRollNo, name },
      });
    }

    const myAllMembers = allMembers
      .filter(isMine)
      .sort((a, b) => String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || '')));

    const myActiveFromDataset = allActiveMembers
      .filter((m) => isPaidStatus(m.status) && isMine(m))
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
    const acceptedMemberships = memberships.filter((m) => m.hqStatus === 'accepted');
    const hasActiveMembership = acceptedMemberships.some((m) => !m.isExpired);
    const membershipState = hasActiveMembership
      ? 'active'
      : acceptedMemberships.length > 0
      ? 'expired'
      : memberships.some((m) => m.hqStatus !== 'rejected')
      ? 'pending_hq'
      : memberships.some((m) => m.hqStatus === 'rejected')
      ? 'rejected'
      : 'none';

    const festEventMap = new Map([
      ...(content.eventDivisions || []).flatMap((d) =>
        (d.events || []).map((evt) => [evt.id, { ...evt, name: evt.title, divisionSlug: d.slug }])
      ),
      ...(content.festEvents || []).map((evt) => [evt.id, evt]),
      ...getDhyuthiFestEvents(content).map((evt) => [evt.id, evt]),
    ]);

    const myAllFest = allFest
      .filter(isMine)
      .sort((a, b) => String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || '')));

    const feedback = await feedbackFor(myAllFest, content);
    const festRegistrations = myAllFest
      .filter((f) => isPaidStatus(f.status))
      .map((f) => {
        const evt = festEventMap.get(f.eventId);
        const leaderRoll = String(f.leader?.rollNo || f.customer?.rollNo || '').trim().toUpperCase();
        const certTitle = String(f.certificateTitle || '').trim();
        const certUrl = safeExternalUrl(f.certificateUrl || '');
        const { eventId: feedbackId = '', sent = false, locked = false } = feedback.get(f.id) || {};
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
          // Locked: it opens once they gave feedback
          certificateIssued: hasCertificate(f) && !locked,
          certificateLocked: locked,
          certificateTitle: certTitle,
          certificateUrl: locked ? '' : certUrl,
          // Set while they can give feedback on this event
          feedback: feedbackId && { eventId: feedbackId, sent },
          qrPayload: `CBIT-IETE:FEST:${f.id}:${leaderRoll}`,
          paymentId: f.paymentId || '',
          paymentMode: f.paymentMode || 'live',
          createdAt: f.paidAt || f.createdAt,
        };
      });

    const myAllMerch = allMerch
      .filter(isMine)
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
      return sendJson(res, 200, { authed: false, panel, details, meetings });
    }

    const latestFest = festRegistrations[0];
    const latestMerch = paidMerchRaw[0];

    const baseProfile = primary?.customer || {
      name: studentAccount?.name || latestFest?.leader?.name || latestMerch?.customer?.name || '',
      rollNo: currentRollNo || latestFest?.leader?.rollNo || latestMerch?.customer?.rollNo || '',
      email: session.email || latestFest?.leader?.email || latestMerch?.customer?.email || '',
      phone: studentAccount?.phone || latestFest?.leader?.phone || latestMerch?.customer?.phone || '',
      college: studentAccount?.college || latestFest?.college || '',
      officialEmail: studentAccount?.officialEmail || '',
      branch: studentAccount?.branch || '',
      year: accountYear(studentAccount),
      section: studentAccount?.section || '',
      fatherName: studentAccount?.fatherName || '',
      dob: studentAccount?.dob || '',
      address: studentAccount?.address || '',
      wing: '',
      tshirtSize: '',
    };
    const isCbitStudent = Boolean(studentAccount?.isCbitStudent);
    const storedCollege = isCbitStudent
      ? CBIT_FULL_NAME
      : String(studentAccount?.college || baseProfile.college || '').trim().toUpperCase();
    const aisheCode = isCbitStudent
      ? CBIT_AISHE_CODE
      : String(studentAccount?.aisheCode || '').trim().toUpperCase();
    const collegeState = isCbitStudent ? 'Telangana' : String(studentAccount?.collegeState || '');
    const collegeDistrict = isCbitStudent ? 'Ranga Reddy' : String(studentAccount?.collegeDistrict || '');
    const collegeVerified = isCbitStudent ? true : Boolean(studentAccount?.collegeVerified);
    const needsCollege = !isCbitStudent && !aisheCode && !validateFullCollegeName(storedCollege).ok;

    const profile = {
      ...baseProfile,
      email: session.email || baseProfile.email || '',
      rollNo: currentRollNo || baseProfile.rollNo || '',
      name: studentAccount?.name || baseProfile.name || '',
      phone: studentAccount?.phone || baseProfile.phone || '',
      college: storedCollege,
      aisheCode,
      collegeState,
      collegeDistrict,
      collegeVerified,
      officialEmail: studentAccount?.officialEmail || baseProfile.officialEmail || '',
      branch: studentAccount?.branch || baseProfile.branch || '',
      year: accountYear(studentAccount) || baseProfile.year || '',
      section: studentAccount?.section || baseProfile.section || '',
      fatherName: studentAccount?.fatherName || baseProfile.fatherName || '',
      dob: studentAccount?.dob || baseProfile.dob || '',
      address: studentAccount?.address || baseProfile.address || '',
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
      .filter((f) => !f.certificateIssued && !f.certificateLocked)
      .map((f) => ({ id: f.id, eventName: f.eventName, eventDate: f.eventDate }));

    // Build unified Payment History across Membership, Fest Events & Merch (including pending/cancelled attempts)
    const topupsOf = (m) => (m.topups || []).reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const payments = [
      ...allTopups.filter(isMine).map((t) => ({
        id: t.id,
        category: 'membership',
        categoryLabel: 'Membership',
        title: `Difference for the ${t.year} plan`,
        subtitle: t.planName || '',
        amount: Number(t.amount || 0),
        subtotal: null,
        discount: null,
        status: t.status || 'pending',
        paymentId: t.paymentId || '',
        paymentMode: t.paymentMode || 'live',
        createdAt: t.paidAt || t.createdAt || '',
      })),
      ...myAllMembers.map((m) => ({
        id: m.id,
        category: 'membership',
        categoryLabel: 'Membership',
        title: m.planName || 'IETE-ISF Membership',
        subtitle: [m.customer?.wing, m.customer?.year].filter(Boolean).join(' · ') || 'Student Forum Membership',
        amount: Number(m.amount || 0) - topupsOf(m), // the rest has its own line
        subtotal: null,
        discount: null,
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
      panel,
      details,
      meetings,
      isMember: memberships.length > 0,
      hasActiveMembership,
      membershipState,
      isCbitStudent,
      needsCollege,
      hasAccount: Boolean(studentAccount),
      studentAccount: {
        email: session.email,
        rollNo: currentRollNo,
        name: profile.name,
        phone: profile.phone,
        college: profile.college,
        aisheCode,
        collegeState,
        collegeDistrict,
        collegeVerified,
        officialEmail: profile.officialEmail,
        branch: profile.branch,
        year: profile.year,
        section: profile.section,
        fatherName: profile.fatherName,
        dob: profile.dob,
        address: profile.address,
        isCbitStudent,
        needsCollege,
        hasAccount: Boolean(studentAccount),
      },
      profile,
      interview,
      recruitment,
      isExecutiveBoard: interview?.result === 'selected',
      activeMembership: primary,
      outdated: primary && outdated([...allMembers, ...allActiveMembers].find((m) => m.id === primary.id), studentAccount),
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
