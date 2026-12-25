import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, MessageCirclePlus, Settings, X } from 'lucide-react';
import { useSiteData, useText } from '../../context/SiteDataContext';
import { shortTime } from '../../utils/chat';
import { Face, Problem, Switch } from './ChatParts';

const LATER = 'cbit_iete_chat_alerts_later';

function AlertsOffer({ alerts }) {
  const [later, setLater] = useState(() => Boolean(sessionStorage.getItem(LATER)));
  if (alerts.state !== 'off' || later) return alerts.error ? <Problem>{alerts.error}</Problem> : null;
  return (
    <div className="cht-offer">
      <Bell aria-hidden="true" />
      <p>Get a notification here when someone writes to you.</p>
      <button type="button" className="cht-btn is-main" disabled={alerts.busy} onClick={() => alerts.change(true)}>Turn on</button>
      <button
        type="button"
        className="cht-icon"
        aria-label="Hide this offer"
        onClick={() => {
          sessionStorage.setItem(LATER, '1');
          setLater(true);
        }}
      >
        <X />
      </button>
    </div>
  );
}

function Row({ chat, active, photo }) {
  const preview = chat.role === 'asker' && chat.state === 'declined' ? 'Cannot answer right now' : `${chat.last.mine ? 'You: ' : ''}${chat.last.text}`;
  return (
    <Link to={`/chats/${chat.id}`} className={`cht-item${active ? ' is-active' : ''}${chat.unread ? ' is-new' : ''}`} aria-current={active ? 'page' : undefined}>
      <Face name={chat.name} photo={photo} />
      <span className="cht-item-words">
        <strong>{chat.name}</strong>
        <time>{shortTime(chat.last.at)}</time>
        <span>{preview}</span>
        {chat.unread > 0 && <b aria-label={`${chat.unread} new`}>{chat.unread}</b>}
      </span>
    </Link>
  );
}

export default function ChatList({ me, chats, chatId, alerts, problem, onAway, onSettings }) {
  const { siteData } = useSiteData();
  const t = useText();
  const photoOf = (chat) => (chat.role === 'asker' ? siteData.directory.find((p) => p.id === chat.personId)?.photo : '');
  const fresh = (chats || []).filter((c) => c.role === 'student' && c.state === 'waiting');
  const rest = (chats || []).filter((c) => !fresh.includes(c));
  const rows = (list) => list.map((c) => <Row key={c.id} chat={c} active={c.id === chatId} photo={photoOf(c)} />);

  return (
    <aside className="cht-side" aria-label="Your chats">
      <header className="cht-side-top">
        <h1>{t('chat.tab.mine') || 'My Chats'}</h1>
        <button type="button" className="cht-icon" onClick={onSettings} aria-label="Chat settings" title="Chat settings"><Settings /></button>
      </header>
      {me.answers && (
        <div className="cht-side-switch">
          <Switch label={me.away ? 'Taking a break' : 'Taking new questions'} checked={!me.away} onChange={(on) => onAway(!on)} />
        </div>
      )}
      <AlertsOffer alerts={alerts} />
      <Problem>{problem}</Problem>
      <nav className="cht-items" aria-label="Chats">
        {!chats && !problem && <p className="cht-empty">Loading your chats...</p>}
        {fresh.length > 0 && <h2>New questions</h2>}
        {rows(fresh)}
        {fresh.length > 0 && rest.length > 0 && <h2>Chats</h2>}
        {rows(rest)}
        {chats?.length === 0 && (
          <p className="cht-empty">
            {me.answers ? 'No questions yet. We will tell you when someone writes to you.' : 'No chats yet. Pick a student and ask your first question.'}
          </p>
        )}
      </nav>
      <Link to="/chat-with-a-student" className="cht-btn cht-side-ask">
        <MessageCirclePlus aria-hidden="true" /> Ask someone a question
      </Link>
    </aside>
  );
}
