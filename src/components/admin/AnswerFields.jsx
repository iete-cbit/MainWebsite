import React from 'react';
import { normalizeCustomFields } from '../../utils/dhyuthi';
import { Field } from './AdminUI';

/** Every question of a form, and those that are not asked any more but were answered. */
const allQuestions = (questions, answers = []) => {
  const asked = normalizeCustomFields(questions);
  return [...asked, ...answers.filter((a) => !asked.some((q) => q.id === a.id)).map((a) => ({ ...a, options: [] }))];
};

/** What somebody answered, as the fields show it: { id: text } */
export const answersNow = (questions, answers = []) =>
  Object.fromEntries(allQuestions(questions, answers).map((q) => [q.id, String(answers.find((a) => a.id === q.id)?.value ?? '')]));

/** The answers somebody gave in a form whose questions the admin wrote, to correct them. */
export default function AnswerFields({ questions, answers, values, onChange }) {
  return allQuestions(questions, answers).map((q) => {
    const value = values[q.id];
    const set = { value, onChange: (next) => onChange({ ...values, [q.id]: next }) };
    if (q.type === 'textarea') return <Field key={q.id} label={q.label} wide rows={3} maxLength={1000} {...set} />;
    if (q.type === 'checkbox') return <Field key={q.id} label={q.label} options={[...(value ? [] : [['', 'Not answered']]), 'Yes', 'No']} {...set} />;
    if (q.type === 'select' && q.options.length) {
      return <Field key={q.id} label={q.label} options={[...(value && q.required ? [] : [['', 'Not answered']]), ...new Set([...q.options, value].filter(Boolean))]} {...set} />;
    }
    return <Field key={q.id} label={q.label} type={q.type === 'select' ? 'text' : q.type} step={q.type === 'number' ? 'any' : undefined} maxLength={300} {...set} />;
  });
}
