import React, { useState } from 'react';
import { FileText } from 'lucide-react';

export const when = (iso, options) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options });
export const timeOf = (iso) => when(iso, { hour: 'numeric', minute: '2-digit' });
export const dayOf = (iso) => when(iso, { weekday: 'long', day: 'numeric', month: 'long' });

/** What the candidate wrote in the recruitment form. */
export function Answers({ answers }) {
  return (
    <dl className="ivr-answers">
      {answers.map((a) => <div key={a.id}><dt>{a.label}</dt><dd>{a.type === 'url' ? <a href={a.value} target="_blank" rel="noopener noreferrer">{a.value}</a> : a.value}</dd></div>)}
    </dl>
  );
}

/** Who the panel is talking to, with their recruitment form. */
export function CandidateCard({ candidate, open = false, children }) {
  const [form, setForm] = useState(open);
  return (
    <section className="ivr-who">
      <div className="ivr-who-head">
        <div>
          <h2>{candidate.name}</h2>
          <p>{candidate.about}</p>
        </div>
        {children}
      </div>
      {candidate.answers?.length > 0 && (
        <button type="button" className="ivr-text" aria-expanded={form} onClick={() => setForm(!form)}>
          <FileText aria-hidden="true" /> {form ? 'Hide their form' : 'Read their form'}
        </button>
      )}
      {form && candidate.answers?.length > 0 && <Answers answers={candidate.answers} />}
    </section>
  );
}
