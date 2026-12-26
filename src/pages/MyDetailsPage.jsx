import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Camera, CheckCircle2, Loader2, LogOut, Save, Trash2 } from 'lucide-react';
import { api } from '../utils/api';
import { useSiteData } from '../context/SiteDataContext';
import { turnOffDevice } from '../utils/chatAlerts';
import { prepareImage } from '../utils/imageFiles';
import { notifyStudentAuthChange } from '../utils/useStudentProfile';
import SiteLogo from '../components/SiteLogo';

const FIXED = [['name', 'Name'], ['title', 'Position'], ['group', 'Group'], ['email', 'Email (visitors never see it)']];

/** Labels and hints of the text boxes, in the order they are shown. */
const BOXES = [
  { id: 'batch', label: 'Batch', placeholder: "B.E. ECE '27", maxLength: 60 },
  { id: 'org', label: 'Organization or lab', placeholder: 'CBIT IETE-ISF', maxLength: 80 },
  { id: 'wing', label: 'Area', placeholder: 'Choose one or type your own', maxLength: 60, list: 'my-areas' },
  { id: 'linkedin', label: 'LinkedIn', placeholder: 'Profile link or username', maxLength: 200 },
  { id: 'instagram', label: 'Instagram', placeholder: 'Profile link or username', maxLength: 200 },
  { id: 'topics', label: 'Ask me about', placeholder: 'PCB design, Internships, GATE', maxLength: 600, hint: 'Separate with commas. Students see these when they choose who to ask.' },
];

function DetailsForm({ data, onSaved }) {
  const { person, areas } = data;
  const [form, setForm] = useState(person);
  const [newPhoto, setNewPhoto] = useState('');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const photo = newPhoto || form.photo;

  const set = (id, value) => {
    setForm((f) => ({ ...f, [id]: value }));
    setProblem('');
  };

  const choosePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('photo');
    setProblem('');
    try {
      setNewPhoto(await prepareImage(file, 900));
    } catch (err) {
      setProblem(err.message);
    }
    setBusy('');
  };

  const save = async (e) => {
    e.preventDefault();
    setBusy('save');
    try {
      const body = Object.fromEntries([...BOXES.map((b) => b.id), 'bio'].map((id) => [id, form[id]]));
      onSaved(await api('/api/people', { method: 'POST', body: { ...body, newPhoto, removePhoto: !photo } }));
    } catch (err) {
      setProblem(err.message);
      setBusy('');
    }
  };

  return (
    <form className="mp-auth-body" onSubmit={save}>
      <dl className="mp-eb-details">
        {FIXED.filter(([id]) => person[id]).map(([id, label]) => <div key={id}><dt>{label}</dt><dd>{person[id]}</dd></div>)}
      </dl>
      <p className="mp-auth-desc">If something above is wrong, tell the IETE team. You can fill in everything below yourself.</p>

      <div className="mp-me-photo">
        {photo ? <img src={photo} alt="Your photo" /> : <span className="mp-me-nophoto" aria-hidden="true"><Camera size={24} /></span>}
        <div>
          <label className="mp-btn mp-btn-outline">
            {busy === 'photo' ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />} {photo ? 'Change photo' : 'Add your photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={choosePhoto} />
          </label>
          {photo && (
            <button type="button" className="mp-text-btn" onClick={() => { setNewPhoto(''); set('photo', ''); }}>
              <Trash2 size={14} aria-hidden="true" /> Remove
            </button>
          )}
        </div>
      </div>

      <div className="mp-me-grid">
        {BOXES.map((b) => (
          <div key={b.id} className={b.hint ? 'is-wide' : undefined}>
            <label className="mp-label" htmlFor={`me-${b.id}`}>{b.label}</label>
            <input
              id={`me-${b.id}`} className="mp-input" value={form[b.id]} onChange={(e) => set(b.id, e.target.value)}
              placeholder={b.placeholder} maxLength={b.maxLength} list={b.list} aria-describedby={b.hint ? `me-${b.id}-hint` : undefined}
            />
            {b.hint && <p id={`me-${b.id}-hint`} className="mp-me-hint">{b.hint}</p>}
          </div>
        ))}
        <datalist id="my-areas">{areas.map((a) => <option key={a} value={a} />)}</datalist>
        <div className="is-wide">
          <label className="mp-label" htmlFor="me-bio">Short bio</label>
          <textarea id="me-bio" className="mp-input" rows={4} maxLength={600} value={form.bio} onChange={(e) => set('bio', e.target.value)} placeholder="What you work on, and how you can help other students" />
        </div>
      </div>

      {problem && <div className="mp-alert mp-alert-error" role="alert">{problem}</div>}
      <button type="submit" className="mp-btn mp-btn-primary" disabled={Boolean(busy)}>
        {busy === 'save' ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {busy === 'save' ? 'Saving...' : 'Save my details'}
      </button>
      <p className="mp-auth-desc">Visitors see these details on the Chat with a Student page. You can change them at any time.</p>
    </form>
  );
}

/** /my-details: people from Admin → People fill in their own details. The server decides who they are. */
export default function MyDetailsPage() {
  const { reloadPublished } = useSiteData();
  const [data, setData] = useState(null);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api('/api/people'));
      setProblem('');
    } catch (err) {
      setProblem(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const signOut = async () => {
    await turnOffDevice().catch(() => {}); // chat messages must not pop up here any more
    await api('/api/member?action=logout', { method: 'POST' }).catch(() => {});
    notifyStudentAuthChange();
    setData({ signedIn: false, person: null });
  };

  const done = (next) => {
    setData(next);
    setSaved(true);
    reloadPublished();
    notifyStudentAuthChange();
    window.scrollTo({ top: 0 });
  };

  if (data && !data.signedIn) return <Navigate to="/login?next=/my-details" replace />;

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
    body = <div className="mp-auth-body"><p className="mp-auth-desc">Loading your details...</p></div>;
  } else if (!data.person) {
    body = (
      <div className="mp-auth-body">
        <p className="mp-auth-desc">This page is for the committee members and alumni listed on the website. If you are one of them, ask the IETE team to add the email you signed in with to your name.</p>
        {dashboard}
      </div>
    );
  } else if (saved) {
    body = (
      <div className="mp-auth-body">
        <div className="mp-alert mp-alert-ok" role="status">
          <CheckCircle2 size={16} className="mp-eb-tick" /> Saved. Your details are on the website now.
        </div>
        <Link to="/chat-with-a-student" className="mp-btn mp-btn-primary">See how it looks</Link>
        <button type="button" className="mp-btn mp-btn-outline" onClick={() => setSaved(false)}>Change something</button>
        {dashboard}
      </div>
    );
  } else {
    body = <DetailsForm data={data} onSaved={done} />;
  }

  return (
    <div className="mp-page">
      <div className="mp-auth-wrap">
        <div className="mp-auth-card mp-auth-card--form">
          <div className="mp-auth-head">
            <div className="mp-auth-logo"><SiteLogo /></div>
            <h1 className="mp-auth-title">My details on the website</h1>
          </div>
          {body}
          {data?.signedIn && (
            <p className="mp-me-out">
              <button type="button" className="mp-text-btn" onClick={signOut}><LogOut size={14} aria-hidden="true" /> Sign out</button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
