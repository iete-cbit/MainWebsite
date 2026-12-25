import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { useUnreadChats } from '../utils/chat';
import { isPageHidden, isPartOff } from '../utils/siteLayout';

/**
 * "Chat with a Student" tab that stays at the right edge of the screen. For someone who already
 * chats here it opens their chats, and shows how many have something new.
 */
export default function ChatTab() {
  const { siteData } = useSiteData();
  const t = useText();
  const { pathname } = useLocation();
  const { mine, unread } = useUnreadChats();
  const label = t(mine ? 'chat.tab.mine' : 'chat.tab.label');
  if (!label || pathname === '/chat-with-a-student') return null;
  if (isPartOff(siteData, 'chat', 'tab') || (!mine && isPageHidden(siteData, 'chat'))) return null;
  return (
    <Link to={mine ? '/chats' : '/chat-with-a-student'} className="chat-tab">
      <MessageCircle aria-hidden="true" />
      {label}
      {unread > 0 && <b aria-label={`${unread} with new messages`}>{unread}</b>}
    </Link>
  );
}
