import React, { useEffect, useState } from 'react';
import { Bell, Smartphone, X } from 'lucide-react';
import { useText } from '../../context/SiteDataContext';
import { useInstall } from '../../utils/chatAlerts';
import { Popup, Problem } from './ChatParts';

const LATER = 'cbit_iete_chat_offer_later';
const WEEK = 7 * 24 * 60 * 60 * 1000;

function isPutOff(what) {
  try {
    return Date.now() - Number(localStorage.getItem(`${LATER}_${what}`)) < WEEK;
  } catch {
    return false;
  }
}

/** An iPhone shows notifications only for websites that were added to the home screen. */
function AppleSteps() {
  return (
    <>
      <ol className="cht-steps">
        <li>Tap the <strong>Share</strong> button of your browser. It is a square with an arrow pointing up.</li>
        <li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
        <li>Open your chats from the new icon, sign in once more and press <strong>Turn on</strong>.</li>
      </ol>
      <p className="cht-note">This needs iOS 16.4 or newer. Until then we email you.</p>
    </>
  );
}

export function HowToPopup({ onClose }) {
  return <Popup title="Notifications on an iPhone or iPad" onClose={onClose}><AppleSteps /></Popup>;
}

/** Small line that offers to turn notifications on, and after that to install the chats like an app. */
export default function AlertsOffer({ alerts, inChat }) {
  const t = useText();
  const install = useInstall();
  const [hidden, setHidden] = useState({});
  const [howTo, setHowTo] = useState(false);
  const what = ['off', 'iphone'].includes(alerts.state) ? 'alerts' : alerts.state === 'on' && install ? 'install' : '';
  if (!what || hidden[what] || isPutOff(what)) return alerts.error && !inChat ? <Problem>{alerts.error}</Problem> : null;

  const later = () => {
    try {
      localStorage.setItem(`${LATER}_${what}`, String(Date.now()));
    } catch {
      // Private windows: offered again next time
    }
    setHidden({ ...hidden, [what]: true });
  };
  const Icon = what === 'install' ? Smartphone : Bell;
  return (
    <>
      <div className={`cht-offer${inChat ? ' is-in-chat' : ''}`}>
        <Icon aria-hidden="true" />
        <p>{what === 'install' ? 'Keep your chats on this device like an app.' : t('chat.window.alertsTitle')}</p>
        {what === 'install' && <button type="button" className="cht-btn is-main" onClick={install}>Install</button>}
        {alerts.state === 'off' && (
          <button type="button" className="cht-btn is-main" disabled={alerts.busy} onClick={() => alerts.change(true)}>{alerts.busy ? 'One moment...' : 'Turn on'}</button>
        )}
        {alerts.state === 'iphone' && <button type="button" className="cht-btn is-main" onClick={() => setHowTo(true)}>Show me how</button>}
        <button type="button" className="cht-icon" aria-label="Hide this offer" onClick={later}><X /></button>
      </div>
      <Problem>{alerts.error}</Problem>
      {howTo && <HowToPopup onClose={() => setHowTo(false)} />}
    </>
  );
}

/** Second and last step of a listed student's first visit. */
export function AlertsStep({ alerts, onDone }) {
  const t = useText();
  const { state } = alerts;
  useEffect(() => {
    if (state === 'on' || state === 'none') onDone();
  }, [state, onDone]);
  return (
    <div className="cht-card">
      <Bell className="cht-card-icon" aria-hidden="true" />
      <h1>{t('chat.window.alertsTitle')}</h1>
      <p>{t('chat.window.alertsText')}</p>
      {state === 'iphone' && <AppleSteps />}
      {state === 'blocked' && <p className="cht-note">Notifications are blocked for this website. Allow them in your browser settings to use them.</p>}
      <Problem>{alerts.error}</Problem>
      {state === 'off' ? (
        <>
          <button type="button" className="cht-btn is-main is-wide" disabled={alerts.busy} onClick={() => alerts.change(true)}>{alerts.busy ? 'One moment...' : 'Turn on notifications'}</button>
          <button type="button" className="cht-link" onClick={onDone}>Not now</button>
        </>
      ) : (
        <button type="button" className="cht-btn is-main is-wide" onClick={onDone}>Go to my chats</button>
      )}
    </div>
  );
}
