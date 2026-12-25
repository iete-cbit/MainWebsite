import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageCircle, X } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { useUnreadChats } from '../utils/chat';
import { isPageHidden, isPartOff } from '../utils/siteLayout';
import { Face } from './chat/ChatParts';

/** A message that comes in while someone reads another page. Goes away by itself. */
function NewMessage({ chat, photo, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 9000);
    return () => clearTimeout(timer);
  }, [chat.last.id, onClose]);
  return (
    <div className="chat-news">
      <Link to={`/chats/${chat.id}`} onClick={onClose}>
        <Face small name={chat.name} photo={photo} />
        <span>
          <strong>{chat.name}</strong>
          <span>{chat.last.text}</span>
        </span>
      </Link>
      <button type="button" onClick={onClose} aria-label="Close"><X /></button>
    </div>
  );
}

/**
 * "Chat with a Student" tab that stays at the right edge of the screen. For someone who already
 * chats here it opens their chats, and shows how many have something new.
 */
export default function ChatTab() {
  const { siteData } = useSiteData();
  const t = useText();
  const { pathname } = useLocation();
  const { mine, unread, news, closeNews } = useUnreadChats();
  const label = t(mine ? 'chat.tab.mine' : 'chat.tab.label');
  const hidden =
    !label || pathname === '/chat-with-a-student' || isPartOff(siteData, 'chat', 'tab') || (!mine && isPageHidden(siteData, 'chat'));
  const photo = news?.role === 'asker' ? siteData.directory.find((p) => p.id === news.personId)?.photo : '';
  return (
    <>
      {mine && <div role="status">{news && <NewMessage chat={news} photo={photo} onClose={closeNews} />}</div>}
      {!hidden && (
        <Link to={mine ? '/chats' : '/chat-with-a-student'} className="chat-tab">
          <MessageCircle aria-hidden="true" />
          {label}
          {unread > 0 && <b aria-label={`${unread} with new messages`}>{unread}</b>}
        </Link>
      )}
    </>
  );
}
