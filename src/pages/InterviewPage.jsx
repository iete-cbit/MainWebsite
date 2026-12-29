import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import Dashboard from '../components/interview/Dashboard';
import CandidateRoom from '../components/interview/CandidateRoom';
import GuestRoom from '../components/interview/GuestRoom';
import PanelRoom from '../components/interview/PanelRoom';
import { post, useRoom } from '../components/interview/useRoom';
import { api } from '../utils/api';
import { turnOffDevice } from '../utils/chatAlerts';
import { notifyStudentAuthChange } from '../utils/useStudentProfile';

/**
 * /team-head       the Team Head Dashboard: every interview, and the way into the interview room
 * /interview       the same list for the other panel members
 * /interview/room  the interview room, for the panel: one link and one call for all interviews
 * /interview/<id>  a candidate's own interview: the waiting room, and the call once they are admitted
 * /interview/guest the interview room for alumni and others, with the link that the admin shares (#key=)
 * Everyone but a guest signs in on the website's usual login page (/login).
 */
const ROOM = 'room';

export default function InterviewPage() {
  const { id } = useParams();
  return id === 'guest' ? <GuestRoom /> : <SignedIn id={id} />;
}

function SignedIn({ id }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [home, setHome] = useState(null);
  const [problem, setProblem] = useState('');
  const [inside, setInside] = useState(false);
  const live = useRoom(Boolean(home?.person), id === ROOM && inside);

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

  // The list again after every interview
  const now = live.view?.active?.interviewId || '';
  useEffect(() => {
    if (!id && live.view) load();
  }, [id, now, load]); // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = async () => {
    await turnOffDevice().catch(() => {}); // chat messages must not pop up here any more
    await post('logout').catch(() => {});
    notifyStudentAuthChange();
    navigate('/login');
  };

  if (!home) return <div className="ivr-lobby"><p role="status">{problem || 'Loading...'}</p>{problem && <button type="button" className="ivr-btn" onClick={load}>Try again</button>}</div>;
  const place = home.person?.isHead ? '/team-head' : '/interview';
  if (!home.signedIn && !problem) return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />;
  if (!home.signedIn || (!home.person && (!id || id === ROOM))) {
    return (
      <div className="ivr-lobby">
        <div className="ivr-lobby-card">
          <h1>{home.signedIn ? 'This page is for the interview panel' : 'Please sign in'}</h1>
          <p>{problem || (id === ROOM ? 'Do you have an interview? Open your account and enter the waiting room there. If you are on the panel, ask the IETE team to add the email you are signed in with under People in the admin panel.' : 'The email you are signed in with is not on the interview panel. If you are on it, ask the IETE team to add this email under People in the admin panel.')}</p>
          <Link to={home.signedIn ? '/login' : `/login?next=${encodeURIComponent(pathname)}`} className="ivr-btn is-main is-wide">{home.signedIn ? 'Open my account' : 'Sign in'}</Link>
        </div>
      </div>
    );
  }
  if (id && !home.person) return <CandidateRoom key={id} id={id} />;
  // Also links to a single interview, from before there was one room for all
  if (id && id !== ROOM) return <Navigate to={`/interview/${ROOM}`} replace />;
  if (id) return <PanelRoom home={home} room={live.view} problem={live.problem} onEnter={() => setInside(true)} onLeave={() => { setInside(false); navigate(place); }} />;
  if (pathname !== place) return <Navigate to={place} replace />;
  return <Dashboard home={home} room={live.view} onReload={load} onSignOut={signOut} />;
}
