import React, { useState } from 'react';
import AnswerFields, { answersNow } from './AnswerFields';
import { Button, Field, FormActions, Part } from './AdminUI';

/**
 * Corrects who ordered something or registered for an event. What can be corrected comes from orderEdit
 * and passEdit:
 *   title, start, patchOf    the name of the first group, what the fields show now, and what the server gets for them
 *   fields                   [{ key, label, ...what Field takes }]
 *   questions, answers       of the registration form, when it has questions of its own
 */
export default function EditRecord({ title, fields, start: startValues, patchOf, questions, answers, busy, onSave, onDone }) {
  const [start] = useState(startValues);
  const [form, setForm] = useState(start);
  const [given] = useState(() => answersNow(questions, answers));
  const [replies, setReplies] = useState(given);
  const save = (e) => {
    e.preventDefault();
    const changed = (now, before) => Object.fromEntries(Object.keys(before).filter((key) => now[key].trim() !== before[key]).map((key) => [key, now[key]]));
    const patch = patchOf(changed(form, start));
    const newAnswers = changed(replies, given);
    if (Object.keys(newAnswers).length) patch.answers = newAnswers;
    if (Object.keys(patch).length) onSave(patch);
    else onDone();
  };
  return (
    <form onSubmit={save} className="adm-edit-details">
      <Part title={title} note="The student sees this in their portal after signing in with the email written here.">
        {fields.map(({ key, ...field }) => <Field key={key} {...field} value={form[key]} onChange={(value) => setForm({ ...form, [key]: value })} />)}
      </Part>
      {Object.keys(given).length > 0 && (
        <Part title="Answers in the form"><AnswerFields questions={questions} answers={answers} values={replies} onChange={setReplies} /></Part>
      )}
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving...' : 'Save details'}</Button>
      </FormActions>
    </form>
  );
}

const pick = (from, keys) => Object.fromEntries(keys.filter((key) => from[key] !== undefined).map((key) => [key, from[key]]));
const withSome = (key, value) => (Object.keys(value).length ? { [key]: value } : {});
const NOTE = { key: 'adminNote', label: 'Note (only admins see it)', wide: true };
const texts = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value ?? '')]));

/** An order: whose it is, and what is printed on it. */
export function orderEdit(r) {
  return {
    title: 'Order',
    fields: [
      { key: 'name', label: 'Name to print', required: true },
      { key: 'rollNo', label: 'Roll number to print', required: true },
      { key: 'email', label: 'Email they sign in with', type: 'email', required: true },
      { key: 'phone', label: 'Phone', type: 'tel' },
      NOTE,
    ],
    start: texts({ name: r.printDetails?.name || r.customer?.name, rollNo: r.printDetails?.rollNo || r.customer?.rollNo, email: r.customer?.email, phone: r.customer?.phone, adminNote: r.adminNote }),
    patchOf: (changed) => ({ ...withSome('print', pick(changed, ['name', 'rollNo'])), ...withSome('person', pick(changed, ['rollNo', 'email', 'phone'])), ...pick(changed, ['adminNote']) }),
  };
}

/** A registration. A team, a college or a track are only asked about where the event has them. */
export function passEdit(r, event) {
  const leader = r.leader || r.customer || {};
  const isTeam = r.teammates?.length > 0 || Number(event?.maxTeam) > 1 || (r.teamName && r.teamName !== leader.name);
  const tracks = [...new Set([...(event?.tracks || []), r.track].filter(Boolean))];
  return {
    title: isTeam ? 'Team and leader' : 'Participant',
    fields: [
      { key: 'name', label: isTeam ? "Leader's name" : 'Full name', required: true },
      { key: 'rollNo', label: 'Roll number', required: true },
      { key: 'phone', label: 'Phone', type: 'tel' },
      { key: 'email', label: 'Email they sign in with', type: 'email', required: true },
      { key: 'college', label: 'College' },
      isTeam && { key: 'teamName', label: 'Team name' },
      tracks.length > 0 && { key: 'track', label: 'Track', options: [['', 'None'], ...tracks.map((t) => [t, t])] },
      isTeam && { key: 'teammates', label: 'Teammates (one name on each line)', wide: true, rows: Math.max(2, r.teammates?.length || 0) },
      NOTE,
    ].filter(Boolean),
    start: texts({
      name: leader.name, rollNo: leader.rollNo, phone: leader.phone, email: leader.email, college: r.college, adminNote: r.adminNote,
      ...(isTeam && { teamName: r.teamName, teammates: (r.teammates || []).join('\n') }),
      ...(tracks.length > 0 && { track: r.track }),
    }),
    patchOf: ({ teammates, ...changed }) => ({
      ...withSome('person', pick(changed, ['name', 'rollNo', 'phone', 'email'])),
      ...pick(changed, ['college', 'teamName', 'track', 'adminNote']),
      ...(teammates !== undefined && { teammates: teammates.split('\n') }),
    }),
    questions: event?.customFields,
    answers: r.customAnswers,
  };
}
