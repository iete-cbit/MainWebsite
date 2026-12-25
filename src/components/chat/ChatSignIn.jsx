import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useText } from '../../context/SiteDataContext';
import { chatPost } from '../../utils/chat';
import { Problem } from './ChatParts';

/** Email first, then the 6-digit code. The name is asked together with the first message. */
export default function ChatSignIn({ personName, notice, onDone }) {
  const t = useText();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const run = async (job) => {
    setBusy(true);
    setProblem('');
    try {
      await job();
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };
  const askCode = (e) => {
    e?.preventDefault();
    run(async () => {
      setSent(await chatPost('code', { email }));
      setCode('');
    });
  };
  const check = (value) => run(async () => onDone(await chatPost('verify', { email, code: value })));

  return (
    <div className="cht-card">
      <h1>{personName ? t('chat.window.firstTitle', { name: personName }) : t('chat.window.signInTitle')}</h1>
      <p>{t('chat.window.signInText')}</p>
      {notice && !sent && <p className="cht-note">{notice}</p>}
      {!sent ? (
        <form onSubmit={askCode}>
          <label className="cht-field">
            <span>Your email</span>
            <input type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
          </label>
          <Problem>{problem}</Problem>
          <button type="submit" className="cht-btn is-main is-wide" disabled={busy}>{busy ? 'Sending...' : 'Send me a code'}</button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            check(code);
          }}
        >
          <p className="cht-note">
            {sent.devMode
              ? 'Emails are not set up on this server yet. The code is printed in the server log.'
              : `We sent a code to ${sent.sentTo}. If you cannot see it, check the spam folder.`}
          </p>
          <label className="cht-field">
            <span>6-digit code</span>
            <input
              className="cht-code"
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCode(digits);
                if (digits.length === 6 && !busy) check(digits);
              }}
            />
          </label>
          <Problem>{problem}</Problem>
          <button type="submit" className="cht-btn is-main is-wide" disabled={busy || code.length < 6}>{busy ? 'Please wait...' : 'Continue'}</button>
          <div className="cht-row">
            <button type="button" className="cht-link" disabled={busy} onClick={() => { setSent(null); setProblem(''); }}>Change email</button>
            <button type="button" className="cht-link" disabled={busy} onClick={askCode}>Send a new code</button>
          </div>
        </form>
      )}
      <p className="cht-safe"><ShieldCheck aria-hidden="true" /> Your email is never shown to the other person.</p>
    </div>
  );
}
