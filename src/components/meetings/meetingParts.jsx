import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Video } from 'lucide-react';
import { api } from '../../utils/api';
import { useNow } from '../../utils/useEvents';
import { STAGE_WORDS, canJoin, endOf, lengthInWords, meetingDay, meetingStage, meetingTime, opensAt, startOf } from '../../utils/meetings';

/** What the members' screens share: their meetings, and one of them with its Join Meeting button. */

/** The signed-in member's meetings. New ones and changes appear by themselves. */
export function useMeetings(on = true) {
  const [home, setHome] = useState(null);
  const [problem, setProblem] = useState('');
  const load = useCallback(async () => {
    try {
      setHome(await api('/api/meeting?action=home'));
      setProblem('');
    } catch (err) {
      setProblem(err.message);
    }
  }, []);
  useEffect(() => {
    if (!on) return undefined;
    load();
    const look = () => document.visibilityState === 'visible' && load();
    const timer = setInterval(look, 30000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [on, load]);
  return { home, problem, load };
}

/** Those that can be joined now, and those still ahead. */
export const nowAndLater = (meetings, now) => ({
  open: meetings.filter((m) => canJoin(m, now)),
  later: meetings.filter((m) => !canJoin(m, now) && now < startOf(m)),
});

/** '5:30 pm', with the day when that is not today. */
function opening(meeting, now) {
  const at = opensAt(meeting);
  return meetingDay(at) === meetingDay(now) ? meetingTime(at) : `${meetingTime(at)}, ${meetingDay(at)}`;
}

/** Why the button cannot be pressed yet, or what else to know about this meeting. */
export function meetingNote(meeting, now) {
  const stage = meetingStage(meeting, now);
  if (stage === 'cancelled') return 'This meeting does not take place.';
  if (stage === 'scheduled') return `You can join from ${opening(meeting, now)}`;
  if (stage === 'over') return `Planned until ${meetingTime(endOf(meeting))}. You can still join if it takes longer.`;
  return '';
}

export function MeetingState({ meeting, now }) {
  const stage = meetingStage(meeting, now);
  return <span className={`mtg-state is-${stage}`}>{STAGE_WORDS[stage]}</span>;
}

/** Goes straight into the call once the meeting is open. `main` and `wait` are its looks then and before. */
export function JoinButton({ meeting, now, className, main, wait = '' }) {
  if (meetingStage(meeting, now) === 'cancelled') return null;
  if (!canJoin(meeting, now)) return <button type="button" disabled className={`${className} ${wait}`}><Video aria-hidden="true" /> Join Meeting</button>;
  return (
    <Link to={`/meetings/${encodeURIComponent(meeting.id)}`} state={{ join: true }} className={`${className} ${main}`} aria-label={`Join Meeting: ${meeting.title}`}>
      <Video aria-hidden="true" /> Join Meeting
    </Link>
  );
}

export function MeetingRow({ meeting: m, now }) {
  const note = meetingNote(m, now);
  return (
    <li className={canJoin(m, now) ? 'is-next' : ''}>
      <div className="ivr-row">
        <time dateTime={m.startsAt}>
          {meetingTime(startOf(m))}
          <small>{new Date(m.startsAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' })}</small>
          <small>{lengthInWords(m.minutes)}</small>
        </time>
        <div>
          <strong>{m.title}</strong> <MeetingState meeting={m} now={now} />
          {m.about && <p className="mtg-about">{m.about}</p>}
          {note && <p>{note}</p>}
        </div>
        <div className="ivr-row-buttons"><JoinButton meeting={m} now={now} className="ivr-btn" main="is-main" /></div>
      </div>
    </li>
  );
}

/** On the other dashboards: what can be joined now, or else the next meeting. */
export function NextMeetings({ home }) {
  const now = useNow(10000);
  if (!home?.person) return null;
  const { open, later } = nowAndLater(home.meetings, now);
  const shown = open.length ? open : later.slice(0, 1);
  if (!shown.length) return null;
  return (
    <section>
      <div className="mtg-head">
        <h2>{home.groups.join(' and ')} meeting{shown.length > 1 && 's'}</h2>
        <Link to="/meetings" className="ivr-text"><CalendarDays aria-hidden="true" /> All meetings</Link>
      </div>
      <ul className="ivr-list">{shown.map((m) => <MeetingRow key={m.id} meeting={m} now={now} />)}</ul>
    </section>
  );
}
