import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { CARDS, officialForm } from '../../utils/interviewPanel';
import { Button, Field, FormActions, Tabs } from './AdminUI';
import CustomFieldsEditor from './CustomFieldsEditor';
import { InterviewDays } from './InterviewSchedule';

/** What stays the same for a whole round: seats, times, the recruitment form and the scorecards. */
export default function RoundSettings({ settings, runIv, busy, onClose }) {
  const [form, setForm] = useState({ ...settings, positions: settings.positions.join('\n') });
  const [team, setTeam] = useState(CARDS[0]);
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const questions = form.forms[team.id];
  const setQuestions = (list) => setForm({ ...form, forms: { ...form.forms, [team.id]: list } });
  const setQuestion = (i, patch) => setQuestions(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const total = questions.reduce((s, q) => s + (Number(q.max) || 0), 0);
  const official = officialForm(team);
  const isOfficial = questions.length === official.length && official.every((q, i) => q.label === questions[i].label && q.max === Number(questions[i].max));
  const newRound = form.round.trim() !== settings.round;

  const save = async (e) => {
    e.preventDefault();
    const out = await runIv(
      'settings',
      'settings',
      {
        settings: {
          round: form.round,
          minutes: form.minutes,
          gap: form.gap,
          dayStart: form.dayStart,
          dayEnd: form.dayEnd,
          offDays: form.offDays,
          ebSeats: form.ebSeats,
          positions: form.positions.split('\n'),
          callServer: form.callServer,
          forms: form.forms,
          recruitment: { questions: form.recruitment.questions },
        },
      },
      newRound ? 'New round started. Earlier rounds stay saved.' : 'Round settings saved.'
    );
    if (out) onClose();
  };

  return (
    <form className="adm-card" onSubmit={save}>
      <div className="adm-card-head">
        <h3>Recruitment settings</h3>
        <Button size="icon" icon={X} onClick={onClose} aria-label="Close" title="Close" />
      </div>
      <div className="adm-fields">
        <Field label="Round name" required {...set('round')} />
        <Field label="Executive Board seats" type="number" min="1" max="200" {...set('ebSeats')} note="Nobody can be added once all of them are taken." />
        <Field label="Minutes per interview" type="number" min="5" max="120" {...set('minutes')} />
        <Field label="Minutes between interviews" type="number" min="0" max="60" {...set('gap')} note="For the panel to decide the marks and the position." />
        <Field label="First interview of a day at" type="time" required {...set('dayStart')} />
        <Field label="Finish by" type="time" required {...set('dayEnd')} />
        <InterviewDays className="adm-wide" offDays={form.offDays} onChange={(offDays) => setForm({ ...form, offDays })} />
        <Field label="Positions on the Executive Board" rows={6} {...set('positions')} note="One on each line. The panel chooses from these on the scorecards, and you do in step 4." />
        <Field
          label="Video call server"
          {...set('callServer')}
          note="Free, with no account. Change it only if calls stop opening: any Jitsi server that allows being shown inside other websites works."
        />
        {newRound && (
          <p className="adm-warn adm-wide">
            A new round name starts a fresh interview &amp; EB board: nobody is scheduled or scored,
            and last round&apos;s Executive Board can no longer buy from the Vault. Memberships do not change.
            Students send a new recruitment form.
          </p>
        )}
        <div className="adm-section-title adm-wide">Recruitment form</div>
        <p className="adm-wide adm-muted">Accepted members in their second year see this form on their dashboard. Whoever sends it becomes a candidate. Forms already sent keep their answers.</p>
        <CustomFieldsEditor
          questions
          empty="Add at least one question."
          fields={form.recruitment.questions}
          onChange={(questions) => setForm({ ...form, recruitment: { ...form.recruitment, questions } })}
        />
        <div className="adm-section-title adm-wide">Scorecards</div>
        <p className="adm-wide adm-muted">A team head gets the scorecard of their own team for candidates who chose that team, as one of their three choices. For all others they get the Core Committee one, the general scorecard. The other panel members fill that one in together, for every candidate. Scorecards already saved keep the questions they were given on.</p>
        <div className="adm-wide">
          <Tabs label="Scorecard" value={team.id} onChange={(id) => setTeam(CARDS.find((t) => t.id === id))} items={CARDS.map((t) => ({ id: t.id, label: t.name }))} />
        </div>
        <div className="adm-wide adm-iv-criteria" key={team.id}>
          {questions.map((c, i) => (
            <div key={c.id || i} className="adm-iv-crit">
              <input
                className="adm-input"
                value={c.label}
                onChange={(e) => setQuestion(i, { label: e.target.value })}
                aria-label={`${team.name} question ${i + 1}`}
                maxLength={80}
                placeholder="What is scored"
              />
              <input
                className="adm-input"
                type="number"
                min="1"
                max="100"
                value={c.max}
                onChange={(e) => setQuestion(i, { max: e.target.value })}
                aria-label={`Out of (${team.name} question ${i + 1})`}
                title="Out of"
              />
              <Button
                size="icon"
                variant="danger"
                icon={Trash2}
                aria-label={`Remove ${c.label || 'question'}`}
                title="Remove"
                disabled={questions.length <= 1}
                onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
              />
            </div>
          ))}
          <div className="adm-iv-form-end">
            <Button size="sm" icon={Plus} disabled={questions.length >= 12} onClick={() => setQuestions([...questions, { id: '', label: '', max: 5 }])}>
              Add question
            </Button>
            {!isOfficial && <Button size="sm" onClick={() => setQuestions(official)}>Back to the official form</Button>}
            <strong>{team.name} scorecard: {total} marks in all</strong>
          </div>
        </div>
      </div>
      <FormActions onCancel={onClose}>
        <Button type="submit" variant="primary" disabled={busy === 'settings'}>Save settings</Button>
      </FormActions>
    </form>
  );
}
