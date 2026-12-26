import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ExternalLink, Loader2 } from 'lucide-react';
import Dashboard from '../components/interview/Dashboard';
import Evaluation from '../components/interview/Evaluation';
import InterviewRoom from '../components/interview/InterviewRoom';
import Lobby, { savedChoice } from '../components/interview/Lobby';
import { api } from '../utils/api';
import { turnOffDevice } from '../utils/chatAlerts';
import { notifyStudentAuthChange } from '../utils/useStudentProfile';

/**
 * /team-head       the Team Head Dashboard: every interview, and the form of the head's own team
 * /interview       the same list for the other panel members
 * /interview/<id>  the live interview, for the panel and the candidate
 * Everyone signs in on the website's usual login page (/login).
 */

const post = (action, body = {}) => api(`/api/interview?action=${action}`, { method: 'POST', body });

const when = (iso, options) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options });
const timeOf = (iso) => when(iso, { hour: '2-digit', minute: '2-digit' });
const dayOf = (iso) => when(iso, { weekday: 'long', day: 'numeric', month: 'long' });

/** One interview: check the devices, then go in. "Join Interview" on the dashboard goes straight in. */
function Live({ id, home, onSaved, onLeave }) {
  // After a refresh the browser may block the sound until something is pressed, so not then
  const [straightIn] = useState(useLocation().state?.join === true && navigator.userActivation?.hasBeenActive !== false);
  const [joined, setJoined] = useState(null);
  const [choice, setChoice] = useState(null);
  const [joining, setJoining] = useState(straightIn);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState('');
  const { person } = home;
  const interview = home.interviews?.find((i) => i.id === id);
  const side = person?.isHead && interview && (
    <Evaluation interview={interview} person={person} questions={home.form} teams={home.teams} positions={home.positions} onSaved={onSaved} />
  );

  const join = async (picked) => {
    setJoining(true);
    setProblem('');
    try {
      const out = await post('join', { id });
      setChoice(picked);
      setWaiting(Boolean(out.waiting));
      if (!out.waiting) setJoined(out);
    } catch (err) {
      setWaiting(false);
      setProblem(err.message);
    } finally {
      setJoining(false);
    }
  };

  useEffect(() => {
    if (straightIn) join(savedChoice());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The candidate goes in by themself once the panel is there
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => join(choice), 4000);
    return () => clearInterval(timer);
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  if (waiting) {
    return (
      <div className="ivr-lobby">
        <div className="ivr-lobby-card" role="status">
          <h1>Waiting for the panel</h1>
          <p>Keep this page open. You will go in by yourself as soon as the panel is ready.</p>
          <p className="ivr-waiting"><Loader2 className="animate-spin" aria-hidden="true" /> The panel has not opened the interview yet</p>
          <button type="button" className="ivr-text" onClick={() => setWaiting(false)}>Back to the camera check</button>
        </div>
      </div>
    );
  }
  if (joined?.call) return <InterviewRoom joined={joined} choice={choice} side={side || null} onLeave={onLeave} />;
  if (joined) {
    return (
      <div className="ivr-page is-narrow">
        <h1>Interview: {joined.candidate.name}</h1>
        <p>The call opens in a new tab.{side ? ' Keep this page open to fill in your evaluation while you talk.' : ''}</p>
        <a href={joined.backup} target="_blank" rel="noreferrer" className="ivr-btn is-main"><ExternalLink aria-hidden="true" /> Open the call</a>
        {side}
        <button type="button" className="ivr-text" onClick={onLeave}>Back</button>
      </div>
    );
  }
  if (straightIn && joining) return <div className="ivr-lobby"><p className="ivr-waiting" role="status"><Loader2 className="animate-spin" aria-hidden="true" /> Joining the interview...</p></div>;
  return (
    <Lobby
      title={interview ? `Interview: ${interview.name}` : 'Your Executive Board interview'}
      text={interview ? `${dayOf(interview.slotAt)}, ${timeOf(interview.slotAt)}` : 'Check your camera and microphone, then join. The panel will ask you questions one by one.'}
      joining={joining}
      problem={problem}
      onJoin={join}
      onBack={person ? onLeave : undefined}
    />
  );
}

export default function InterviewPage() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [home, setHome] = useState(null);
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    try {
      setHome(await api('/api/interview?action=home'));
      setProblem('');
    } catch (err) {
      setProblem(err.message);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const token = /^#in=(.+)$/.exec(window.location.hash)?.[1];
      let refused = '';
      if (token) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
        await post('link', { token }).catch((err) => {
          refused = err.message;
        });
      }
      await load();
      if (refused) setProblem(refused);
    })();
  }, [load]);

  // New interviews and changed times appear by themselves
  useEffect(() => {
    if (id) return undefined;
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 60000);
    return () => clearInterval(timer);
  }, [id, load]);

  const saved = (interviewId, mine) =>
    setHome((h) => ({ ...h, interviews: h.interviews.map((i) => (i.id === interviewId ? { ...i, mine } : i)) }));
  const signOut = async () => {
    await turnOffDevice().catch(() => {}); // chat messages must not pop up here any more
    await post('logout').catch(() => {});
    notifyStudentAuthChange();
    navigate('/login');
  };

  if (!home) return <div className="ivr-lobby"><p role="status">{problem || 'Loading...'}</p>{problem && <button type="button" className="ivr-btn" onClick={load}>Try again</button>}</div>;
  const place = home.person?.isHead ? '/team-head' : '/interview';
  if (!home.signedIn && !problem) return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />;
  if (!home.signedIn || (!home.person && !id)) {
    return (
      <div className="ivr-lobby">
        <div className="ivr-lobby-card">
          <h1>{home.signedIn ? 'This page is for the interview panel' : 'Please sign in'}</h1>
          <p>{problem || 'The email you are signed in with is not on the interview panel. If you are on it, ask the IETE team to add this email under People in the admin panel.'}</p>
          <Link to={home.signedIn ? '/login' : `/login?next=${encodeURIComponent(pathname)}`} className="ivr-btn is-main is-wide">{home.signedIn ? 'Open my account' : 'Sign in'}</Link>
        </div>
      </div>
    );
  }
  if (id) {
    return (
      <Live
        key={id}
        id={id}
        home={home}
        onSaved={saved}
        onLeave={() => {
          navigate(home.person ? place : '/login');
          if (home.person) load();
        }}
      />
    );
  }
  if (pathname !== place) return <Navigate to={place} replace />;
  return <Dashboard home={home} onSaved={saved} onReload={load} onSignOut={signOut} />;
}
