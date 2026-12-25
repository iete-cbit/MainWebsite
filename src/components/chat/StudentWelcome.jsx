import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useText } from '../../context/SiteDataContext';
import { chatPost } from '../../utils/chat';
import { Problem } from './ChatParts';

/** First visit of a listed student. Nobody can write to them before they press Start. */
export default function StudentWelcome({ me, onDone, onSkip }) {
  const t = useText();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const start = async () => {
    setBusy(true);
    try {
      onDone(await chatPost('settings', { answers: true }));
    } catch (err) {
      setProblem(err.message);
      setBusy(false);
    }
  };
  return (
    <div className="cht-card">
      <h1>{t('chat.window.welcomeTitle', { name: me.person.name })}</h1>
      <ul className="cht-promises">
        {t.list('chat.window.welcomeList').map((line, i) => (
          <li key={line.id || i}><CheckCircle2 aria-hidden="true" /> {line.text}</li>
        ))}
      </ul>
      <Problem>{problem}</Problem>
      <button type="button" className="cht-btn is-main is-wide" disabled={busy} onClick={start}>Start receiving questions</button>
      <button type="button" className="cht-link" onClick={onSkip}>Not now</button>
    </div>
  );
}
