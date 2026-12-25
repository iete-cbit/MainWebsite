import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Ban, EyeOff, Flag, MoreVertical } from 'lucide-react';
import { useSiteData, useText } from '../../context/SiteDataContext';
import { chatPost, clock, dayName } from '../../utils/chat';
import { clearPopUps } from '../../utils/chatAlerts';
import AlertsOffer from './AlertsOffer';
import Composer from './Composer';
import { Face, Popup, Problem } from './ChatParts';

/** Web addresses in a message can be opened; everything else is plain text. */
function Words({ text }) {
  return text.split(/(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g).map((part, i) =>
    i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a> : part
  );
}

function Menu({ items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => (e.key === 'Escape' || (e.type === 'pointerdown' && !ref.current.contains(e.target))) && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="cht-menu" ref={ref}>
      <button type="button" className="cht-icon" aria-label="More" aria-expanded={open} onClick={() => setOpen(!open)}><MoreVertical /></button>
      {open && (
        <div className="cht-menu-list">
          {items.map(({ label, icon: Icon, run }) => (
            <button key={label} type="button" onClick={() => { setOpen(false); run(); }}><Icon aria-hidden="true" /> {label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function ReportPopup({ chat, onDone, onClose }) {
  const { siteData } = useSiteData();
  const reasons = (siteData.chatSettings.reasons || []).filter(Boolean);
  const [reason, setReason] = useState(reasons[0] || 'Something else');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      onDone((await chatPost('report', { id: chat.id, reason, note })).chat);
    } catch (err) {
      setProblem(err.message);
      setBusy(false);
    }
  };
  return (
    <Popup title={`Report ${chat.name}`} onClose={onClose}>
      <form onSubmit={send}>
        <p>The IETE team will read this chat and decide what to do. {chat.name} cannot write to you any more, and is not told who reported it.</p>
        <fieldset className="cht-reasons">
          <legend>What is wrong?</legend>
          {reasons.map((r) => (
            <label key={r}><input type="radio" name="reason" checked={r === reason} onChange={() => setReason(r)} /> {r}</label>
          ))}
        </fieldset>
        <label className="cht-field">
          <span>Anything else? (optional)</span>
          <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <Problem>{problem}</Problem>
        <button type="submit" className="cht-btn is-danger is-wide" disabled={busy}>Send report</button>
      </form>
    </Popup>
  );
}

const LONG_WAIT = 2 * 24 * 60 * 60 * 1000;

export default function ChatThread({ chat, messages, on, me, alerts, offline, onChange, onReload, onLeave }) {
  const { siteData } = useSiteData();
  const t = useText();
  const [sending, setSending] = useState([]); // shown at once, until the server's copy arrives
  const [problem, setProblem] = useState('');
  const [reporting, setReporting] = useState(false);
  const end = useRef(null);
  const student = chat.role === 'student';
  const { name } = chat;

  // Opening the chat, or getting a message while it is open, marks it as read
  useEffect(() => {
    if (chat.unread && !document.hidden) chatPost('act', { id: chat.id, what: 'read' }).then((r) => onChange(r.chat), () => {});
  }, [chat.id, chat.unread, onChange]);
  useEffect(() => {
    if (!document.hidden) clearPopUps(chat.id).catch(() => {});
  }, [chat.id, chat.last.id]);

  const count = (messages?.length || 0) + sending.length;
  useLayoutEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count, chat.state, chat.canWrite]);

  const act = async (what) => {
    setProblem('');
    try {
      onChange((await chatPost('act', { id: chat.id, what })).chat);
      if (what === 'hide') onLeave();
    } catch (err) {
      setProblem(err.message);
    }
  };
  const send = async (text) => {
    const mark = `${Date.now()}`;
    setSending((list) => [...list, { id: mark, text }]);
    setProblem('');
    try {
      const res = await chatPost('send', { id: chat.id, text });
      onChange(res.chat);
      await onReload(true);
    } catch (err) {
      setProblem(err.message);
      throw err;
    } finally {
      setSending((list) => list.filter((x) => x.id !== mark));
    }
  };

  const menu = [
    chat.state === 'blocked'
      ? !chat.reported && { label: 'Unblock', icon: Ban, run: () => act('unblock') }
      : chat.state !== 'closed' && { label: 'Block', icon: Ban, run: () => window.confirm(`Block ${name}? They cannot write to you any more, and are not told.`) && act('block') },
    !chat.reported && { label: 'Report', icon: Flag, run: () => setReporting(true) },
    { label: 'Remove from my list', icon: EyeOff, run: () => act('hide') },
  ].filter(Boolean);

  const someoneElse = <Link to="/chat-with-a-student" className="cht-btn">Ask someone else</Link>;
  const note = (() => {
    if (!on) return 'Chat is switched off at the moment.';
    if (me.paused) return `Your chats are paused after a report. Write to ${siteData.aboutConfig.email} if this is a mistake.`;
    if (chat.reported) return 'You reported this chat. The IETE team will look at it.';
    if (chat.state === 'blocked') {
      return <>You blocked {name}. <button type="button" className="cht-link" onClick={() => act('unblock')}>Unblock</button></>;
    }
    if (chat.state === 'closed') return 'This chat is closed.';
    if (chat.state === 'gone') return <>{name} does not answer chats here any more. {someoneElse}</>;
    if (student) return chat.state === 'declined' ? `You chose "Not now". You can still reply if you change your mind.` : '';
    if (chat.state === 'declined') return <>{t('chat.window.declined', { name })} {someoneElse}</>;
    if (chat.state === 'waiting') {
      return <>{t('chat.window.waiting', { name })} {Date.now() - Date.parse(chat.last.at) > LONG_WAIT && someoneElse}</>;
    }
    return chat.tooMany ? `You can write again after ${name} replies.` : '';
  })();

  const shown = [...(messages || []), ...sending.map((x) => ({ ...x, mine: true, at: new Date().toISOString(), sending: true }))];
  return (
    <section className="cht-main" aria-label={`Chat with ${name}`}>
      <header className="cht-top">
        <button type="button" className="cht-icon cht-back" onClick={onLeave} aria-label="All chats"><ArrowLeft /></button>
        <Face small name={name} photo={student ? '' : siteData.directory.find((p) => p.id === chat.personId)?.photo} />
        <div className="cht-top-words">
          <h2>{name}</h2>
          {chat.about && <p>{chat.about}</p>}
        </div>
        <Menu items={menu} />
      </header>

      <div className="cht-messages" role="log" aria-label="Messages" tabIndex={0}>
        {!messages && <p className="cht-empty">Loading...</p>}
        {messages && chat.topic && <p className="cht-day">About {chat.topic}</p>}
        {shown.map((x, i) => (
          <React.Fragment key={x.id}>
            {(i === 0 || dayName(shown[i - 1].at) !== dayName(x.at)) && <p className="cht-day">{dayName(x.at)}</p>}
            <div className={`cht-bubble${x.mine ? ' is-mine' : ''}`}>
              <Words text={x.text} />
              <time>{x.sending ? 'Sending...' : clock(x.at)}</time>
            </div>
          </React.Fragment>
        ))}
        <div ref={end} />
      </div>

      <footer className="cht-foot">
        {student && chat.state === 'waiting' && chat.canWrite && (
          <div className="cht-request">
            <p><strong>New question.</strong> {name} cannot write again until you reply.</p>
            <button type="button" className="cht-btn" onClick={() => act('decline')}>Not now</button>
          </div>
        )}
        {note && <div className="cht-state">{note}</div>}
        {!student && chat.state === 'waiting' && <AlertsOffer alerts={alerts} inChat />}
        <Problem>{problem || offline}</Problem>
        {chat.canWrite && !me.paused && (
          <Composer
            key={chat.id}
            chatId={chat.id}
            label={`Message to ${name}`}
            ready={student && chat.state === 'waiting' ? (siteData.chatSettings.replies || []).filter(Boolean) : []}
            onSend={send}
          />
        )}
      </footer>
      {reporting && (
        <ReportPopup
          chat={chat}
          onClose={() => setReporting(false)}
          onDone={(next) => {
            onChange(next);
            setReporting(false);
          }}
        />
      )}
    </section>
  );
}
