/**
 * POST /api/create-order
 *
 * Starts a checkout for a merch order, a membership or a fest registration.
 * The server looks up the real price from the published website content, saves a
 * pending record, and (when Razorpay keys are set) creates the Razorpay order.
 *
 * Body: { kind: 'merch' | 'membership' | 'fest', ...details }
 */
import crypto from 'node:crypto';
import { route, sendJson, readBody, httpError, clean, isEmail, makeId, clientIp } from './_lib/http.js';
import { getPublished } from './_lib/content.js';
import { incrWithTtl, hgetall } from './_lib/store.js';
import { saveRecord, publicReceipt } from './_lib/records.js';
import { resolveNextSteps } from './_lib/nextSteps.js';
import { sendRecordConfirmationEmails } from './_lib/brevo.js';
import { paymentMode, publicKeyId, createRazorpayOrder } from './_lib/razorpay.js';
import { verifyKycToken, formatAadhar, maskAadhar } from './_lib/gdrive.js';
import { isExecutiveBoard } from './_lib/interviews.js';
import {
  getDhyuthiFestEvents,
  normalizeFormConfig,
  validateAndCleanCustomAnswers,
} from '../src/utils/dhyuthi.js';
import { formatEventDate } from '../src/utils/eventDetails.js';
import { makeText } from '../src/utils/siteText.js';
import {
  accountYear, getActiveMembershipStatus, getMemberSession, getStudentByEmail, normalizeEmail, normalizeRollNo, updateStudentRollNo, updateStudentYear,
} from './_lib/memberAuth.js';
import { buildTopup } from './_lib/dues.js';
import { keepEmails, refuseSecondApplication } from './_lib/memberships.js';
import {
  priceMerch,
  priceMembership,
  priceFest,
  planIncludesTshirt,
  planMatchesYear,
  normalizeStudyYear,
  PricingError,
} from '../src/utils/pricing.js';
import { rollMismatch } from '../src/utils/studyYear.js';

function requireFields(obj, fields) {
  for (const [key, label] of fields) {
    if (!clean(obj?.[key])) throw httpError(400, `Please enter ${label}.`);
  }
}

async function buildMerch(body, content, { session, student } = {}) {
  // The IETE Vault (merch and IDs) is only for the published Executive Board of the current round.
  if (!session?.email) {
    throw httpError(401, 'Please sign in first. The IETE Vault is only for Executive Board members.');
  }
  const eb = await isExecutiveBoard(session.email);
  if (!eb) {
    throw httpError(403, 'Only Executive Board members can buy from the IETE Vault.');
  }
  const printName = clean(body.customer?.printName || body.customer?.name, 80);
  const customer = {
    name: printName,
    printName,
    rollNo: clean(body.customer?.rollNo, 30),
    email: clean(body.customer?.email, 120),
    phone: clean(body.customer?.phone, 20),
  };
  requireFields(customer, [
    ['name', 'the name to print on your ID card / merch'],
    ['rollNo', 'the roll number to print on your ID card / merch'],
    ['email', 'your email'],
  ]);
  const items = (Array.isArray(body.items) ? body.items : []).map((i) => ({
    id: clean(i.id, 80),
    size: clean(i.size, 20),
    color: clean(i.color, 60),
    qty: i.qty,
  }));

  let isActiveMember = false;
  let activePlanId = '';
  let activePlanName = '';
  if (session?.email) {
    const planMap = new Map((content.membershipPlans || []).map((p) => [p.id, p]));
    const status = await getActiveMembershipStatus(session.email, planMap);
    if (status.active && status.membership) {
      const matchesAccount =
        normalizeEmail(customer.email) === normalizeEmail(session.email) ||
        (student?.rollNo && normalizeRollNo(customer.rollNo) === normalizeRollNo(student.rollNo));
      if (matchesAccount) {
        isActiveMember = true;
        activePlanId = String(status.membership.planId || '');
        activePlanName = String(status.membership.planName || 'IETE-ISF Membership');
      }
    }
  }

  const priced = priceMerch([...(content.merchProducts || []), ...(content.vaultIds || [])], items, {
    isActiveMember,
    activePlanId,
  });
  return {
    id: makeId('MERCH'),
    kind: 'merch',
    customer: { ...customer, name: customer.name || eb?.customer?.name || '' },
    printDetails: {
      name: customer.printName || eb?.customer?.name || '',
      rollNo: customer.rollNo,
    },
    // Official Executive Board record kept alongside buyer-supplied print text
    ebMember: eb
      ? { name: eb.customer?.name || '', rollNo: eb.customer?.rollNo || '', role: eb.ebRole || '', round: eb.round || '' }
      : null,
    lines: priced.lines,
    subtotal: priced.subtotal,
    memberDiscount: priced.memberDiscount,
    appliedPlanId: activePlanId,
    appliedPlanName: activePlanName,
    discount: priced.discount,
    amount: priced.total,
    description: `CBIT IETE Vault Order (${priced.lines.reduce((s, l) => s + l.qty, 0)} items)`,
  };
}

async function buildMembership(body, content, { session, student } = {}) {
  if (content.aboutConfig?.membershipOpen === false) {
    throw httpError(403, makeText(content)('membership.apply.closed') || 'Membership applications are currently closed.');
  }
  const c = body.customer || {};
  const sscName = clean(c.sscName || c.name, 100);
  const email = clean(c.email, 120).toLowerCase();
  const officialEmail = clean(c.officialEmail, 120).toLowerCase();
  const rollNo = clean(c.rollNo, 30).toUpperCase();
  const fatherName = clean(c.fatherName, 100);
  const dob = clean(c.dob, 20);
  const address = clean(c.address, 400);
  const phone = clean(c.phone, 20);
  const year = clean(c.year, 20);
  const branch = clean(c.branch, 30);
  const section = clean(c.section, 20).toUpperCase();
  const aadharName = clean(c.aadharName, 100);
  const aadharDigits = String(c.aadharNumber || '').replace(/\D/g, '');
  const wing = clean(c.wing, 80);
  const tshirtSize = clean(c.tshirtSize, 10);

  const customer = {
    name: sscName,
    sscName,
    email,
    officialEmail,
    rollNo,
    fatherName,
    dob,
    address,
    phone,
    year,
    branch,
    section,
    aadharName,
    aadharNumber: formatAadhar(aadharDigits),
    aadharMasked: maskAadhar(aadharDigits),
    wing,
    tshirtSize,
  };

  requireFields(customer, [
    ['email', 'your personal email'],
    ['sscName', 'your name as per SSC'],
    ['officialEmail', 'your official college email'],
    ['rollNo', 'your Roll No'],
    ['fatherName', "your father's name as per SSC"],
    ['dob', 'your Date of Birth'],
    ['address', 'your residential address'],
    ['phone', 'your contact number'],
    ['year', 'your year of study'],
    ['branch', 'your branch'],
    ['section', 'your section'],
    ['aadharName', 'your name as per Aadhaar card'],
  ]);

  if (!isEmail(email)) throw httpError(400, 'Please enter a valid personal email address.');
  if (!isEmail(officialEmail)) throw httpError(400, 'Please enter a valid official email address.');
  // The year decides the price, so it has to be the one the roll number says
  const mismatch = rollMismatch({ rollNo, year });
  if (mismatch) throw httpError(400, mismatch);
  if (aadharDigits.length !== 12) {
    throw httpError(400, 'Please enter a valid 12-digit Aadhaar number.');
  }
  await refuseSecondApplication({ email: session.email, rollNo });
  // The account they are signed in with always sees this membership, also when they typed another email
  keepEmails(customer, [session.email]);

  const tokens = body.kycTokens || {};
  const passport = verifyKycToken(tokens.passport, 'passport');
  const aadhaarFront = verifyKycToken(tokens.aadhaarFront, 'aadhaarFront');
  const aadhaarBack = verifyKycToken(tokens.aadhaarBack, 'aadhaarBack');
  if (!passport || !aadhaarFront || !aadhaarBack) {
    throw httpError(
      400,
      'Please upload your passport photo, Aadhaar front photo, and Aadhaar back photo before checkout.'
    );
  }

  const { plan, subtotal, total } = priceMembership(content.membershipPlans, clean(body.planId, 80));
  const effectiveYear = normalizeStudyYear(year) || accountYear(student);
  if (plan.year || normalizeStudyYear(plan.badge || plan.name || '')) {
    if (!effectiveYear) {
      throw httpError(400, 'Please select your year of study.');
    }
    if (!planMatchesYear(plan, effectiveYear)) {
      throw httpError(400, `This plan is only for ${plan.year || 'matching year'} students.`);
    }
  }
  customer.year = effectiveYear || customer.year;
  // Corrected while applying: their account should know it too. The number of another account is refused.
  if (normalizeRollNo(rollNo) !== normalizeRollNo(student?.rollNo)) {
    await updateStudentRollNo(session, rollNo);
    student = await getStudentByEmail(session.email);
  }
  if (customer.year !== accountYear(student)) await updateStudentYear(session, customer.year).catch(() => {});
  if (!planIncludesTshirt(plan)) customer.tshirtSize = '';
  else if (!content.formOptions.tshirtSizes.includes(tshirtSize)) throw httpError(400, 'Please choose your T-shirt size.');
  return {
    id: makeId('CBIT-ISF'),
    kind: 'membership',
    hqStatus: 'applied',
    customer,
    kyc: {
      passport,
      aadhaarFront,
      aadhaarBack,
    },
    planId: plan.id,
    planName: plan.name,
    subtotal,
    amount: total,
    description: `${plan.name} (${customer.rollNo})`,
  };
}

function findCheckoutEvent(content, eventId, divisionSlug = '') {
  const festMatch = getDhyuthiFestEvents(content).find((e) => e.id === eventId);
  if (festMatch) return { event: festMatch, isSeat: false };

  const divs = Array.isArray(content.eventDivisions) ? content.eventDivisions : [];
  const search = (restrictDiv) => {
    for (const d of divs) {
      if (restrictDiv && d.slug !== restrictDiv) continue;
      const evt = (d.events || []).find((e) => e.id === eventId);
      if (!evt) continue;
      if (evt.festLinkedId) {
        const linked = getDhyuthiFestEvents(content).find((fe) => fe.id === evt.festLinkedId);
        if (linked) return { event: linked, isSeat: false };
      }
      const hasStd =
        evt.standardFee !== '' && evt.standardFee !== null && evt.standardFee !== undefined;
      return {
        isSeat: true,
        event: {
          id: evt.id,
          name: evt.title,
          date: formatEventDate(evt) || evt.date || '',
          venue: evt.venue || '',
          divisionSlug: d.slug,
          registrationOpen: evt.registrationOpen !== false,
          standardFee: hasStd ? Math.max(0, Number(evt.standardFee) || 0) : 0,
          isfFee: evt.isfFee,
          planDiscounts: evt.planDiscounts && typeof evt.planDiscounts === 'object' ? evt.planDiscounts : {},
          minTeam: 1,
          maxTeam: 1,
          tracks: [],
          formConfig: normalizeFormConfig({
            formConfig: {
              showTeamName: false,
              requireTeamName: false,
              showCollege: true,
              requireCollege: false,
              showTrack: false,
              requireTrack: false,
              showTeammates: false,
            },
            minTeam: 1,
            maxTeam: 1,
          }),
          customFields: [],
        },
      };
    }
    return null;
  };
  return (divisionSlug && search(divisionSlug)) || search('');
}

async function buildFest(body, content, { session, student } = {}) {
  const leader = {
    name: clean(body.leader?.name, 80),
    rollNo: clean(body.leader?.rollNo, 30),
    email: clean(body.leader?.email, 120),
    phone: clean(body.leader?.phone, 20),
  };
  requireFields(leader, [
    ['name', 'your full name'],
    ['rollNo', 'your Roll No'],
    ['email', 'your email address'],
    ['phone', 'your mobile number'],
  ]);

  // Auto-detect active, HQ-approved, non-expired membership from the signed-in student account.
  // Never trust client-sent discount/planId/isIsfMember flags.
  let isIsfMember = false;
  let appliedPlanId = '';
  let appliedPlanName = '';
  let isfMemberId = '';
  let waiverVerified = null;

  if (session?.email) {
    const planMap = new Map((content.membershipPlans || []).map((p) => [p.id, p]));
    const status = await getActiveMembershipStatus(session.email, planMap);
    if (status.active && status.membership) {
      const leaderMatchesAccount =
        normalizeEmail(leader.email) === normalizeEmail(session.email) ||
        (student?.rollNo && normalizeRollNo(leader.rollNo) === normalizeRollNo(student.rollNo));
      if (leaderMatchesAccount) {
        isIsfMember = true;
        appliedPlanId = String(status.membership.planId || '');
        appliedPlanName = String(status.membership.planName || 'IETE-ISF Membership');
        isfMemberId = String(status.membership.ieteMemberId || status.membership.id || student?.rollNo || '');
        waiverVerified = true;
      }
    }
  }

  const targetEventId = clean(body.eventId, 80);
  const found = findCheckoutEvent(content, targetEventId, clean(body.divisionSlug, 80));
  if (!found) {
    throw httpError(400, 'Selected event is no longer open for registration.');
  }
  const { event: targetEvent, isSeat } = found;
  if (targetEvent.registrationOpen === false) {
    throw httpError(403, `Registrations for ${targetEvent.name || 'this event'} are currently closed.`);
  }

  // Block duplicate confirmed/paid registration for the same signed-in student & event
  const allFest = await hgetall('records:fest');
  const studentEmail = normalizeEmail(session?.email || leader.email);
  const already = allFest.find(
    (f) =>
      (f.status === 'paid' || f.status === 'confirmed') &&
      f.eventId === targetEvent.id &&
      [f.leader?.email, f.customer?.email].some((e) => e && normalizeEmail(e) === studentEmail)
  );
  if (already) {
    throw httpError(
      409,
      'You are already registered for this event. Open “View Group & Info” to see your QR pass and links.'
    );
  }

  const priced = priceFest([targetEvent], targetEvent.id, {
    isIsfMember,
    planId: appliedPlanId,
  });
  const { event, total, standardFee, memberDiscount, discountAmount } = priced;
  const fc = normalizeFormConfig(event);

  const rawTeamName = fc.showTeamName ? clean(body.teamName, 80) : '';
  if (fc.showTeamName && fc.requireTeamName && !rawTeamName) {
    throw httpError(400, 'Please enter your team name.');
  }

  const rawCollege = fc.showCollege ? clean(body.college, 120) : '';
  if (fc.showCollege && fc.requireCollege && !rawCollege) {
    throw httpError(400, 'Please enter your college name.');
  }

  const teammates =
    fc.showTeammates && event.maxTeam > 1
      ? (Array.isArray(body.teammates) ? body.teammates : [])
          .map((t) => clean(t, 100))
          .filter(Boolean)
      : [];
  if (event.maxTeam && teammates.length + 1 > event.maxTeam) {
    throw httpError(400, `This event allows at most ${event.maxTeam} members per team.`);
  }

  const track = fc.showTrack && event.tracks?.length ? clean(body.track, 120) : '';
  if (fc.showTrack && event.tracks?.length) {
    if (fc.requireTrack && !track) {
      throw httpError(400, 'Please pick one of the listed tracks.');
    }
    if (track && !event.tracks.includes(track)) {
      throw httpError(400, 'Please pick one of the listed tracks.');
    }
  }

  const { answers: customAnswers, error: customErr } = validateAndCleanCustomAnswers(
    event,
    body.customAnswers
  );
  if (customErr) throw httpError(400, customErr);

  return {
    id: makeId(isSeat ? 'EVT' : 'FEST'),
    kind: 'fest',
    ...(isSeat ? { source: 'seat', divisionSlug: event.divisionSlug || '' } : {}),
    eventId: event.id,
    eventName: event.name,
    eventDate: event.date,
    venue: event.venue,
    teamName: rawTeamName || leader.name,
    college: rawCollege,
    track,
    leader,
    teammates,
    customAnswers,
    isIsfMember,
    isfMemberId,
    appliedPlanId,
    appliedPlanName,
    standardFee,
    subtotal: standardFee,
    memberDiscount,
    discount: discountAmount,
    discountAmount,
    waiverVerified,
    customer: { name: leader.name, email: leader.email, phone: leader.phone, rollNo: leader.rollNo },
    amount: total,
    description: isSeat ? `Event Registration: ${event.name}` : `Fest Registration: ${event.name}`,
  };
}

const BUILDERS = { merch: buildMerch, membership: buildMembership, fest: buildFest, topup: buildTopup };

export default route(async (req, res) => {
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');

  const body = await readBody(req);
  const ip = clientIp(req);
  // Campus Wi-Fi safe: allow a full auditorium behind one NAT IP, while capping any single user.
  const ipAttempts = await incrWithTtl(`checkout:ip:${ip}`, 10 * 60);
  if (ipAttempts > 250) {
    throw httpError(429, 'Checkout traffic is very busy right now. Please try again in a minute.');
  }
  const userToken = clean(
    body.customer?.email || body.customer?.rollNo || body.leader?.email || body.leader?.rollNo,
    120
  ).toLowerCase();
  if (userToken) {
    const userHash = crypto.createHash('sha256').update(`${ip}:${userToken}`).digest('hex').slice(0, 16);
    const userAttempts = await incrWithTtl(`checkout:u:${userHash}`, 10 * 60);
    if (userAttempts > 15) {
      throw httpError(429, 'Too many checkout attempts for this account. Please wait a few minutes.');
    }
  }

  const build = BUILDERS[body.kind];
  if (!build) throw httpError(400, 'Unknown checkout type.');

  const session = getMemberSession(req);
  const student = session ? await getStudentByEmail(session.email) : null;

  // Event & fest registrations always require signing in first.
  if (body.kind === 'fest' && !session?.email) {
    throw httpError(401, 'Please sign in first to register for this event.');
  }

  // Membership applications are strictly for logged-in CBIT students.
  if (body.kind === 'membership') {
    if (!session) {
      throw httpError(401, 'Please sign in first to take IETE-ISF membership.');
    }
    if (!student?.isCbitStudent) {
      throw httpError(403, 'Only CBIT students can take IETE-ISF membership from this website.');
    }
  }

  const { content } = await getPublished();
  let record;
  try {
    record = await build(body, content, { session, student });
  } catch (err) {
    if (err instanceof PricingError) throw httpError(400, err.message);
    throw err;
  }
  if (!isEmail(record.customer.email)) throw httpError(400, 'Please enter a valid email address.');

  record.createdAt ||= new Date().toISOString();

  // Only a difference that was paid before without this website hearing of it
  if (record.status === 'paid') return sendJson(res, 200, { free: true, record: publicReceipt(record) });

  // Free (e.g. ISF member fee waiver): confirm straight away.
  if (record.amount === 0) {
    record.status = 'confirmed';
    record.paymentId = 'FREE';
    record.paidAt = record.createdAt;
    await saveRecord(record);
    await sendRecordConfirmationEmails(record);
    return sendJson(res, 200, {
      free: true,
      record: publicReceipt(record),
      nextSteps: resolveNextSteps(record, content),
    });
  }

  const mode = paymentMode();
  if (mode === 'disabled') {
    throw httpError(
      503,
      `Online payments are not switched on yet. Please contact the IETE desk at the ${content.siteDetails.desk}.`
    );
  }

  record.status = 'pending';
  record.paymentMode = mode;
  if (record.kind === 'merch') record.fulfilment = 'awaiting_payment';

  if (mode === 'live' && !record.razorpayOrderId) {
    const order = await createRazorpayOrder({
      amountPaise: Math.round(record.amount * 100),
      receipt: record.id,
      notes: { record_id: record.id, kind: record.kind, roll_number: record.customer.rollNo || '' },
    });
    record.razorpayOrderId = order.id;
  }

  await saveRecord(record);

  return sendJson(res, 200, {
    mode,
    recordId: record.id,
    kind: record.kind,
    amount: record.amount,
    description: record.description,
    razorpayOrderId: record.razorpayOrderId || null,
    keyId: mode === 'live' ? publicKeyId() : null,
    prefill: {
      name: record.customer.name || record.customer.rollNo || '',
      email: record.customer.email,
      contact: record.customer.phone || '',
    },
  });
});
