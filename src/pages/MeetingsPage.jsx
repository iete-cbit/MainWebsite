import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ClipboardList, Loader2, LogOut, RefreshCw, UserRound, Video } from 'lucide-react';
import SiteLogo from '../components/SiteLogo';
import InterviewRoom from '../components/interview/InterviewRoom';
import Lobby, { savedChoice } from '../components/interview/Lobby';
import { MeetingRow, MeetingState, meetingNote, nowAndLater, useMeetings } from '../components/meetings/meetingParts';
import { api } from '../utils/api';
import { turnOffDevice } from '../utils/chatAlerts';
import { readDraft, writeDraft } from '../utils/draft';
import { canJoin, lengthInWords, meetingDay, meetingHours, startOf } from '../utils/meetings';
import { useNow } from '../utils/useEvents';
import { notifyStudentAuthChange } from '../utils/useStudentProfile';

/**
 * /meetings       the Core Committee dashboard: the member's meetings, each with its Join button
 * /meetings/<id>  one meeting: the video call, or when it opens
 * Everyone signs in on the website's usual login page. Two links open one meeting without that: the one in
 * our reminder email (#in=), and the one the admin shares with people outside the group (#guest=).
 */

const post = (action, body = {}) => api(`/api/meeting?action=${action}`, { method: 'POST', body });

const toLogin = (path) => <Navigate to={`/login?next=${encodeURIComponent(path)}`} replace />;

function NotForYou({ groups = 'Core Committee' }) {
  return (
    <div className="ivr-lobby">
      <div className="ivr-lobby-card">
        <h1>This page is for {groups} members</h1>
        <p>The email you are signed in with is not in the {groups}. If you are a member, ask the IETE team to add this email under People in the admin panel.</p>
        <Link to="/login" className="ivr-btn is-main is-wide">Open my account</Link>
      </div>
    </div>
  );
}

const KEY = /^#(in|guest)=(.+)$/;

/** The key from our email or a shared link: { token } or { guest }. Kept in this tab, taken out of the address. */
function useKey(id) {
  // Another link for the same meeting, opened in this tab
  useEffect(() => {
    const again = () => KEY.test(window.location.hash) && window.location.reload();
    window.addEventListener('hashchange', again);
    return () => window.removeEventListener('hashchange', again);
  }, []);
  return useState(() => {
    const [, kind, written] = KEY.exec(window.location.hash) || [];
    const place = `meeting-key:${id}`;
    if (!kind) return readDraft(place);
    window.history.replaceState(window.history.state, '', window.location.pathname);
    let key = written;
    try {
      key = decodeURIComponent(written);
    } catch {
      // the server says that it does not work
    }
    const keys = kind === 'guest' ? { guest: key } : { token: key };
    writeDraft(place, keys);
    return keys;
  })[0];
}

const NAME = 'meeting-guest-name';

function OneMeeting({ id }) {
  const navigate = useNavigate();
  const now = useNow(5000);
  const { token, guest } = useKey(id);
  const [name, setName] = useState(() => readDraft(NAME).name || '');
  const [waiting, setWaiting] = useState(false);
  // After a refresh the browser may block the sound until something is pressed, so not then
  const [straightIn] = useState(useLocation().state?.join === true && navigator.userActivation?.hasBeenActive !== false);
  const [page, setPage] = useState(null);
  const [joined, setJoined] = useState(null);
  const [choice, setChoice] = useState(null);
  const [joining, setJoining] = useState(straightIn);
  const [problem, setProblem] = useState('');
  const [failed, setFailed] = useState('');

  const load = useCallback(async () => {
    try {
      setPage(await post('open', { id, token, guest }));
      setFailed('');
    } catch (err) {
      setFailed(err.message);
    }
  }, [id, token, guest]);

  const join = async (picked) => {
    if (page?.guest && !name.trim()) {
      setProblem('Please type your name, so that the others know who you are.');
      return;
    }
    setJoining(true);
    setProblem('');
    try {
      const call = await post('join', { id, token, guest, name });
      setChoice(picked);
      setWaiting(Boolean(call.waiting));
      if (!call.waiting) setJoined(call);
    } catch (err) {
      setWaiting(false);
      setProblem(err.message);
      load(); // the meeting may have been changed or cancelled
    } finally {
      setJoining(false);
    }
  };

  useEffect(() => {
    load();
    if (straightIn) join(savedChoice());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A guest goes in by themself once a member is there
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => join(choice), 4000);
    return () => clearInterval(timer);
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new time or a cancelled meeting shows by itself, until the call is open
  useEffect(() => {
    if (joined) return undefined;
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 20000);
    return () => clearInterval(timer);
  }, [joined, load]);

  const leave = () => {
    setJoined(null);
    load();
    if (page?.member) navigate('/meetings');
  };

  const { meeting, member, signedIn } = page || {};
  if (joined && meeting) return <InterviewRoom joined={joined} choice={choice} onLeave={leave} title={meeting.title} leaveLabel="Leave the meeting" />;
  if (failed && !meeting) {
    return (
      <div className="ivr-lobby">
        <div className="ivr-lobby-card">
          <h1>This meeting cannot be opened</h1>
          <p role="alert">{failed}</p>
          <button type="button" className="ivr-btn is-main is-wide" onClick={load}>Try again</button>
          <Link to="/meetings" className="ivr-text">All meetings</Link>
        </div>
      </div>
    );
  }
  if (!page || (straightIn && joining)) return <div className="ivr-lobby"><p className="ivr-waiting" role="status"><Loader2 className="animate-spin" aria-hidden="true" /> {straightIn ? 'Joining the meeting...' : 'Loading...'}</p></div>;
  if (!meeting && guest) {
    return (
      <div className="ivr-lobby">
        <div className="ivr-lobby-card">
          <h1>This link does not work any more</h1>
          <p>Ask the person who sent it to you for a new one.</p>
          {!signedIn && <Link to={`/login?next=${encodeURIComponent(`/meetings/${id}`)}`} className="ivr-text">I am a member: sign in</Link>}
        </div>
      </div>
    );
  }
  if (!meeting) return signedIn ? <NotForYou /> : toLogin(`/meetings/${id}`);
  if (waiting) {
    return (
      <div className="ivr-lobby">
        <div className="ivr-lobby-card" role="status">
          <h1>{meeting.title}</h1>
          <p>Keep this page open. You will go in by yourself as soon as a member has joined.</p>
          <p className="ivr-waiting"><Loader2 className="animate-spin" aria-hidden="true" /> Nobody has opened the meeting yet</p>
          <button type="button" className="ivr-text" onClick={() => setWaiting(false)}>Back to the camera check</button>
        </div>
      </div>
    );
  }

  const when = `${meetingDay(startOf(meeting))}, ${meetingHours(meeting)} (${lengthInWords(meeting.minutes)})`;
  const about = meeting.about && <p className="mtg-about">{meeting.about}</p>;
  if (canJoin(meeting, now)) {
    return (
      <Lobby
        title={meeting.title}
        text={when}
        joining={joining}
        problem={problem}
        onJoin={join}
        joinLabel="Join Meeting"
        backLabel="All meetings"
        onBack={member ? () => navigate('/meetings') : undefined}
      >
        {about}
        {page.guest && (
          <label className="ivr-comment">
            Your name
            <input
              value={name}
              maxLength={60}
              autoComplete="name"
              placeholder="So that the others know who you are"
              onChange={(e) => {
                setName(e.target.value);
                writeDraft(NAME, { name: e.target.value });
                setProblem('');
              }}
            />
          </label>
        )}
      </Lobby>
    );
  }
  const ahead = now < startOf(meeting);
  return (
    <div className="ivr-lobby">
      <div className="ivr-lobby-card">
        {member && <Link to="/meetings" className="ivr-back"><ArrowLeft aria-hidden="true" /> All meetings</Link>}
        <h1>{meeting.title}</h1>
        <p>{when}</p>
        <p><MeetingState meeting={meeting} now={now} /></p>
        {about}
        {meeting.status === 'cancelled' || !ahead ? (
          <p role="status">{meeting.status === 'cancelled' ? meetingNote(meeting, now) : 'This meeting is over.'}</p>
        ) : (
          <>
            <button type="button" className="ivr-btn is-wide" disabled><Video aria-hidden="true" /> Join Meeting</button>
            <p className="ivr-small" role="status">{meetingNote(meeting, now)}. If you keep this page open, the button starts to work by itself.</p>
          </>
        )}
      </div>
    </div>
  );
}

function AllMeetings() {
  const { home, problem, load } = useMeetings();
  const navigate = useNavigate();
  const now = useNow(10000);

  const signOut = async () => {
    await turnOffDevice().catch(() => {}); // chat messages must not pop up here any more
    await api('/api/interview?action=logout', { method: 'POST', body: {} }).catch(() => {});
    notifyStudentAuthChange();
    navigate('/login');
  };

  if (!home) return <div className="ivr-lobby"><p role="status">{problem || 'Loading...'}</p>{problem && <button type="button" className="ivr-btn" onClick={load}>Try again</button>}</div>;
  if (!home.signedIn) return toLogin('/meetings');
  if (!home.person) return <NotForYou />;

  const { person, groups, interviews, meetings } = home;
  const { open, later } = nowAndLater(meetings, now);
  return (
    <div className="ivr-page">
      <header className="ivr-page-head">
        <Link to="/" aria-label="Back to the website" title="Back to the website"><SiteLogo className="ivr-logo" /></Link>
        <div>
          <h1>{groups.join(' and ')} Dashboard</h1>
          <p>{[person.name, person.title].filter(Boolean).join(', ')}</p>
        </div>
        <div className="ivr-page-buttons">
          {interviews && <Link to={interviews.page} className="ivr-btn"><ClipboardList aria-hidden="true" /> {interviews.label}</Link>}
          <Link to="/my-details" className="ivr-btn"><UserRound aria-hidden="true" /> My details</Link>
          <button type="button" className="ivr-btn" onClick={load}><RefreshCw aria-hidden="true" /> Refresh</button>
          <button type="button" className="ivr-btn" onClick={signOut}><LogOut aria-hidden="true" /> Sign out</button>
        </div>
      </header>
      {problem && <p className="ivr-problem" role="alert">{problem}</p>}
      {open.length > 0 && (
        <section>
          <h2 className="ivr-stage is-ongoing">Join now</h2>
          <ul className="ivr-list">{open.map((m) => <MeetingRow key={m.id} meeting={m} now={now} />)}</ul>
        </section>
      )}
      {(later.length > 0 || !open.length) && (
        <section>
          <h2 className="ivr-stage is-scheduled">Upcoming meetings</h2>
          {later.length > 0
            ? <ul className="ivr-list">{later.map((m) => <MeetingRow key={m.id} meeting={m} now={now} />)}</ul>
            : <p className="ivr-none mtg-none">No meeting is planned right now. New ones appear here by themselves.</p>}
        </section>
      )}
    </div>
  );
}

export default function MeetingsPage() {
  const { id } = useParams();
  return id ? <OneMeeting key={id} id={id} /> : <AllMeetings />;
}
