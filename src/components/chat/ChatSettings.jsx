import React, { useState } from 'react';
import { useSiteData } from '../../context/SiteDataContext';
import { chatPost } from '../../utils/chat';
import { setSound, soundOn, useInstall } from '../../utils/chatAlerts';
import { HowToPopup } from './AlertsOffer';
import { Popup, Problem, Switch } from './ChatParts';

const DEVICE_NOTES = {
  on: 'New messages pop up here, even when this website is closed.',
  iphone: 'Add your chats to the home screen first.',
  none: 'This browser cannot show them. Open this page in Chrome, Edge or Firefox.',
  blocked: 'You blocked them for this website. Allow them in the browser settings first.',
};

export default function ChatSettings({ me, alerts, onSaved, onSignOut, onClose }) {
  const { siteData } = useSiteData();
  const [form, setForm] = useState({ name: me.name, who: me.who, away: me.away, perDay: me.perDay, emailOn: me.emailOn });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [sound, changeSound] = useState(soundOn);
  const [howTo, setHowTo] = useState(false);
  const install = useInstall();
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { name, who, away, perDay, emailOn } = form;
      onSaved(await chatPost('settings', { emailOn, ...(me.answers ? { away, perDay } : {}), ...(name.trim() || !me.answers ? { name, who } : {}) }));
    } catch (err) {
      setProblem(err.message);
      setBusy(false);
    }
  };

  return (
    <Popup title="Chat settings" onClose={onClose}>
      <form onSubmit={save}>
        {me.answers ? (
          <>
            <Switch label="Take new questions" note="Off means a break. Your open chats go on." checked={!form.away} onChange={(on) => set('away')(!on)} />
            <label className="cht-field is-line">
              <span>Most new questions in a day</span>
              <select value={form.perDay} onChange={(e) => set('perDay')(e.target.value)}>
                {[...new Set(['1', '2', '3', '5', '10', '20', form.perDay])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
          </>
        ) : (
          <div className="cht-two">
            <label className="cht-field">
              <span>Your name</span>
              <input required minLength={2} maxLength={60} value={form.name} onChange={(e) => set('name')(e.target.value)} />
            </label>
            <label className="cht-field">
              <span>I am a</span>
              <select value={form.who} onChange={(e) => set('who')(e.target.value)}>
                <option value="">Choose</option>
                {[...new Set([...(siteData.chatSettings.who || []), form.who])].filter(Boolean).map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          </div>
        )}
        <h3>Tell me about new messages</h3>
        <Switch
          label="Notifications on this device"
          note={alerts.error || DEVICE_NOTES[alerts.state]}
          checked={alerts.state === 'on'}
          disabled={alerts.busy || ['none', 'blocked', 'iphone', ''].includes(alerts.state)}
          onChange={alerts.change}
        />
        {alerts.state === 'on' && <button type="button" className="cht-link" disabled={alerts.busy} onClick={alerts.test}>Send a test notification</button>}
        {alerts.state === 'iphone' && <button type="button" className="cht-link" onClick={() => setHowTo(true)}>Show me how</button>}
        <Switch
          label="Sound"
          note="While this website is open."
          checked={sound}
          onChange={(on) => {
            changeSound(on);
            setSound(on);
          }}
        />
        <Switch label="Emails" note="One email per chat, until you open it." checked={form.emailOn} onChange={set('emailOn')} />
        {!form.emailOn && alerts.state !== 'on' && <p className="cht-note">With both off, you see new messages only when you open this page.</p>}
        <Problem>{problem}</Problem>
        <button type="submit" className="cht-btn is-main is-wide" disabled={busy}>Save</button>
      </form>
      {install && <button type="button" className="cht-btn is-wide cht-install" onClick={install}>Install My Chats like an app</button>}
      <div className="cht-row">
        <span className="cht-small">{me.email}</span>
        <button type="button" className="cht-link" onClick={() => onSignOut(false)}>Sign out</button>
        <button type="button" className="cht-link" onClick={() => window.confirm('Sign out on every phone and computer?') && onSignOut(true)}>Sign out everywhere</button>
      </div>
      {howTo && <HowToPopup onClose={() => setHowTo(false)} />}
    </Popup>
  );
}
