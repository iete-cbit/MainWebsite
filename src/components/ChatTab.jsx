import React from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';

/** "Chat with a Student" tab that stays at the right edge of the screen. */
export default function ChatTab() {
  return (
    <Link to="/chat-with-a-student" className="chat-tab">
      <MessageCircle aria-hidden="true" />
      Chat with a Student
    </Link>
  );
}
