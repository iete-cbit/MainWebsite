import React from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import { isPageHidden, isPartOff } from '../utils/siteLayout';

/** "Chat with a Student" tab that stays at the right edge of the screen. */
export default function ChatTab() {
  const { siteData } = useSiteData();
  const t = useText();
  if (!t('chat.tab.label') || isPartOff(siteData, 'chat', 'tab') || isPageHidden(siteData, 'chat')) return null;
  return (
    <Link to="/chat-with-a-student" className="chat-tab">
      <MessageCircle aria-hidden="true" />
      {t('chat.tab.label')}
    </Link>
  );
}
