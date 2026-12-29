import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, CheckCircle2, FileText, LogOut, RefreshCw, UserRound, Video } from 'lucide-react';
import SiteLogo from '../SiteLogo';
import { Answers, when } from './candidateParts';
import { NextMeetings, useMeetings } from '../meetings/meetingParts';
import { stageOf } from '../../utils/interviewPanel';

const STAGES = [
  { id: 'ongoing', label: 'In Progress' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'pending', label: 'No time yet', hint: 'The recruitment team sets the time of these candidates.' },
  { id: 'finished', label: 'Completed' },
];

function Row({ interview: i, stage, main, person }) {
  const [open, setOpen] = useState(false);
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
          {i.mine && <p className="ivr-saved"><CheckCircle2 aria-hidden="true" /> {person.isHead ? 'You' : 'You all'} gave {i.mine.got} / {i.mine.max}, best for {i.mine.team}{i.mine.position && ` as ${i.mine.position}`}{i.mine.byAdmin && ' (changed by the recruitment team)'}</p>}
          {stage === 'ongoing' && !i.mine && <p className="ivr-todo">{person.isHead ? 'Your scorecard' : 'The shared scorecard'} is not saved yet</p>}
        </div>
        <div className="ivr-row-buttons">
          {i.answers.length > 0 && (
            <button type="button" className="ivr-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
              <FileText aria-hidden="true" /> {open ? 'Close form' : 'Form'}
            </button>
          )}
        </div>
      </div>
      {open && <Answers answers={i.answers} />}
    </li>
  );
}

/** The one door to all interviews, and who is inside now. */
function RoomCard({ room, person }) {
  const { active, queue = [], moderator } = room || {};
  const waiting = queue.filter((q) => q.here).length;
  const does = moderator
    ? 'You are a moderator: you let candidates in from the waiting room and finish each interview.'
    : person.isHead
      ? `Your scorecard is open during each interview, from the moment the candidate is let in. It is the ${person.team} one for those who chose ${person.team}, and the general one for the others.`
      : 'You ask questions, and fill in one scorecard together with the other Core Committee members.';
  return (
    <section className="ivr-room">
      <div>
        <h2>Interview room</h2>
        <p>{active ? <><strong>{active.name}</strong> is in the room now.</> : 'No candidate is in the room now.'}{moderator && waiting > 0 && ` ${waiting === 1 ? '1 candidate is' : `${waiting} candidates are`} waiting.`}</p>
        <p className="ivr-small">Join once and stay for all interviews. {does}</p>
      </div>
      <Link to="/interview/room" state={{ join: true }} className="ivr-btn is-main"><Video aria-hidden="true" /> Join Interview Room</Link>
    </section>
  );
}

/** Every interview of the round, for a team head (/team-head) or another panel member (/interview). */
export default function Dashboard({ home, room, onReload, onSignOut }) {
  const { person, interviews, round } = home;
  const [show, setShow] = useState('all');
  const meetings = useMeetings().home;

  const groups = { ongoing: [], waiting: [], scheduled: [], pending: [], finished: [] };
  const rows = interviews.map((i) => ({ ...i, stage: stageOf(i, room), ...(room?.active?.id === i.id && { mine: room.mine }) }));
  rows.forEach((i) => groups[i.stage === 'missed' ? 'finished' : i.stage].push(i));
  groups.finished.sort((a, b) => String(b.slotAt).localeCompare(String(a.slotAt)));

  // Only a moderator is told who is in the waiting room
  const stages = STAGES.filter((s) => (s.id !== 'pending' || person.isHead) && (s.id !== 'waiting' || room?.moderator));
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
      <RoomCard room={room} person={person} />

      <div className="ivr-tabs" role="group" aria-label="Show interviews">
        {[{ id: 'all', label: 'All' }, ...stages].map((s) => (
          <button key={s.id} type="button" className={show === s.id ? 'is-on' : ''} aria-pressed={show === s.id} onClick={() => setShow(s.id)}>
            {s.label} <b>{s.id === 'all' ? rows.length : groups[s.id].length}</b>
          </button>
        ))}
      </div>

      {(!shown.length || (show !== 'all' && !groups[show].length)) ? (
        <p className="ivr-none">{show === 'all' ? person.isHead ? 'No candidates yet. They appear here once they send the recruitment form.' : 'No interviews yet. They appear here once the recruitment team sets a time.' : 'No interviews here right now.'}</p>
      ) : shown.map((s) => (
        <section key={s.id}>
          <h2 className={`ivr-stage is-${s.id}`}>{s.label}</h2>
          {s.hint && <p className="ivr-small">{s.hint}</p>}
          <ul className="ivr-list">
            {groups[s.id].map((i) => (
              <Row key={i.id} interview={i} stage={i.stage} main={s.id === 'ongoing'} person={person} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
