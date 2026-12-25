import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { MessagesSquare } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { chatGet, chatPost, rememberChats, useChats } from '../utils/chat';
import { turnOffDevice, useDeviceAlerts, useInstallable } from '../utils/chatAlerts';
import { notifyStudentAuthChange } from '../utils/useStudentProfile';
import { AlertsStep } from '../components/chat/AlertsOffer';
import ChatList from '../components/chat/ChatList';
import ChatSettings from '../components/chat/ChatSettings';
import ChatSignIn from '../components/chat/ChatSignIn';
import ChatThread from '../components/chat/ChatThread';
import { keepDraft } from '../components/chat/Composer';
import NewChat from '../components/chat/NewChat';
import StudentWelcome from '../components/chat/StudentWelcome';

const linkToken = (hash) => /[#&]in=([\w.-]+)/.exec(hash)?.[1] || '';

/** Keeps the message box above the keyboard on phones. */
function useVisibleHeight() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return undefined;
    const update = () => {
      document.documentElement.style.setProperty('--cht-height', `${Math.round(view.height)}px`);
      window.scrollTo(0, 0);
    };
    update();
    view.addEventListener('resize', update);
    return () => {
      view.removeEventListener('resize', update);
      document.documentElement.style.removeProperty('--cht-height');
    };
  }, []);
}

/** /chats, /chats/<id> and /chats?to=<person>: all private chats of one person. */
export default function ChatsPage() {
  const { siteData, contentLoaded } = useSiteData();
  const { chatId = '' } = useParams();
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const to = chatId ? '' : params.get('to') || '';
  const person = siteData.directory.find((p) => p.id === to);

  const [me, setMe] = useState(null);
  const [notice, setNotice] = useState('');
  const [skipWelcome, setSkipWelcome] = useState(false);
  const [askAlerts, setAskAlerts] = useState(false);
  const [settings, setSettings] = useState(false);
  const [states, setStates] = useState(null);
  useVisibleHeight();
  useInstallable();

  const showMe = useCallback((next) => {
    setMe(next);
    rememberChats(next.signedIn);
  }, []);

  // The button in an email signs the reader in. Its token is taken out of the address at once.
  const handled = useRef(null);
  useEffect(() => {
    const token = linkToken(hash);
    if (handled.current !== null && (!token || token === handled.current)) return;
    handled.current = token;
    (async () => {
      if (token) {
        navigate({ pathname: window.location.pathname, search: window.location.search }, { replace: true });
        try {
          return showMe(await chatPost('link', { token }));
        } catch (err) {
          setNotice(err.message);
        }
      }
      try {
        showMe(await chatGet('me'));
      } catch (err) {
        setNotice(err.message);
        setMe({ signedIn: false });
      }
      return undefined;
    })();
  }, [hash, navigate, showMe]);

  const signedIn = Boolean(me?.signedIn);
  const signedOut = useCallback(() => showMe({ signedIn: false }), [showMe]);
  const { chats, listOf, messages, on, problem, reload, put } = useChats(chatId, signedIn ? me.email : '', signedOut);
  const alerts = useDeviceAlerts(signedIn);

  useEffect(() => {
    if (to) chatGet('people').then((r) => setStates(r.people), () => setStates({}));
  }, [to]);

  // A notification was pressed while this page is open
  useEffect(() => {
    const open = (e) => e.data?.openChat && navigate(e.data.openChat);
    navigator.serviceWorker?.addEventListener('message', open);
    return () => navigator.serviceWorker?.removeEventListener('message', open);
  }, [navigate]);

  // Asking the same student again continues the chat they already have
  const earlier = to && chats?.find((c) => c.role === 'asker' && c.personId === to && c.state !== 'gone');
  useEffect(() => {
    if (earlier) navigate(`/chats/${earlier.id}`, { replace: true });
  }, [earlier, navigate]);

  const closeAsk = useCallback(() => setAskAlerts(false), []);
  const signOut = async (everywhere) => {
    setSettings(false);
    await turnOffDevice().catch(() => {});
    await chatPost(everywhere ? 'logout-all' : 'logout').catch(() => {});
    notifyStudentAuthChange();
    signedOut();
    navigate('/chats');
  };

  if (!me) return <div className="cht"><p className="cht-empty">Loading your chats...</p></div>;
  if (!signedIn) return <div className="cht is-card"><ChatSignIn personName={person?.name} notice={notice} onDone={showMe} /></div>;
  if (me.person && !me.answers && !to && !chatId && !skipWelcome) {
    const start = (next) => {
      showMe(next);
      setAskAlerts(true);
    };
    return <div className="cht is-card"><StudentWelcome me={me} onDone={start} onSkip={() => setSkipWelcome(true)} /></div>;
  }
  if (askAlerts && !chatId && !to) return <div className="cht is-card"><AlertsStep alerts={alerts} onDone={closeAsk} /></div>;

  const chat = chats?.find((c) => c.id === chatId);
  const empty = (words) => (
    <section className="cht-main is-empty">
      <MessagesSquare aria-hidden="true" />
      <p>{words}</p>
      {(chatId || to) && <Link to="/chats" className="cht-btn">All chats</Link>}
    </section>
  );
  return (
    <div className={`cht${chatId || to ? ' is-open' : ''}`}>
      <ChatList
        me={me}
        chats={chats}
        chatId={chatId}
        alerts={alerts}
        problem={problem}
        onSettings={() => setSettings(true)}
        onAway={(away) => {
          setMe({ ...me, away });
          chatPost('settings', { away }).then(showMe, () => setMe(me));
        }}
      />
      {chat ? (
        <ChatThread
          key={chat.id}
          chat={chat}
          messages={messages}
          on={on}
          me={me}
          alerts={alerts}
          onChange={put}
          onReload={reload}
          offline={problem}
          onLeave={() => navigate('/chats')}
        />
      ) : person && chats && states && !earlier ? (
        <NewChat
          key={person.id}
          person={person}
          status={states[person.id] || 'none'}
          me={me}
          onSent={async ({ id, existed }, text) => {
            if (existed) keepDraft(id, text); // an earlier chat that was removed from the list
            showMe(await chatGet('me').catch(() => me));
            navigate(`/chats/${id}`, { replace: true });
          }}
        />
      ) : (
        empty(chatId ? (listOf === chatId ? 'This chat was not found.' : problem || 'Loading...') : to ? (contentLoaded && !person ? 'This student is not listed any more.' : problem || 'Loading...') : 'Choose a chat to read it.')
      )}
      {settings && (
        <ChatSettings
          me={me}
          alerts={alerts}
          onSaved={(next) => {
            showMe(next);
            setSettings(false);
          }}
          onSignOut={signOut}
          onClose={() => setSettings(false)}
        />
      )}
    </div>
  );
}
