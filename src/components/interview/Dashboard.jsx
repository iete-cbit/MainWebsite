import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, CheckCircle2, ClipboardList, FileText, LogOut, RefreshCw, UserRound, Video } from 'lucide-react';
import SiteLogo from '../SiteLogo';
import Evaluation from './Evaluation';
import { NextMeetings, useMeetings } from '../meetings/meetingParts';
import { useNow } from '../../utils/useEvents';
import { stageOf } from '../../utils/interviewPanel';

const STAGES = [
  { id: 'ongoing', label: 'Ongoing' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'pending', label: 'Pending', hint: 'These candidates have no interview time yet. The recruitment team sets it.' },
  { id: 'finished', label: 'Finished' },
];

const when = (iso, options) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options });
const endOf = (i) => new Date(i.slotAt).getTime() + i.minutes * 60000;

/** What the candidate wrote in the recruitment form. */
function Answers({ answers }) {
  return (
    <dl className="ivr-answers">
      {answers.map((a) => <div key={a.id}><dt>{a.label}</dt><dd>{a.type === 'url' ? <a href={a.value} target="_blank" rel="noopener noreferrer">{a.value}</a> : a.value}</dd></div>)}
    </dl>
  );
}

function Row({ interview: i, stage, main, home, now, onSaved }) {
  const { person, form, teams, positions } = home;
  const [open, setOpen] = useState(''); // '' | 'form' | 'marks'
  const toggle = (part) => setOpen(open === part ? '' : part);
  const met = stage === 'ongoing' || stage === 'finished' || stage === 'missed';
  const canJoin = i.slotAt && now < endOf(i) + 30 * 60000;
  return (
    <li className={main ? 'is-next' : ''}>
      <div className="ivr-row">
        {i.slotAt ? (
          <time dateTime={i.slotAt}>
            {when(i.slotAt, { hour: '2-digit', minute: '2-digit' })}
            <small>{when(i.slotAt, { weekday: 'short', day: 'numeric', month: 'short' })}</small>
            <small>{i.minutes} min</small>
          </time>
        ) : <span className="ivr-no-time">No time yet</span>}
        <div>
          <strong>{i.name}</strong>
          <p>{i.about}</p>
          {stage === 'missed' && <p>Did not join</p>}
          {i.mine && <p className="ivr-saved"><CheckCircle2 aria-hidden="true" /> You gave {i.mine.got} / {i.mine.max}, best for {i.mine.team}{i.mine.position && ` as ${i.mine.position}`}{i.mine.byAdmin && ' (changed by the recruitment team)'}</p>}
          {person.isHead && met && !i.mine && stage !== 'missed' && <p className="ivr-todo">Your evaluation is not saved yet</p>}
        </div>
        <div className="ivr-row-buttons">
          {i.answers.length > 0 && (
            <button type="button" className="ivr-btn" aria-expanded={open === 'form'} onClick={() => toggle('form')}>
              <FileText aria-hidden="true" /> {open === 'form' ? 'Close form' : 'Form'}
            </button>
          )}
          {person.isHead && (met || i.mine) && (
            <button type="button" className="ivr-btn" aria-expanded={open === 'marks'} onClick={() => toggle('marks')}>
              <ClipboardList aria-hidden="true" /> {open === 'marks' ? 'Close' : i.mine ? 'Change' : 'Evaluate'}
            </button>
          )}
          {canJoin && (
            <Link to={`/interview/${encodeURIComponent(i.id)}`} state={{ join: true }} className={`ivr-btn${main ? ' is-main' : ''}`}>
              <Video aria-hidden="true" /> Join Interview
            </Link>
          )}
        </div>
      </div>
      {open === 'form' && <Answers answers={i.answers} />}
      {open === 'marks' && <Evaluation interview={i} person={person} questions={form} teams={teams} positions={positions} onSaved={onSaved} />}
    </li>
  );
}

/** Every interview of the round, for a team head (/team-head) or another panel member (/interview). */
export default function Dashboard({ home, onSaved, onReload, onSignOut }) {
  const { person, interviews, round } = home;
  const [show, setShow] = useState('all');
  const now = useNow();
  const meetings = useMeetings().home;

  const groups = { ongoing: [], scheduled: [], pending: [], finished: [] };
  const rows = interviews.map((i) => ({ ...i, stage: stageOf(i, now) }));
  rows.forEach((i) => groups[i.stage === 'missed' ? 'finished' : i.stage].push(i));
  const unsaved = (i) => person.isHead && i.stage === 'finished' && !i.mine;
  groups.finished.sort((a, b) => unsaved(b) - unsaved(a) || String(b.slotAt).localeCompare(String(a.slotAt)));
  const missing = groups.finished.filter(unsaved).length;
  const next = groups.ongoing[0] ? null : groups.scheduled[0];

  const stages = STAGES.filter((s) => s.id !== 'pending' || person.isHead);
  const shown = stages.filter((s) => (show === 'all' ? groups[s.id].length > 0 : s.id === show));

  return (
    <div className="ivr-page">
      <header className="ivr-page-head">
        <Link to="/" aria-label="Back to the website" title="Back to the website"><SiteLogo className="ivr-logo" /></Link>
        <div>
          <h1>{person.isHead ? `${person.team} Head Dashboard` : 'Interviews'}</h1>
          <p>{person.name}, {person.title}. Interviews {round}.</p>
        </div>
        <div className="ivr-page-buttons">
          {meetings?.person && <Link to="/meetings" className="ivr-btn"><CalendarDays aria-hidden="true" /> Meetings</Link>}
          {home.details && !home.details.ask && <Link to="/my-details" className="ivr-btn"><UserRound aria-hidden="true" /> My details</Link>}
          <button type="button" className="ivr-btn" onClick={onReload}><RefreshCw aria-hidden="true" /> Refresh</button>
          <button type="button" className="ivr-btn" onClick={onSignOut}><LogOut aria-hidden="true" /> Sign out</button>
        </div>
      </header>
      {home.details?.ask && (
        <div className="ivr-ask">
          <p><strong>Please fill in your details for the website.</strong> Still missing: {home.details.missing.join(', ')}.</p>
          <Link to="/my-details" className="ivr-btn is-main"><UserRound aria-hidden="true" /> Fill in my details</Link>
        </div>
      )}
      <NextMeetings home={meetings} />
      {!person.isHead && <p>You can join every interview and ask questions. The five team heads give the scores.</p>}
      {missing > 0 && <p className="ivr-missing">{missing === 1 ? '1 finished interview still needs your evaluation.' : `${missing} finished interviews still need your evaluation.`}</p>}

      <div className="ivr-tabs" role="group" aria-label="Show interviews">
        {[{ id: 'all', label: 'All' }, ...stages].map((s) => (
          <button key={s.id} type="button" className={show === s.id ? 'is-on' : ''} aria-pressed={show === s.id} onClick={() => setShow(s.id)}>
            {s.label} <b>{s.id === 'all' ? rows.length : groups[s.id].length}</b>
          </button>
        ))}
      </div>

      {(!shown.length || (show !== 'all' && !groups[show].length)) ? (
        <p className="ivr-none">{show === 'all' ? person.isHead ? 'No candidates yet. They appear here once they send the recruitment form.' : 'No interviews yet. They appear here once the recruitment team sets a time.' : `No ${show} interviews right now.`}</p>
      ) : shown.map((s) => (
        <section key={s.id}>
          <h2 className={`ivr-stage is-${s.id}`}>{s.label}</h2>
          {s.hint && <p className="ivr-small">{s.hint}</p>}
          <ul className="ivr-list">
            {groups[s.id].map((i) => (
              <Row key={i.id} interview={i} stage={i.stage} main={s.id === 'ongoing' || i === next} home={home} now={now} onSaved={onSaved} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
