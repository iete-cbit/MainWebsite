import React, { useState } from 'react';
import { useSiteData } from '../../context/SiteDataContext';
import { api } from '../../utils/api';
import { dayOf, membershipDetails } from '../../utils/duplicates';
import { membershipEnds } from '../../utils/plans';
import { STUDY_YEARS, withRoll, yearIn } from '../../utils/studyYear';
import YearNote from '../YearNote';
import AnswerFields, { answersNow } from './AnswerFields';
import { Button, Field, FormActions, Part } from './AdminUI';
import { PHOTOS, Photo } from './MemberParts';
import { fmtShortDate, todayIst } from './memberHelpers';

const isDay = (value) => /^\d{4}-\d\d-\d\d$/.test(value);
const text = (value) => String(value ?? '');
const isPaid = (rec) => rec.status === 'paid' || rec.status === 'confirmed';

/** Their own details, as the fields show them. The interview does not know as many as the membership (`rec`). */
function ownDetails(rec, details) {
  const d = rec ? membershipDetails(rec) : details;
  const keys = ['name', 'rollNo', 'year', 'branch', 'section', 'phone', 'email', 'officialEmail', ...(rec ? ['fatherName', 'dob', 'address', 'wing', 'tshirtSize', 'formEmail'] : [])];
  return { ...Object.fromEntries(keys.map((key) => [key, text(d[key])])), ...(rec && { otherEmails: (d.otherEmails || []).join(', ') }) };
}

/** Those of the membership. The dates of a decision are only there while it stands. */
function membershipNow(rec, status) {
  return {
    ...Object.fromEntries(['ieteMemberId', 'adminNote', 'planId', 'utr', 'transactionId', 'paymentProof'].map((key) => [key, text(rec[key])])),
    amount: text(Number(rec.amount) || 0),
    aadharName: text(rec.customer?.aadharName),
    aadharNumber: '',
    appliedAt: dayOf(rec.appliedAt || rec.paidAt || rec.createdAt),
    ...(status === 'in_process' && { processingAt: dayOf(rec.processingAt) }),
    ...(status === 'accepted' && { acceptedAt: dayOf(rec.acceptedAt || rec.activatedAt), expiresAt: dayOf(rec.expiresAt) }),
    ...(status === 'rejected' && { rejectedAt: dayOf(rec.rejectedAt), rejectionReason: text(rec.rejectionReason) }),
  };
}

/**
 * Corrects anything about a student. The server changes it everywhere it is kept: the application, the
 * active membership, the recruitment form, the interview, and the same mistake in their own account.
 *   id         of the membership, or of an Executive Board member who was added by hand
 *   rec        their membership. Without it (the interviews) `details` says what is known
 *   brief      only their own details, not those of the membership
 *   hasCard    the HQ member ID is typed under "HQ ID card" here
 *   questions  of the recruitment form, with the `answers` they gave
 */
export default function EditDetails({ id, rec, details, brief, hasCard, questions, answers, showToast, onSaved, onCancel }) {
  const { siteData } = useSiteData();
  const plans = siteData.membershipPlans;
  const all = Boolean(rec) && !brief;
  const status = rec && (rec.kind === 'membership' ? rec.hqStatus || 'applied' : 'accepted');
  const [start] = useState(() => ({ ...ownDetails(rec, details), ...(all && membershipNow(rec, status)) }));
  const [form, setForm] = useState(start);
  const [given] = useState(() => answersNow(questions, answers));
  const [replies, setReplies] = useState(given);
  const [photos, setPhotos] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (key) => ({ value: form[key], onChange: (value) => setForm({ ...form, [key]: value }) });

  // The end follows the accepted day and the plan, until another one is typed
  const endOf = (f) => (isDay(f.acceptedAt) ? dayOf(membershipEnds(`${f.acceptedAt}T12:00:00.000Z`, { ...rec, planId: f.planId }, plans)) : '');
  const setAndFollow = (key) => ({
    value: form[key],
    onChange: (value) => {
      const next = { ...form, [key]: value };
      const follows = status === 'accepted' && (!form.expiresAt || form.expiresAt === endOf(form));
      setForm(follows ? { ...next, expiresAt: endOf(next) } : next);
    },
  });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const changed = Object.fromEntries(Object.keys(start).filter((key) => form[key].trim() !== start[key]).map((key) => [key, form[key]]));
      if (changed.acceptedAt || changed.planId) changed.expiresAt = form.expiresAt;
      const newAnswers = Object.fromEntries(Object.keys(given).filter((key) => replies[key].trim() !== given[key]).map((key) => [key, replies[key]]));
      const send = (more) => api('/api/admin?action=edit-student', { method: 'POST', body: { id, details: changed, answers: newAnswers, ...more } });
      let out = await send();
      if (out.ask) {
        if (!window.confirm(out.ask)) {
          setBusy(false);
          return;
        }
        out = await send({ anyway: true });
      }
      let { record } = out;
      let { note } = out;
      for (const [slot, dataUrl] of Object.entries(photos)) {
        try {
          record = (await api('/api/admin?action=replace-photo', { method: 'POST', body: { id, slot, dataUrl } })).record;
        } catch (err) {
          note = `${note || ''} The ${PHOTOS[slot].toLowerCase()} was not changed: ${err.message}`.trim();
        }
      }
      showToast(`Details of ${form.name.trim()} saved.${note ? ` ${note}` : ''}`, note ? 'error' : 'ok');
      onSaved(record);
    } catch (err) {
      showToast(err.message, 'error');
      setBusy(false);
    }
  };

  const branches = [['', 'Not known'], ...siteData.formOptions.branches.map((b) => [b.value, b.label])];
  const sizes = [['', 'None'], ...[...new Set([...siteData.formOptions.tshirtSizes, start.tshirtSize].filter(Boolean))].map((s) => [s, s])];
  const paid = all && isPaid(rec);
  const isOnline = all && ['live', 'simulator'].includes(rec.paymentMode);
  const today = todayIst();
  const day = (key) => ({ type: 'date', required: Boolean(start[key]), max: start[key] > today ? undefined : today });
  const planEnd = status === 'accepted' && all ? endOf(form) : '';
  const hasPhotos = all && rec.kind === 'membership';

  return (
    <form onSubmit={save} className="adm-edit-details">
      <Part title="Student" note="The year of study moves up by itself every 1 July.">
        <Field label="Full name" required {...set('name')} />
        <Field label="Roll number" required value={form.rollNo} onChange={(rollNo) => setForm(withRoll(form, rollNo))} />
        <Field
          label="Year of study today"
          options={[
            ...(start.year ? [] : [['', 'Not known']]),
            ...STUDY_YEARS.map((y) => [y, y]),
            ...(yearIn(start.year) > STUDY_YEARS.length ? [[start.year, 'Finished']] : []),
          ]}
          {...set('year')}
        />
        <div className="adm-wide adm-only-note">
          <YearNote rollNo={form.rollNo} year={form.year} isCbit about="them" hint="If the year is right anyway, just save." onUse={(year) => setForm({ ...form, year })} />
        </div>
        <Field label="Branch" options={branches} allowCustom customLabel="Choose another…" customPlaceholder="e.g. M.Tech VLSI" {...set('branch')} />
        <Field label="Section" {...set('section')} />
        {rec && (
          <>
            <Field label="Father's name" {...set('fatherName')} />
            <Field label="Date of birth" type={!start.dob || isDay(start.dob) ? 'date' : 'text'} {...set('dob')} />
            <Field label="Wing" options={[['', 'None'], ...siteData.projectWings.map((w) => [w.shortName, w.shortName])]} allowCustom {...set('wing')} />
            <Field label="T-shirt size" options={sizes} {...set('tshirtSize')} />
          </>
        )}
      </Part>

      <Part title="Contact">
        <Field label="Phone" type="tel" {...set('phone')} />
        <Field label="Email they sign in with" type="email" required={Boolean(start.email)} {...set('email')} />
        <Field label="Official email" type="email" {...set('officialEmail')} />
        {start.formEmail && <Field label="Google account of the form" type="email" {...set('formEmail')} />}
        {start.otherEmails && <Field label="Also signs in with" {...set('otherEmails')} />}
        {rec && <div className="adm-wide"><Field label="Address" {...set('address')} /></div>}
      </Part>

      {all && (
        <Part title="Membership" note={planEnd && planEnd !== form.expiresAt ? `By the plan it would be valid until ${fmtShortDate(planEnd)}.` : planEnd ? '"Valid until" follows the accepted day and the plan.' : ''}>
          <Field label="Applied on" {...day('appliedAt')} {...set('appliedAt')} />
          {status === 'in_process' && <Field label="In process since" {...day('processingAt')} {...set('processingAt')} />}
          {status === 'accepted' && (
            <>
              <Field label="Accepted on" {...day('acceptedAt')} {...setAndFollow('acceptedAt')} />
              <Field label="Valid until" type="date" required min={form.acceptedAt} {...set('expiresAt')} />
            </>
          )}
          {status === 'rejected' && (
            <>
              <Field label="Rejected on" {...day('rejectedAt')} {...set('rejectedAt')} />
              <Field label="Reason shown to the student" {...set('rejectionReason')} />
            </>
          )}
          <Field
            label="Plan"
            disabled={!paid}
            options={[...(plans.some((p) => p.id === start.planId) ? [] : [[start.planId, rec.planName || 'Not set']]), ...plans.map((p) => [p.id, p.name])]}
            {...setAndFollow('planId')}
          />
          {!hasCard && <Field label="IETE HQ member ID" placeholder="e.g. ISF-2026-104" {...set('ieteMemberId')} />}
          <div className="adm-wide"><Field label="Note (only admins see it)" {...set('adminNote')} /></div>
        </Part>
      )}

      {paid && (
        <Part title="Payment" note={isOnline ? 'Paid on the website, so this stays as Razorpay says.' : ''}>
          <Field label="Amount paid (₹)" inputMode="decimal" disabled={isOnline} {...set('amount')} />
          {isOnline ? <Field label="Payment ID" disabled value={rec.paymentId} /> : (
            <>
              <Field label="UTR" {...set('utr')} />
              <Field label="Transaction ID" {...set('transactionId')} />
              <div className="adm-wide"><Field label="Link to the payment proof" type="url" placeholder="https://drive.google.com/..." {...set('paymentProof')} /></div>
            </>
          )}
        </Part>
      )}

      {hasPhotos && (
        <Part title="Aadhaar and photos" note={rec.aadhaarPurgedAt ? 'The Aadhaar number and photos were deleted after the review.' : 'A new photo replaces the old one when you save.'}>
          <Field label="Name on the Aadhaar card" {...set('aadharName')} />
          {!rec.aadhaarPurgedAt && (
            <Field label="Aadhaar number" inputMode="numeric" autoComplete="off" placeholder={rec.customer?.aadharMasked ? `${rec.customer.aadharMasked} (type to change)` : '12 digits'} {...set('aadharNumber')} />
          )}
          <div className="adm-wide adm-id-photos">
            {Object.keys(PHOTOS).filter((slot) => slot === 'passport' || !rec.aadhaarPurgedAt).map((slot) => (
              <Photo key={slot} rec={rec} slot={slot} chosen={photos[slot]} onChoose={(dataUrl) => setPhotos({ ...photos, [slot]: dataUrl })} showToast={showToast} />
            ))}
          </div>
        </Part>
      )}

      {Object.keys(given).length > 0 && (
        <Part title="Answers in the recruitment form"><AnswerFields questions={questions} answers={answers} values={replies} onChange={setReplies} /></Part>
      )}

      <p className="adm-muted">
        This changes the details everywhere: membership, recruitment form, interview, and the same mistake in the student&apos;s own account.
        {!rec && ' All their other details are under Membership applications.'}
      </p>
      <FormActions onCancel={onCancel}>
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving...' : 'Save details'}</Button>
      </FormActions>
    </form>
  );
}
