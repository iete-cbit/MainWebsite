import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/** Chat with a Student: talking to the server, and notifications on this device. */

export const chatGet = (action, params = {}) => api(`/api/chat?${new URLSearchParams({ action, ...params })}`);
export const chatPost = (action, body = {}) => api(`/api/chat?action=${action}`, { method: 'POST', body });

/* Remembers on this device that someone chats here, so other visitors' browsers never ask the server. */
const FLAG = 'cbit_iete_chats';
export function rememberChats(on) {
  try {
    if (on) localStorage.setItem(FLAG, '1');
    else localStorage.removeItem(FLAG);
  } catch {
    // Private windows: only the "My Chats" shortcut is missing
  }
  window.dispatchEvent(new Event('iete-chats'));
}
export function hasChats() {
  try {
    return localStorage.getItem(FLAG) === '1';
  } catch {
    return false;
  }
}

/** Runs `job` now, every `seconds`, and when the page is looked at again. Rests while it is hidden. */
function useRepeat(job, seconds, on = true) {
  useEffect(() => {
    if (!on) return undefined;
    const run = () => !document.hidden && job();
    run();
    const timer = setInterval(run, seconds * 1000);
    document.addEventListener('visibilitychange', run);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, [job, seconds, on]);
}

/** The list of chats and the messages of the open one, kept up to date. */
export function useChats(chatId, owner, onSignedOut) {
  const [data, setData] = useState({ chats: null, on: true, listOf: null });
  const [open, setOpen] = useState({ id: '', messages: null });
  const [problem, setProblem] = useState('');
  const last = useRef({ id: '', owner: '', t: 0, m: '', asked: 0, shown: 0, busy: false });

  const load = useCallback(
    async (everything) => {
      const now = last.current;
      if (now.id !== chatId || now.owner !== owner || everything) Object.assign(now, { id: chatId, owner, t: 0, m: '' });
      else if (now.busy) return; // a slow connection: wait for the answer before asking again
      now.asked += 1;
      now.busy = true;
      const turn = now.asked;
      try {
        const res = await chatGet('sync', { id: chatId, m: now.m, t: now.t });
        // An answer that was overtaken by a newer one, or belongs to another chat, is dropped
        if (turn < now.shown || now.id !== chatId || now.owner !== owner) return;
        now.shown = turn;
        setProblem('');
        if (!res.signedIn) return void onSignedOut();
        if (res.same) return;
        now.t = res.t;
        setData({ chats: res.chats, on: res.on, listOf: chatId });
        if (res.messages) {
          now.m = res.messages.at(-1)?.id || '';
          setOpen({ id: chatId, messages: res.messages });
        }
      } catch (err) {
        if (turn >= now.shown) setProblem(err.message);
      } finally {
        if (turn === now.asked) now.busy = false;
      }
    },
    [chatId, owner, onSignedOut]
  );
  useRepeat(load, chatId ? 3 : 8, Boolean(owner));

  /** Puts a chat the server just sent back into the list, without waiting for the next round. */
  const put = useCallback(
    (chat) => setData((d) => ({ ...d, chats: (d.chats || []).map((c) => (c.id === chat.id ? chat : c)) })),
    []
  );
  return { ...data, messages: open.id === chatId ? open.messages : null, problem, reload: load, put };
}

/** Number of chats with something new, for the tab at the edge of every page. */
export function useUnreadChats() {
  const [mine, setMine] = useState(hasChats);
  const [unread, setUnread] = useState(0);
  const t = useRef(0);
  useEffect(() => {
    const update = () => setMine(hasChats());
    window.addEventListener('iete-chats', update);
    return () => window.removeEventListener('iete-chats', update);
  }, []);
  const load = useCallback(async () => {
    try {
      const res = await chatGet('sync', { t: t.current });
      if (!res.signedIn) return rememberChats(false);
      if (res.same) return undefined;
      t.current = res.t;
      return setUnread(res.unread);
    } catch {
      return undefined; // tried again in a minute
    }
  }, []);
  useRepeat(load, 60, mine);
  return { mine, unread: mine ? unread : 0 };
}

/* ------------------------------------------------------------------ Notifications on this device */

const canNotify = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function currentAddress() {
  const worker = canNotify() ? await navigator.serviceWorker.getRegistration('/chat-sw.js') : null;
  return (await worker?.pushManager.getSubscription()) || null;
}

/** 'on' | 'off' | 'blocked' (switched off in the browser) | 'none' (this browser cannot) */
async function deviceState() {
  if (!canNotify()) return 'none';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await currentAddress()) ? 'on' : 'off';
}

const toBytes = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function turnOn() {
  if ((await Notification.requestPermission()) !== 'granted') return;
  const worker = await navigator.serviceWorker.register('/chat-sw.js');
  await navigator.serviceWorker.ready;
  const { key } = await chatGet('push-key');
  const made = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
  await chatPost('device', { address: made.endpoint });
}

export async function turnOffDevice() {
  const made = await currentAddress().catch(() => null);
  if (!made) return;
  await chatPost('device-off', { address: made.endpoint }).catch(() => {});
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
    currentAddress().then((made) => made && chatPost('device', { address: made.endpoint, quiet: true })).catch(() => {});
  }, [signedIn]);

  const change = async (on) => {
    setBusy(true);
    setError('');
    try {
      await (on ? turnOn() : turnOffDevice());
    } catch {
      setError('Notifications could not be turned on in this browser. We will email you instead.');
    }
    setState(await deviceState().catch(() => 'none'));
    setBusy(false);
  };
  return { state, busy, error, change };
}

/* ------------------------------------------------------------------ Times */

const sameDay = (a, b) => a.toDateString() === b.toDateString();
export const clock = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
export function dayName(iso) {
  const day = new Date(iso);
  const now = new Date();
  if (sameDay(day, now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(day, yesterday)) return 'Yesterday';
  return day.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}
/** Short time for the list: the hour today, otherwise the day. */
export const shortTime = (iso) => (sameDay(new Date(iso), new Date()) ? clock(iso) : dayName(iso));
