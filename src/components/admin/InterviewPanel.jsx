import React, { useState } from 'react';
import { ClipboardCheck, Copy, KeyRound, Mail, Pencil, UsersRound, Video } from 'lucide-react';
import { api } from '../../utils/api';
import { TEAMS, headsToEvaluate, marksOf, maxOf, teamName } from '../../utils/interviewPanel';
import { Badge, Button } from './AdminUI';

/** The interview panel in Admin → ISF Members & EB: who is on it, and what the heads said. */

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

/** Every head's own form for one candidate, side by side. Nobody can change them here. */
export function EvaluationSummary({ ivRow, board }) {
  const { settings, panel = [] } = board;
  const sheets = ivRow.evaluations || [];
  // Scores from before every team had its own form
  const older = sheets.length ? [] : Object.values(ivRow.scores || {});
  const place = (id) => TEAMS.findIndex((t) => t.id === id);
  const cards = [
    ...sheets.map((e) => ({ ...e, key: e.id, team: teamName(e.forTeam), best: e.team, order: place(e.forTeam) })),
    ...older.map((e) => ({ ...e, key: e.by, team: 'Earlier score', form: settings.criteria, order: 0 })),
    ...headsToEvaluate(panel, sheets).map((p) => ({ key: p.id, team: p.team, by: p.name, order: place(p.teamId) })),
  ].sort((a, b) => a.order - b.order);

  return (
    <div className="adm-evs">
      {ivRow.score !== null && (
        <p>
          Average <strong>{ivRow.score} / 100</strong> from {sheets.length + older.length} {sheets.length + older.length === 1 ? 'evaluation' : 'evaluations'}.
          {ivRow.teamVotes?.length > 0 && <> Best team: {ivRow.teamVotes.map((v) => `${v.team} (${v.votes})`).join(', ')}.</>}
        </p>
      )}
      <div className="adm-evs-grid">
        {cards.map((c) => (
          <article key={c.key} className={c.marks ? '' : 'is-waiting'}>
            <header>
              <div><h4>{c.team}</h4><span className="adm-muted">{c.by}</span></div>
              {c.marks && <strong>{marksOf(c.form, c.marks)}<small> / {maxOf(c.form)}</small></strong>}
            </header>
            {c.marks ? (
              <>
                <dl>{c.form.map((q) => <div key={q.id}><dt>{q.label}</dt><dd>{c.marks[q.id] ?? '–'}<small> / {q.max}</small></dd></div>)}</dl>
                {c.best && <p>Best team: <strong>{c.best}</strong></p>}
                {c.comment && <p>&ldquo;{c.comment}&rdquo;</p>}
              </>
            ) : <p className="adm-muted">Not evaluated yet</p>}
          </article>
        ))}
      </div>
    </div>
  );
}

/** What the heads recommended, and the final team chosen by the admin. */
export function TeamChoice({ ivRow, teams, name, busy, onChange }) {
  const votes = ivRow.teamVotes || [];
  const options = ivRow.team && !teams.includes(ivRow.team) ? [ivRow.team, ...teams] : teams;
  return (
    <div className="adm-team">
      {votes.length > 0 && <span className="adm-muted">Heads suggest: {votes.map((v) => `${v.team} (${v.votes})`).join(', ')}</span>}
      <select className="adm-input" value={ivRow.team || ''} disabled={busy} onChange={(e) => onChange(e.target.value)} aria-label={`Final team for ${name}`}>
        <option value="">Final team: not chosen</option>
        {options.map((t) => <option key={t} value={t}>Final team: {t}</option>)}
      </select>
    </div>
  );
}

export function EvaluatedBadge({ ivRow, heads }) {
  const n = new Set((ivRow.evaluations || []).map((e) => e.forTeam)).size;
  if (!n) return null;
  return <Badge tone={n >= heads ? 'ok' : 'wait'} icon={n >= heads ? ClipboardCheck : UsersRound}>{n} of {Math.max(n, heads)} heads</Badge>;
}
