import React, { useState } from 'react';
import { useSiteData } from '../../context/SiteDataContext';
import { api } from '../../utils/api';
import { STUDY_YEARS, withRoll, yearIn } from '../../utils/studyYear';
import YearNote from '../YearNote';
import { Button, Field, FormActions } from './AdminUI';

/**
 * Corrects the details of a student. The server changes them everywhere they are kept: the application,
 * the active membership, the recruitment form, the interview, and the same mistake in their own account.
 *   id       of the membership, or of an Executive Board member who was added by hand
 *   details  what is known now
 *   full     also father's name, birthday and address, which the interview does not know
 */
export default function EditDetails({ id, details, full, showToast, onSaved, onCancel }) {
  const { siteData } = useSiteData();
  const [start] = useState(() => {
    const { name, rollNo, year, branch, section, phone, email, officialEmail, fatherName, dob, address } = details;
    const known = { name, rollNo, year, branch, section, phone, email, officialEmail, ...(full && { fatherName, dob, address }) };
    return Object.fromEntries(Object.entries(known).map(([key, value]) => [key, value || '']));
  });
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const set = (key) => ({ value: form[key], onChange: (value) => setForm({ ...form, [key]: value }) });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const changed = Object.fromEntries(Object.keys(start).filter((key) => form[key].trim() !== start[key]).map((key) => [key, form[key]]));
      const send = (more) => api('/api/admin?action=edit-student', { method: 'POST', body: { id, details: changed, ...more } });
      let out = await send();
      if (out.ask) {
        if (!window.confirm(out.ask)) {
          setBusy(false);
          return;
        }
        out = await send({ anyway: true });
      }
      showToast(`Details of ${form.name.trim()} saved.${out.note ? ` ${out.note}` : ''}`, out.note ? 'error' : 'ok');
      onSaved(out.record);
    } catch (err) {
      showToast(err.message, 'error');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="adm-edit-details">
      <div className="adm-fields adm-fields--3">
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
          note="Moves up by itself every 1 July."
        />
        <div className="adm-wide adm-only-note">
          <YearNote rollNo={form.rollNo} year={form.year} isCbit about="them" hint="If the year is right anyway, just save." onUse={(year) => setForm({ ...form, year })} />
        </div>
        <Field
          label="Branch"
          options={[['', 'Not known'], ...siteData.formOptions.branches.map((b) => [b.value, b.label])]}
          allowCustom
          customLabel="Choose another…"
          customPlaceholder="e.g. M.Tech VLSI"
          {...set('branch')}
        />
        <Field label="Section" {...set('section')} />
        <Field label="Phone" type="tel" {...set('phone')} />
        <Field label="Email they sign in with" type="email" required={Boolean(start.email)} {...set('email')} />
        <Field label="Official email" type="email" {...set('officialEmail')} />
        {full && (
          <>
            <Field label="Father's name" {...set('fatherName')} />
            <Field label="Date of birth" type={!start.dob || /^\d{4}-\d\d-\d\d$/.test(start.dob) ? 'date' : 'text'} {...set('dob')} />
            <div className="adm-span-2"><Field label="Address" {...set('address')} /></div>
          </>
        )}
      </div>
      <p className="adm-muted">
        This changes the details everywhere: membership, recruitment form, interview, and the same mistake in the student&apos;s own account.
        {!full && " Father's name, date of birth and address are under Membership applications."}
      </p>
      <FormActions onCancel={onCancel}>
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving...' : 'Save details'}</Button>
      </FormActions>
    </form>
  );
}
