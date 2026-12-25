import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useSiteData, useText } from '../../context/SiteDataContext';
import { chatPost } from '../../utils/chat';
import { Face, Problem } from './ChatParts';

/** The first message to a student. */
export default function NewChat({ person, status, me, onSent }) {
  const { siteData } = useSiteData();
  const t = useText();
  const [name, setName] = useState(me.name);
  const [who, setWho] = useState(me.who);
  const [askWho] = useState(!me.name || !me.who);
  const [topic, setTopic] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const topics = (person.topics || []).map((x) => String(x ?? '').trim()).filter(Boolean);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      await onSent(await chatPost('start', { personId: person.id, text, topic, ...(askWho ? { name, who } : {}) }), text);
    } catch (err) {
      setProblem(err.message);
      setBusy(false);
    }
  };

  const closed = me.paused
    ? `Your chats are paused after a report. Write to ${siteData.aboutConfig.email} if this is a mistake.`
    : { away: `${person.name} is taking a break right now.`, full: `${person.name} has enough new questions for today. Please try tomorrow.`, none: `${person.name} does not answer chats yet.` }[status];

  return (
    <section className="cht-main" aria-label={`New chat with ${person.name}`}>
      <header className="cht-top">
        <Link to="/chat-with-a-student" className="cht-icon cht-back" aria-label="Back to all students"><ArrowLeft /></Link>
        <Face small name={person.name} photo={person.photo} />
        <div className="cht-top-words">
          <h2>{person.name}</h2>
          {person.title && <p>{person.title}</p>}
        </div>
      </header>
      <div className="cht-messages">
        {closed ? (
          <div className="cht-card is-flat">
            <p>{closed}</p>
            <Link to="/chat-with-a-student" className="cht-btn is-main">Ask someone else</Link>
          </div>
        ) : (
          <form className="cht-card is-flat" onSubmit={send}>
            <h1>{t('chat.window.firstTitle', { name: person.name })}</h1>
            <p>{t('chat.window.firstText', { name: person.name })}</p>
            {askWho && (
              <div className="cht-two">
                <label className="cht-field">
                  <span>Your name</span>
                  <input required minLength={2} maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="cht-field">
                  <span>I am a</span>
                  <select required value={who} onChange={(e) => setWho(e.target.value)}>
                    <option value="">Choose</option>
                    {[...new Set([...(siteData.chatSettings.who || []), who])].filter(Boolean).map((x) => <option key={x}>{x}</option>)}
                  </select>
                </label>
              </div>
            )}
            {topics.length > 0 && (
              <div className="cht-topics" role="group" aria-label="What is it about?">
                {topics.map((x) => (
                  <button key={x} type="button" aria-pressed={x === topic} onClick={() => setTopic(x === topic ? '' : x)}>{x}</button>
                ))}
              </div>
            )}
            <label className="cht-field">
              <span>Your question</span>
              <textarea required minLength={10} maxLength={1500} rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Say in a few words what you would like to know." />
            </label>
            <Problem>{problem}</Problem>
            <button type="submit" className="cht-btn is-main is-wide" disabled={busy}>{busy ? 'Sending...' : 'Send'}</button>
            <p className="cht-small">{t('chat.window.safety')}</p>
          </form>
        )}
      </div>
    </section>
  );
}
