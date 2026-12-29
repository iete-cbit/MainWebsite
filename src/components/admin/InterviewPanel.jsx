import React, { useState } from 'react';
import { Copy, KeyRound, Mail, Pencil, Trash2, UsersRound } from 'lucide-react';
import { api } from '../../utils/api';
import { scorecardFor } from '../../utils/recruitment';
import { CARDS, SHARED, TEAMS, cardName, marksOf, maxOf, openScorecards, sharedCardWith, votesFor } from '../../utils/interviewPanel';
import { Button, Field, FormActions, Task } from './AdminUI';

/**
 * The interview panel in Admin → EB recruitment: who is on it, what they said on their scorecards, and
 * what the admin makes of it.
 */

/** Closed at first: only how many there are, and what is missing. */
export function PanelCard({ board, showToast, setPlace }) {
  const { panel = [], email } = board;
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState(false);
  const { others, holder } = sharedCardWith(panel, board.settings.moderators);
  const noEmail = panel.filter((p) => !p.email).length;
  const noHead = TEAMS.filter((team) => !panel.some((p) => p.teamId === team.id)).map((team) => team.name);

  const link = async (person, how) => {
    setBusy(person.id);
    try {
      const out = await api('/api/admin?action=interview-panel-link', { method: 'POST', body: { personId: person.id, how } });
      if (how === 'email') showToast(`Link emailed to ${person.name}.`);
      else {
        try {
          await navigator.clipboard.writeText(out.link);
          showToast(`Link copied. Send it only to ${person.name}.`);
        } catch {
          window.prompt(`Copy this link and send it only to ${person.name}:`, out.link);
        }
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const row = (p) => (
    <li key={p.id}>
      <div>
        <strong>{p.name}</strong>
        <span className="adm-muted">{p.title}{p.email ? ` · ${p.email}` : ''}</span>
      </div>
      {!p.email && <Button size="sm" icon={Pencil} onClick={() => setPlace({ tab: 'directory', item: p.id })} aria-label={`Add an email for ${p.name}`}>Add email</Button>}
      {links && p.email && (
        <div className="adm-pnl-buttons">
          <Button size="sm" icon={Copy} disabled={busy === p.id} onClick={() => link(p, 'copy')} aria-label={`Copy the link for ${p.name}`}>Copy link</Button>
          {email && <Button size="sm" icon={Mail} disabled={busy === p.id} onClick={() => link(p, 'email')} aria-label={`Email the link to ${p.name}`}>Email</Button>}
        </div>
      )}
    </li>
  );

  return (
    <div className="adm-card">
      <Task
        title="Interview panel"
        text={`${panel.length === 1 ? '1 person' : `${panel.length} people`}: everyone in the Core Committee. They sign in on the website's login page with their email.`}
        warnings={[
          !email && 'Emails are not set up on this server, so login codes cannot be sent. Until they are, use the sign-in links.',
          noEmail > 0 && `${noEmail === 1 ? '1 person has' : `${noEmail} people have`} no email yet, so they cannot sign in.`,
          !open && noHead.length > 0 && `No head yet for ${noHead.join(', ')}.`,
        ]}
      >
        <Button icon={KeyRound} aria-expanded={links} onClick={() => { setLinks(!links); setOpen(!links); }}>{links ? 'Hide sign-in links' : 'Sign-in links'}</Button>
        <Button icon={UsersRound} aria-expanded={open} onClick={() => { setOpen(!open); setLinks(false); }}>{open ? 'Hide people' : 'Show people'}</Button>
      </Task>
      {links && <p className="adm-muted">Only for someone who cannot get the login code by email. Each link signs in that one person and works for 30 days. A new link switches off the old one.</p>}
      {open && <div className="adm-pnl">
        <div>
          <h4 className="adm-section-title">Team heads: a scorecard each</h4>
          <ul className="adm-pnl-list">
            {TEAMS.map((team) => {
              const heads = panel.filter((p) => p.teamId === team.id);
              return (
                <React.Fragment key={team.id}>
                  {heads.map(row)}
                  {!heads.length && <li><div><strong>{team.name}</strong><b className="adm-pnl-missing">No head yet. Give someone the post &ldquo;{team.name} Head&rdquo; under People.</b></div></li>}
                  {heads.length > 1 && <li><b className="adm-pnl-missing">{heads.length} people are {team.name} Head, so all of them can evaluate.</b></li>}
                </React.Fragment>
              );
            })}
          </ul>
        </div>
        <div>
          <h4 className="adm-section-title">Other members: one scorecard together</h4>
          {others.length > 1 && <p className="adm-muted">{holder.name} fills it in at first, and can hand it to another one of them during the call. The rest see it live.</p>}
          <ul className="adm-pnl-list">
            {others.map(row)}
            {!others.length && <li className="adm-muted">Nobody yet. Add them to the Core Committee under People.</li>}
          </ul>
        </div>
      </div>}
    </div>
  );
}

/** 'Technical (4), Design (1)' */
const inWords = (votes) => votes.map((v) => `${v.choice} (${v.votes})`).join(', ');

/** The marks, team and position on one scorecard, to correct them or to fill them in for the panel. */
function EvaluationEditor({ card, teams, positions, busy, onSave, onCancel }) {
  const [form, setForm] = useState({ marks: card.marks || {}, team: card.best || '', position: card.position || '', comment: card.comment || '' });
  const choice = (key, list) => ({
    value: form[key],
    onChange: (v) => setForm({ ...form, [key]: v }),
    required: true,
    // One that was taken off the list later can stay
    options: [['', 'Choose'], ...(!card[key] || list.includes(card[key]) ? list : [card[key], ...list])],
  });
  return (
    <form className="adm-evs-form" onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
      {card.form.map((q) => (
        <label key={q.id} className="adm-evs-mark">
          <span>{q.label}</span>
          <input
            className="adm-input" type="number" min="0" max={q.max} step="0.5" required
            value={form.marks[q.id] ?? ''}
            onChange={(e) => setForm({ ...form, marks: { ...form.marks, [q.id]: e.target.value } })}
          />
          <small>/ {q.max}</small>
        </label>
      ))}
      <Field label="Best team" {...choice('team', teams)} />
      <Field label="Position" {...choice('position', positions)} />
      <Field label="Comment" rows={2} maxLength={600} value={form.comment} onChange={(comment) => setForm({ ...form, comment })} />
      <FormActions onCancel={onCancel}>
        <Button type="submit" variant="primary" disabled={busy}>Save</Button>
      </FormActions>
    </form>
  );
}

/** Every scorecard of one candidate, side by side. The admin can correct, fill in or delete each of them. */
export function EvaluationSummary({ ivRow, board, runIv, busy }) {
  const { settings, panel = [], teams = [] } = board;
  const [editing, setEditing] = useState('');
  const sheets = ivRow.evaluations || [];
  // Scores from before every team had its own form
  const older = sheets.length ? [] : Object.values(ivRow.scores || {});
  const place = (id) => CARDS.findIndex((c) => c.id === id);
  const cards = [
    ...sheets.map((e) => ({ ...e, key: e.id, evaluationId: e.id, team: cardName(e.forTeam), best: e.team, order: place(e.forTeam) })),
    ...older.map((e) => ({ ...e, key: e.by, team: 'Earlier score', form: settings.criteria, order: 0 })),
    ...openScorecards(panel, sheets).map(({ id: card, name, people }) => ({
      key: card, personId: card === SHARED.id ? sharedCardWith(panel, settings.moderators).holder.id : people[0].id, team: name, by: people.map((p) => p.name).join(', '), ...scorecardFor(settings.forms, card, ivRow.recruitment?.answers), order: place(card),
    })),
  ].sort((a, b) => a.order - b.order);
  const id = ivRow.candidateId;

  const save = async (card, form) => {
    const out = await runIv(ivRow.id, 'evaluation', { ...form, id, evaluationId: card.evaluationId, personId: card.personId }, `${card.team} scorecard saved.`);
    if (out) setEditing('');
  };
  const remove = (card) =>
    window.confirm(`Delete the ${card.team} scorecard of ${ivRow.customer?.name || 'this candidate'}, saved by ${card.by}? The marks cannot be brought back, but they can be filled in again.`) &&
    runIv(ivRow.id, 'delete-evaluation', { id, evaluationId: card.evaluationId }, `${card.team} scorecard deleted.`);

  return (
    <div className="adm-evs">
      <p className="adm-muted">Interview ID {ivRow.id}</p>
      {ivRow.score !== null && (
        <p>
          Average <strong>{ivRow.score} / 100</strong> from {sheets.length + older.length} {sheets.length + older.length === 1 ? 'scorecard' : 'scorecards'}. Each one counts the same.
        </p>
      )}
      <PanelSuggests evaluations={sheets} />
      <div className="adm-evs-grid">
        {cards.map((c) => (
          <article key={c.key} className={c.marks ? '' : 'is-waiting'}>
            <header>
              <div><h4>{c.team}</h4><span className="adm-muted">{c.by}{c.isGeneral && ' · general scorecard'}</span></div>
              {c.marks && <strong>{marksOf(c.form, c.marks)}<small> / {maxOf(c.form)}</small></strong>}
            </header>
            {editing === c.key ? (
              <EvaluationEditor card={c} teams={teams} positions={settings.positions} busy={busy} onSave={(form) => save(c, form)} onCancel={() => setEditing('')} />
            ) : (
              <>
                {c.marks ? (
                  <>
                    <dl>{c.form.map((q) => <div key={q.id}><dt>{q.label}</dt><dd>{c.marks[q.id] ?? '–'}<small> / {q.max}</small></dd></div>)}</dl>
                    {c.best && <p>Best team: <strong>{c.best}</strong></p>}
                    {c.position && <p>Position: <strong>{c.position}</strong></p>}
                    {c.comment && <p>&ldquo;{c.comment}&rdquo;</p>}
                    {c.isFill && <p className="adm-muted">Filled in by the {c.title} for the head</p>}
                    {c.byAdmin && <p className="adm-muted">Changed by the admin</p>}
                  </>
                ) : <p className="adm-muted">Not filled in yet</p>}
                {(c.evaluationId || (c.personId && ivRow.status !== 'skipped')) && (
                  <div className="adm-pnl-buttons">
                    <Button size="sm" icon={Pencil} disabled={busy} onClick={() => setEditing(c.key)} aria-label={`${c.marks ? 'Edit' : 'Fill in'} the ${c.team} scorecard`}>{c.marks ? 'Edit' : 'Fill in'}</Button>
                    {c.evaluationId && <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={() => remove(c)} aria-label={`Delete the ${c.team} scorecard`}>Delete</Button>}
                  </div>
                )}
              </>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

/** The teams and positions on the scorecards, with how many chose them. */
export function PanelSuggests({ evaluations }) {
  const [teams, positions] = ['team', 'position'].map((field) => votesFor(field, evaluations));
  if (!teams.length) return null;
  return <div className="adm-muted">The panel suggests: {inWords(teams)}{positions.length > 0 && <>. Position: {inWords(positions)}</>}</div>;
}

const OTHER = '__other__';

/** The final team and position of a board member, chosen by the admin. onType opens a box for any other position. */
export function FinalChoice({ ivRow, teams, positions, name, busy, onChange, onType }) {
  const select = (label, value, list, pick, more) => (
    <label>
      <span className="adm-muted">{label}</span>
      <select className="adm-input" value={value || ''} disabled={busy} onChange={(e) => pick(e.target.value)} aria-label={`${label} of ${name}`}>
        <option value="">Not chosen</option>
        {(!value || list.includes(value) ? list : [value, ...list]).map((v) => <option key={v} value={v}>{v}</option>)}
        {more}
      </select>
    </label>
  );
  return (
    <div className="adm-team">
      {select('Final team', ivRow.team, teams, (team) => onChange({ team }, team ? `${name}: ${team} team.` : `${name} has no team now.`))}
      {select(
        'Final position', ivRow.ebRole, positions,
        (ebRole) => (ebRole === OTHER ? onType() : onChange({ ebRole }, ebRole ? `${name}: ${ebRole}.` : `${name} has no position now.`)),
        <option value={OTHER}>Type another…</option>
      )}
    </div>
  );
}
