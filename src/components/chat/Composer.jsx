import React, { useLayoutEffect, useRef, useState } from 'react';
import { SendHorizontal } from 'lucide-react';

const drafts = new Map(); // kept while moving between chats
export const keepDraft = (chatId, text) => drafts.set(chatId, text);
const MAX = 1500;

/** Text box with the send button. On a keyboard Enter sends and Shift+Enter starts a new line. */
export default function Composer({ chatId, label, ready = [], onSend }) {
  const [text, setText] = useState(() => drafts.get(chatId) || '');
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 150)}px`;
  }, [text]);

  const change = (value) => {
    setText(value);
    drafts.set(chatId, value);
  };
  const send = (e) => {
    e?.preventDefault();
    const words = text.trim();
    if (!words) return;
    change('');
    ref.current.focus();
    // Put the words back if they could not be sent
    onSend(words).catch(() => !drafts.get(chatId) && change(words));
  };

  return (
    <>
      {ready.length > 0 && !text && (
        <div className="cht-ready" aria-label="Ready replies">
          {ready.map((line) => (
            <button key={line} type="button" onClick={() => { change(line); ref.current.focus(); }}>{line}</button>
          ))}
        </div>
      )}
      <form className="cht-composer" onSubmit={send}>
        <textarea
          ref={ref}
          rows={1}
          value={text}
          maxLength={MAX}
          placeholder="Write a message"
          aria-label={label}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) send(e);
          }}
        />
        <button type="submit" className="cht-send" disabled={!text.trim()} aria-label="Send"><SendHorizontal /></button>
      </form>
    </>
  );
}
