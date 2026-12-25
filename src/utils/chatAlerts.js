import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

/**
 * Chat with a Student: how a new message is noticed. Pop-ups on this device (also while the website
 * is closed), the sound, the number on the browser tab and app icon, and installing it like an app.
 */

const WORKER = '/chat-sw.js';
const post = (action, body) => api(`/api/chat?action=${action}`, { method: 'POST', body });

/* ------------------------------------------------------------------ Pop-ups on this device */

const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/** iPads call themselves a Mac, but no Mac has a touch screen. */
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canNotify = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const worker = async () => ('serviceWorker' in navigator ? navigator.serviceWorker.getRegistration(WORKER) : undefined);
const subscription = async () => (await (await worker())?.pushManager?.getSubscription()) || null;

/**
 * 'on' | 'off' | 'blocked' (switched off in the browser)
 * 'iphone' (works after adding the website to the home screen) | 'none' (this browser cannot)
 */
async function deviceState() {
  if (!canNotify()) return isApple() && !isInstalled() ? 'iphone' : 'none';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await subscription()) ? 'on' : 'off';
}

/** Whether a new message already pops up on this device by itself. */
export const popUpsOn = () => deviceState().then((state) => state === 'on', () => false);

const toBytes = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function describe(made) {
  const { endpoint, keys } = made.toJSON();
  return { address: endpoint, key: keys?.p256dh, auth: keys?.auth };
}

/** A browser on a bad connection can keep us waiting for minutes. */
const inTime = (job, seconds) =>
  Promise.race([job, new Promise((_, stop) => setTimeout(() => stop(new Error('Took too long')), seconds * 1000))]);

async function turnOn() {
  if ((await Notification.requestPermission()) !== 'granted') return;
  const registration = await navigator.serviceWorker.register(WORKER);
  await navigator.serviceWorker.ready;
  const { key } = await api('/api/chat?action=push-key');
  const made = await inTime(registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) }), 30);
  const { sent } = await post('device', describe(made));
  if (!sent) {
    await turnOffDevice();
    throw new Error('The first notification could not be sent.');
  }
}

export async function turnOffDevice() {
  const made = await subscription().catch(() => null);
  if (!made) return;
  await post('device-off', { address: made.endpoint }).catch(() => {});
  await made.unsubscribe();
}

export function useDeviceAlerts(signedIn) {
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!signedIn) return;
    deviceState().then(setState, () => setState('none'));
    // Signed in again on a device that already had notifications: link it to this person
    subscription().then((made) => made && post('device', { ...describe(made), quiet: true })).catch(() => {});
  }, [signedIn]);

  const run = async (job, words) => {
    setBusy(true);
    setError('');
    try {
      await job();
    } catch {
      setError(words);
    }
    setState(await deviceState().catch(() => 'none'));
    setBusy(false);
  };
  return {
    state,
    busy,
    error,
    change: (on) => run(on ? turnOn : turnOffDevice, 'Notifications could not be turned on. Please try again in a minute. Until then we email you.'),
    test: () =>
      run(async () => {
        const { sent } = await post('device', describe(await subscription()));
        if (!sent) throw new Error('not sent');
      }, 'The test could not be sent. Please try again in a minute.'),
  };
}

/** Takes away the notifications of a chat that is being read. */
export async function clearPopUps(chatId) {
  const shown = (await (await worker())?.getNotifications({ tag: chatId })) || [];
  shown.forEach((n) => n.close());
}

/** Runs `job` as soon as a notification arrives, so an open page does not lag behind it. */
export function useChatNews(job) {
  useEffect(() => {
    const heard = (e) => e.data?.chatNews && job();
    navigator.serviceWorker?.addEventListener('message', heard);
    return () => navigator.serviceWorker?.removeEventListener('message', heard);
  }, [job]);
}

/* ------------------------------------------------------------------ Number on the tab and the app icon */

let count = 0;
const listeners = new Set();
export function showUnread(next) {
  if (next === count) return;
  count = next;
  (next ? navigator.setAppBadge?.(next) : navigator.clearAppBadge?.())?.catch(() => {});
  listeners.forEach((tell) => tell(next));
}
export function useUnreadCount() {
  const [value, setValue] = useState(count);
  useEffect(() => {
    listeners.add(setValue);
    setValue(count);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}

/* ------------------------------------------------------------------ Sound while the website is open */

const SOUND = 'cbit_iete_chat_sound';
export function soundOn() {
  try {
    return localStorage.getItem(SOUND) !== 'off';
  } catch {
    return true;
  }
}
export function setSound(on) {
  try {
    if (on) localStorage.removeItem(SOUND);
    else localStorage.setItem(SOUND, 'off');
  } catch {
    // Private windows: the sound stays on
  }
  if (on) playSound();
}

let audio = null;
/** Two soft notes. Browsers stay silent until the visitor has pressed something on the page. */
export function playSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio || !soundOn() || navigator.userActivation?.hasBeenActive === false) return;
  try {
    audio ??= new Audio();
    if (audio.state === 'suspended') audio.resume();
    [[660, 0], [880, 0.12]].forEach(([pitch, after]) => {
      const start = audio.currentTime + after;
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.frequency.value = pitch;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      note.connect(volume).connect(audio.destination);
      note.start(start);
      note.stop(start + 0.3);
    });
  } catch {
    // No sound on this device
  }
}

/* ------------------------------------------------------------------ Installing like an app */

let offer = null; // the browser's own "Install" question, kept until our button is pressed
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e;
    window.dispatchEvent(new Event('iete-install'));
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    window.dispatchEvent(new Event('iete-install'));
  });
}

/** Tells the browser that these pages can be installed. Only the chat pages, not the whole website. */
export function useInstallable() {
  useEffect(() => {
    const link = Object.assign(document.createElement('link'), { rel: 'manifest', href: '/api/manifest' });
    document.head.append(link);
    return () => link.remove();
  }, []);
}

/** `install` is there only while the browser can really do it. */
export function useInstall() {
  const [ready, setReady] = useState(Boolean(offer));
  useEffect(() => {
    const update = () => setReady(Boolean(offer));
    window.addEventListener('iete-install', update);
    return () => window.removeEventListener('iete-install', update);
  }, []);
  const install = useCallback(async () => {
    const asked = offer;
    offer = null;
    setReady(false);
    await asked?.prompt().catch(() => {});
  }, []);
  return ready && !isInstalled() ? install : null;
}
