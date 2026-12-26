import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { api } from '../utils/api';
import SiteLogo from '../components/SiteLogo';

const DETAILS = [['name', 'Name'], ['rollNo', 'Roll number'], ['year', 'Year'], ['branch', 'Branch'], ['email', 'Email'], ['phone', 'Phone']];

const draftKey = (details) => `eb-recruitment-${details.rollNo || details.email}`;

function readDraft(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}

function writeDraft(key, answers) {
  try {
    if (answers) sessionStorage.setItem(key, JSON.stringify(answers));
    else sessionStorage.removeItem(key);
  } catch {
    // private mode: answers are kept only while the page is open
  }
}

function Question({ q, value, onChange }) {
  const id = `eb-${q.id}`;
  const label = `${q.label}${q.required ? ' *' : ''}`;
  const field = { id, required: q.required, className: 'mp-input', value: value ?? '', onChange: (e) => onChange(e.target.value) };
  if (q.type === 'checkbox') {
    return (
      <label className="mp-eb-check">
        <input type="checkbox" required={q.required} checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        <span>{label}</span>
      </label>
    );
  }
  return (
    <div>
      <label className="mp-label" htmlFor={id}>{label}</label>
      {q.type === 'textarea' ? (
        <textarea {...field} rows={4} maxLength={1000} placeholder={q.placeholder} />
      ) : q.type === 'select' ? (
        <select {...field}>
          <option value="">Choose</option>
          {q.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : (
        <input {...field} type={q.type} step={q.type === 'number' ? 'any' : undefined} maxLength={300} placeholder={q.placeholder} />
      )}
    </div>
  );
}

function RecruitmentForm({ data, onSent, onRefused }) {
  const { questions, details } = data;
  const key = draftKey(details);
  const [answers, setAnswers] = useState(() => readDraft(key));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const set = (id, value) => {
    const next = { ...answers, [id]: value };
    setAnswers(next);
    writeDraft(key, next);
    setProblem('');
  };

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/recruitment', { method: 'POST', body: { answers } });
      writeDraft(key, null);
      onSent();
    } catch (err) {
      setProblem(err.message);
      setBusy(false);
      // Sent from another tab, or not allowed any more: show where they stand now
      if (err.status === 409 || err.status === 403) onRefused();
    }
  };

  return (
    <form className="mp-auth-body" onSubmit={send}>
      <dl className="mp-eb-details">
        {DETAILS.filter(([id]) => details[id]).map(([id, label]) => <div key={id}><dt>{label}</dt><dd>{details[id]}</dd></div>)}
      </dl>
      <p className="mp-auth-desc">These details come from your membership. If something is wrong, tell the IETE team before you send the form.</p>
      {questions.map((q) => <Question key={q.id} q={q} value={answers[q.id]} onChange={(v) => set(q.id, v)} />)}
      {problem && <div className="mp-alert mp-alert-error" role="alert">{problem}</div>}
      <button type="submit" className="mp-btn mp-btn-primary" disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} {busy ? 'Sending...' : 'Send recruitment form'}
      </button>
      <p className="mp-auth-desc">You can send this form once, and you cannot change it afterwards.</p>
    </form>
  );
}

/** /eb-recruitment: the Executive Board form. The server decides who may see and send it. */
export default function RecruitmentPage() {
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api('/api/recruitment'));
      setProblem('');
    } catch (err) {
      setProblem(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (data?.state === 'signed-out') return <Navigate to="/login?next=/eb-recruitment" replace />;

  const dashboard = <Link to="/login" className="mp-btn mp-btn-outline">Go to my dashboard</Link>;
  let body;
  if (problem) {
    body = (
      <div className="mp-auth-body">
        <div className="mp-alert mp-alert-error" role="alert">{problem}</div>
        <button type="button" className="mp-btn mp-btn-primary" onClick={load}>Try again</button>
      </div>
    );
  } else if (!data) {
    body = <div className="mp-auth-body"><p className="mp-auth-desc">Loading the form...</p></div>;
  } else if (data.state === 'eligible') {
    body = <RecruitmentForm data={data} onSent={load} onRefused={load} />;
  } else if (data.state === 'submitted') {
    body = (
      <div className="mp-auth-body">
        <div className="mp-alert mp-alert-ok" role="status">
          <CheckCircle2 size={16} className="mp-eb-tick" /> We received your form on{' '}
          {new Date(data.submittedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}.
          Your interview time will appear on your dashboard.
        </div>
        {data.answers.length > 0 && (
          <dl className="mp-eb-answers">
            {data.answers.map((a) => <div key={a.id}><dt>{a.label}</dt><dd>{a.value}</dd></div>)}
          </dl>
        )}
        {dashboard}
      </div>
    );
  } else {
    body = (
      <div className="mp-auth-body">
        <p className="mp-auth-desc">{data.message}</p>
        {data.state === 'none' && <Link to="/membership" className="mp-btn mp-btn-primary">See IETE-ISF membership</Link>}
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
              {data?.round && <span className="mp-auth-eyebrow">{data.round}</span>}
              <h1 className="mp-auth-title">Executive Board recruitment</h1>
            </div>
          </div>
          {body}
        </div>
      </div>
    </div>
  );
}
