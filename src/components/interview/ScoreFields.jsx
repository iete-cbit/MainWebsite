import React from 'react';
import { marksOf, maxOf } from '../../utils/interviewPanel';

export const fieldsOf = (from) => ({ marks: from?.marks || {}, comment: from?.comment || '', team: from?.team || '', position: from?.position || '' });

/** The questions of a scorecard and everything that is filled in. Without `onChange` it can only be read. note: why it is this one */
export default function ScoreFields({ title, note, questions, teams, positions, form, onChange }) {
  // One that was taken off the list later can stay
  const choices = !form.position || positions.includes(form.position) ? positions : [form.position, ...positions];
  return (
    <fieldset className="ivr-fields" disabled={!onChange}>
      <div className="ivr-eval-head">
        <h3>{title}</h3>
        <strong aria-live="polite">{marksOf(questions, form.marks)}<small> / {maxOf(questions)}</small></strong>
      </div>
      {note && <p className="ivr-small">{note}</p>}
      {questions.map((c) => (
        <label key={c.id} className="ivr-mark">
          <span>{c.label} <small>out of {c.max}</small></span>
          <input
            type="number" min="0" max={c.max} step="0.5" required inputMode="decimal"
            value={form.marks[c.id] ?? ''}
            onChange={(e) => onChange({ marks: { ...form.marks, [c.id]: e.target.value } })}
          />
        </label>
      ))}
      <fieldset className="ivr-teams">
        <legend>Best team for this candidate</legend>
        {teams.map((team) => (
          <label key={team} className={form.team === team ? 'is-on' : ''}>
            <input type="radio" name="team" value={team} checked={form.team === team} onChange={() => onChange({ team })} />
            {team}
          </label>
        ))}
      </fieldset>
      <label className="ivr-comment">
        <span>Position that suits them best</span>
        <select required value={form.position} onChange={(e) => onChange({ position: e.target.value })}>
          <option value="">Choose</option>
          {choices.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label className="ivr-comment">
        <span>Comments (optional)</span>
        <textarea rows={3} maxLength={600} value={form.comment} onChange={(e) => onChange({ comment: e.target.value })} />
      </label>
    </fieldset>
  );
}

/** The scorecard while nobody is in the room, so everyone knows what they will be asked. */
export function NoCandidate({ children }) {
  return (
    <div className="ivr-nobody" role="status">
      <h2>No candidate in the room</h2>
      <p>This scorecard opens by itself as soon as a candidate is let in, and stays open until the interview is finished.{children}</p>
    </div>
  );
}
