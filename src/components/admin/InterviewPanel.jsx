import React, { useState } from 'react';
import { ClipboardCheck, Copy, KeyRound, Mail, Pencil, Trash2, UsersRound, Video } from 'lucide-react';
import { api } from '../../utils/api';
import { TEAMS, headsToEvaluate, marksOf, maxOf, teamName, votesFor } from '../../utils/interviewPanel';
import { Badge, Button, Field, FormActions } from './AdminUI';

/**
 * The interview panel in Admin → EB recruitment: who is on it, what the heads said, and what the admin
 * makes of it.
 */

export function PanelCard({ board, showToast, setPlace }) {
  const { panel = [], email } = board;
  const [busy, setBusy] = useState('');
  const [links, setLinks] = useState(false);
  const others = panel.filter((p) => !p.isHead);
  const noEmail = panel.filter((p) => !p.email).length;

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
      <div className="adm-card-head">
        <h3>Interview panel</h3>
        <div className="adm-pnl-buttons">
          <Button size="sm" icon={KeyRound} aria-expanded={links} onClick={() => setLinks(!links)}>{links ? 'Hide sign-in links' : 'Sign-in links'}</Button>
          <a href="/interview" target="_blank" rel="noreferrer" className="adm-btn adm-btn--secondary adm-btn--sm"><Video aria-hidden="true" /> Open interviews</a>
        </div>
      </div>
      <p className="adm-head-text">
        {links
          ? 'Only for someone who cannot get the login code by email. Each link signs in that one person and works for 30 days. A new link switches off the old one.'
          : 'Nobody needs a link. Everyone here signs in on the website\'s login page with their email from People. Team heads then get their own dashboard, with the form of their team.'}
      </p>
      {!email && <p className="adm-warn">Emails are not set up on this server, so login codes cannot be sent. Until they are, use the sign-in links.</p>}
      {noEmail > 0 && (
        <p className="adm-warn">
          {noEmail === 1 ? '1 person has' : `${noEmail} people have`} no email yet, so they cannot sign in.
        </p>
      )}
      <div className="adm-pnl">
        <div>
          <h4 className="adm-section-title">Team heads: join and evaluate</h4>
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
          <h4 className="adm-section-title">Other members: join and ask questions</h4>
          <ul className="adm-pnl-list">
            {others.map(row)}
            {!others.length && <li className="adm-muted">Nobody yet. Add them to the Core Committee under People.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** 'Technical (4), Design (1)' */
const inWords = (votes) => votes.map((v) => `${v.choice} (${v.votes})`).join(', ');

/** The marks, team and position of one head, to correct them or to fill them in for that head. */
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

/** Every head's own form for one candidate, side by side. The admin can correct, fill in or delete each of them. */
export function EvaluationSummary({ ivRow, board, runIv, busy }) {
  const { settings, panel = [], teams = [] } = board;
  const [editing, setEditing] = useState('');
  const sheets = ivRow.evaluations || [];
  // Scores from before every team had its own form
  const older = sheets.length ? [] : Object.values(ivRow.scores || {});
  const place = (id) => TEAMS.findIndex((t) => t.id === id);
  const cards = [
    ...sheets.map((e) => ({ ...e, key: e.id, evaluationId: e.id, team: teamName(e.forTeam), best: e.team, order: place(e.forTeam) })),
    ...older.map((e) => ({ ...e, key: e.by, team: 'Earlier score', form: settings.criteria, order: 0 })),
    ...headsToEvaluate(panel, sheets).map((p) => ({ key: p.id, personId: p.id, team: p.team, by: p.name, form: settings.forms[p.teamId], order: place(p.teamId) })),
  ].sort((a, b) => a.order - b.order);
  const id = ivRow.candidateId;

  const save = async (card, form) => {
    const out = await runIv(ivRow.id, 'evaluation', { ...form, id, evaluationId: card.evaluationId, personId: card.personId }, `Evaluation of the ${card.team} Head saved.`);
    if (out) setEditing('');
  };
  const remove = (card) =>
    window.confirm(`Delete the evaluation ${card.by} gave ${ivRow.customer?.name || 'this candidate'}? The marks cannot be brought back, but they can evaluate again.`) &&
    runIv(ivRow.id, 'delete-evaluation', { id, evaluationId: card.evaluationId }, `Evaluation of the ${card.team} Head deleted.`);

  return (
    <div className="adm-evs">
      {ivRow.score !== null && (
        <p>
          Average <strong>{ivRow.score} / 100</strong> from {sheets.length + older.length} {sheets.length + older.length === 1 ? 'evaluation' : 'evaluations'}.
        </p>
      )}
      <HeadsSuggest evaluations={sheets} />
      <div className="adm-evs-grid">
        {cards.map((c) => (
          <article key={c.key} className={c.marks ? '' : 'is-waiting'}>
            <header>
              <div><h4>{c.team}</h4><span className="adm-muted">{c.by}</span></div>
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
                    {c.byAdmin && <p className="adm-muted">Changed by the admin</p>}
                  </>
                ) : <p className="adm-muted">Not evaluated yet</p>}
                {(c.evaluationId || (c.personId && ivRow.status !== 'skipped')) && (
                  <div className="adm-pnl-buttons">
                    <Button size="sm" icon={Pencil} disabled={busy} onClick={() => setEditing(c.key)} aria-label={`${c.marks ? 'Edit' : 'Fill in'} the ${c.team} Head's evaluation`}>{c.marks ? 'Edit' : 'Fill in'}</Button>
                    {c.evaluationId && <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={() => remove(c)} aria-label={`Delete the ${c.team} Head's evaluation`}>Delete</Button>}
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

/** The teams and positions the heads recommended, with how many of them did. */
export function HeadsSuggest({ evaluations }) {
  const [teams, positions] = ['team', 'position'].map((field) => votesFor(field, evaluations));
  if (!teams.length) return null;
  return <div className="adm-muted">Heads suggest: {inWords(teams)}{positions.length > 0 && <>. Position: {inWords(positions)}</>}</div>;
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

export function EvaluatedBadge({ ivRow, heads }) {
  const n = new Set((ivRow.evaluations || []).map((e) => e.forTeam)).size;
  if (!n) return null;
  return <Badge tone={n >= heads ? 'ok' : 'wait'} icon={n >= heads ? ClipboardCheck : UsersRound}>{n} of {Math.max(n, heads)} heads</Badge>;
}
