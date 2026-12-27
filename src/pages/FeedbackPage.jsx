import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Award, CheckCircle2, Copy, Loader2, MessageCircle, Pencil, Send, Star, Users } from 'lucide-react';
import { api } from '../utils/api';
import { readDraft, writeDraft } from '../utils/draft';
import { RATING_WORDS, feedbackAddress } from '../utils/feedback';
import { notifyStudentAuthChange } from '../utils/useStudentProfile';
import FormQuestion, { Choices, StarRating } from '../components/FormQuestion';
import SiteLogo from '../components/SiteLogo';

const linkKey = (eventId) => `feedback-link-${eventId}`;

/**
 * What opened this page: #in=... from our email (it answers for one person, so it is taken out of the
 * address before it can be copied), or #team=... from the person who registered the team.
 */
function readLink(eventId, hash) {
  const token = /^#in=([\w.-]+)$/.exec(hash)?.[1];
  if (token) {
    writeDraft(linkKey(eventId), { token });
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }
  let team = '';
  try {
    team = decodeURIComponent(/^#team=([^&]+)$/.exec(hash)?.[1] || '');
  } catch {
    // a broken link: they can still type the pass ID
  }
  return { token: token || (team ? '' : readDraft(linkKey(eventId)).token || ''), team };
}

const fullDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' });

/** Teammates have no account here, so the team's pass ID opens the form for them. */
function TeamPass({ onOpen, busy }) {
  const [pass, setPass] = useState('');
  return (
    <form className="mp-fb-way" onSubmit={(e) => { e.preventDefault(); onOpen(pass.trim()); }}>
      <h2><Users size={16} aria-hidden="true" /> I was in someone&apos;s team</h2>
      <p className="mp-auth-desc">Type the pass ID of your team. It is on the entry pass of the person who registered. You do not need an account.</p>
      <label className="mp-label" htmlFor="fb-pass">Pass ID of the team</label>
      <div className="mp-fb-pass">
        <input id="fb-pass" className="mp-input" required maxLength={40} autoCapitalize="characters" autoComplete="off" placeholder="FEST-AB12CD" value={pass} onChange={(e) => setPass(e.target.value)} />
        <button type="submit" className="mp-btn mp-btn-outline" disabled={busy}>Continue</button>
      </div>
    </form>
  );
}

function AnswerForm({ data, link, onSent, onRefused }) {
  const { event, questions, names, mine } = data;
  const key = `feedback-${event.id}`;
  const [draft, setDraft] = useState(() => ({
    ...(mine && { rating: String(mine.rating), hidden: mine.hidden, ...Object.fromEntries(mine.answers.map((a) => [`q-${a.id}`, a.type === 'checkbox' ? a.value === 'Yes' : a.value])) }),
    ...readDraft(key),
  }));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const answer = Object.fromEntries(questions.map((q) => [q.id, draft[`q-${q.id}`]]));
  // The name chosen before may have been used since
  const member = names?.[draft.member] && !names[draft.member].sent ? draft.member : '';

  const set = (field, value) => {
    const next = { ...draft, [field]: value };
    setDraft(next);
    writeDraft(key, next);
    setProblem('');
  };

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const out = await api('/api/feedback?action=send', {
        method: 'POST',
        body: { eventId: event.id, ...link, rating: Number(draft.rating), answers: answer, hidden: Boolean(draft.hidden), ...(names && { member: Number(member) }) },
      });
      writeDraft(key, null);
      notifyStudentAuthChange();
      onSent(out);
    } catch (err) {
      setProblem(err.message);
      setBusy(false);
      if (err.status === 409 || err.status === 403) onRefused();
    }
  };

  return (
    <form className="mp-auth-body mp-fb-form" onSubmit={send}>
      {data.certificate && (
        <div className="mp-alert mp-alert-ok"><Award size={16} className="mp-eb-tick" aria-hidden="true" /> Your certificate opens as soon as you send this.</div>
      )}
      {names ? (
        <Choices
          name="fb-member"
          label="Who are you?"
          required
          options={names.map((n, i) => ({ value: String(i), label: n.sent ? `${n.name} (sent)` : n.name, disabled: n.sent }))}
          value={member}
          onChange={(v) => set('member', v)}
        />
      ) : (
        <p className="mp-auth-desc">You are answering as <strong>{data.name}</strong>.</p>
      )}
      <StarRating big name="fb-rating" label="How was the event overall?" required value={draft.rating} onChange={(v) => set('rating', v)} />
      {questions.map((q) => (
        <FormQuestion key={q.id} quick q={q} prefix="fb" value={draft[`q-${q.id}`]} onChange={(v) => set(`q-${q.id}`, v)} />
      ))}
      <label className="mp-eb-check mp-fb-hide">
        <input type="checkbox" checked={Boolean(draft.hidden)} onChange={(e) => set('hidden', e.target.checked)} />
        <span><strong>Hide my name.</strong> The IETE team then sees your answers, but not who wrote them.</span>
      </label>
      {problem && <div className="mp-alert mp-alert-error" role="alert">{problem}</div>}
      <button type="submit" className="mp-btn mp-btn-primary" disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} {busy ? 'Sending...' : mine ? 'Send my new answers' : 'Send feedback'}
      </button>
    </form>
  );
}

/** For the person who registered a team: the link that lets the others answer. */
function ShareWithTeam({ event, pass }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}${feedbackAddress(event.id)}#team=${encodeURIComponent(pass)}`;
  const words = `How was ${event.name}? Please give your feedback, it takes a minute: ${link}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      window.prompt('Copy this link for your team:', link);
    }
  };
  return (
    <div className="mp-fb-way">
      <h2><Users size={16} aria-hidden="true" /> Ask your team too</h2>
      <p className="mp-auth-desc">With this link your teammates can give feedback without an account.</p>
      <div className="mp-fb-share">
        <a className="mp-btn mp-btn-whatsapp" href={`https://wa.me/?text=${encodeURIComponent(words)}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={16} aria-hidden="true" /> WhatsApp
        </a>
        <button type="button" className="mp-btn mp-btn-outline" onClick={copy}>
          <Copy size={16} aria-hidden="true" /> {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    </div>
  );
}

function MyAnswers({ mine }) {
  return (
    <dl className="mp-eb-answers">
      <div><dt>The event overall</dt><dd>{mine.rating} of 5 stars, {RATING_WORDS[mine.rating].toLowerCase()}</dd></div>
      {mine.answers.map((a) => (
        <div key={a.id}><dt>{a.label}</dt><dd>{a.type === 'rating' ? `${a.value} of 5 stars` : a.value}</dd></div>
      ))}
      <div><dt>Your name</dt><dd>{mine.hidden ? 'Hidden from the IETE team' : 'Shown to the IETE team'}</dd></div>
    </dl>
  );
}

const dashboard = <Link to="/login" className="mp-btn mp-btn-outline">Go to my dashboard</Link>;

function Feedback({ eventId, hash }) {
  const [link, setLink] = useState(() => readLink(eventId, hash));
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null); // what the server said right after sending
  const [changing, setChanging] = useState(false);

  const load = useCallback(async (next) => {
    setBusy(true);
    try {
      setData(await api('/api/feedback?action=open', { method: 'POST', body: { eventId, ...next } }));
      setProblem('');
      return true;
    } catch (err) {
      setProblem(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }, [eventId]);
  useEffect(() => {
    load(link);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openTeam = async (team) => {
    const next = { token: '', team };
    if (await load(next)) setLink(next);
  };
  const onSent = async (out) => {
    // First who has sent now, so that a teammate on the same phone cannot be chosen twice
    await load(link);
    setSent(out);
    setChanging(false);
    window.scrollTo({ top: 0 });
  };

  const { state, event } = data || {};
  const left = data?.names?.filter((n) => !n.sent).length;
  const teamPass = <TeamPass onOpen={openTeam} busy={busy} />;
  const problemBox = problem && <div className="mp-alert mp-alert-error" role="alert">{problem}</div>;
  let body;
  if (!data) {
    body = problem ? (
      <div className="mp-auth-body">
        {problemBox}
        {/* A pass ID that is wrong, or the event is not here: the other ways in are still open */}
        {link.team && <button type="button" className="mp-btn mp-btn-primary" onClick={() => openTeam('')}>Continue without this link</button>}
        {!link.team && <button type="button" className="mp-btn mp-btn-primary" disabled={busy} onClick={() => load(link)}>Try again</button>}
        <Link to="/events" className="mp-btn mp-btn-outline">See all events</Link>
      </div>
    ) : <div className="mp-auth-body"><p className="mp-auth-desc">Loading the form...</p></div>;
  } else if (state === 'team' && sent) {
    body = (
      <div className="mp-auth-body">
        <div className="mp-alert mp-alert-ok" role="status"><CheckCircle2 size={16} className="mp-eb-tick" aria-hidden="true" /> Thank you! Your feedback was sent.</div>
        {left > 0 && <button type="button" className="mp-btn mp-btn-primary" onClick={() => setSent(null)}>Another teammate answers on this phone</button>}
        <Link to="/events" className="mp-btn mp-btn-outline">See our next events</Link>
      </div>
    );
  } else if (state === 'team' && !left) {
    body = <div className="mp-auth-body"><p className="mp-auth-desc">Everyone in this team has already sent their feedback. Thank you!</p>{problemBox}{dashboard}</div>;
  } else if (state === 'team' || (state === 'ready' && ((!data.mine && !sent) || changing))) {
    body = <AnswerForm key={state} data={data} link={link} onSent={onSent} onRefused={() => load(link)} />;
  } else if (state === 'ready') {
    body = (
      <div className="mp-auth-body">
        <div className="mp-alert mp-alert-ok" role="status">
          <CheckCircle2 size={16} className="mp-eb-tick" aria-hidden="true" /> {sent ? 'Thank you! Your feedback was sent.' : `You sent your feedback on ${fullDate(data.mine.at)}. Thank you!`}
        </div>
        {sent?.certificate && <Link to="/login" className="mp-btn mp-btn-primary"><Award size={16} aria-hidden="true" /> Get my certificate</Link>}
        {data.team && <ShareWithTeam event={event} pass={data.team} />}
        {/* Missing only when the connection was lost right after sending */}
        {data.mine && <MyAnswers mine={data.mine} />}
        <div className="mp-fb-share">
          {data.mine && <button type="button" className="mp-btn mp-btn-outline" onClick={() => setChanging(true)}><Pencil size={15} aria-hidden="true" /> Change my answers</button>}
          {dashboard}
        </div>
      </div>
    );
  } else if (state === 'signed-out') {
    body = (
      <div className="mp-auth-body">
        <p className="mp-auth-desc">Thank you for taking part. Your feedback takes about a minute.</p>
        <div className={data.teams ? 'mp-fb-way' : 'mp-fb-only'}>
          {data.teams && <h2><Star size={16} aria-hidden="true" /> I registered for the event</h2>}
          <p className="mp-auth-desc">Sign in with the email you registered with.</p>
          <Link to={`/login?next=${encodeURIComponent(feedbackAddress(event.id))}`} className="mp-btn mp-btn-primary">Sign in and give feedback</Link>
        </div>
        {problemBox}
        {data.teams && teamPass}
      </div>
    );
  } else {
    const words = {
      before: 'You can give feedback here after the event is over.',
      closed: 'Feedback for this event is closed. Thank you for taking part.',
      'not-here': 'Only people who were checked in at the entry can give feedback for this event. If you were there, ask the IETE team to check you in, and open this page again.',
      'not-registered': 'We found no registration for this event with the email you are signed in with. If you registered with another email, log out on your dashboard and sign in with that one.',
    };
    body = (
      <div className="mp-auth-body">
        <p className="mp-auth-desc">{words[state]}</p>
        {problemBox}
        {state === 'not-registered' && data.teams && teamPass}
        {dashboard}
      </div>
    );
  }

  return (
    <div className="mp-page">
      <div className="mp-auth-wrap">
        <div className="mp-auth-card mp-auth-card--form">
          <div className="mp-auth-head">
            <div className="mp-auth-logo"><SiteLogo /></div>
            <div>
              <span className="mp-auth-eyebrow">Feedback{event?.date ? ` · ${event.date}` : ''}</span>
              <h1 className="mp-auth-title">{event ? event.name : 'How was the event?'}</h1>
            </div>
          </div>
          {body}
        </div>
      </div>
    </div>
  );
}

/** /feedback/<event>: how was it? The server decides who may answer. */
export default function FeedbackPage() {
  const { eventId } = useParams();
  const { hash } = useLocation();
  return <Feedback key={`${eventId}${hash}`} eventId={eventId} hash={hash} />;
}
