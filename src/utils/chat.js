import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { playSound, popUpsOn, showUnread, useChatNews } from './chatAlerts';

/** Chat with a Student: talking to the server. How a new message is noticed is in chatAlerts.js. */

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
  if (!on) showUnread(0);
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

/** The chat with a message that came in since the last look. `seen.at` is null before the first look. */
function newsIn(chats, seen) {
  const before = seen.at;
  const latest = chats.filter((c) => !c.last.mine).reduce((a, c) => (c.last.at > (a?.last.at || '') ? c : a), null);
  seen.at = latest && latest.last.at > (before || '') ? latest.last.at : before || '';
  return before !== null && latest?.unread > 0 && latest.last.at > before ? latest : null;
}

/** The list of chats and the messages of the open one, kept up to date. */
export function useChats(chatId, owner, onSignedOut) {
  const [data, setData] = useState({ chats: null, on: true, listOf: null });
  const [open, setOpen] = useState({ id: '', messages: null });
  const [problem, setProblem] = useState('');
  const last = useRef({ id: '', owner: '', t: 0, m: '', asked: 0, shown: 0, busy: false });
  const seen = useRef({ owner: '', at: null });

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
        showUnread(res.unread);
        if (seen.current.owner !== owner) seen.current = { owner, at: null };
        const news = newsIn(res.chats, seen.current);
        const reading = news?.id === chatId && !document.hidden;
        // A pop-up on this device makes its own sound
        if (news) popUpsOn().then((popUps) => (reading || !popUps) && playSound());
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
  useChatNews(load);

  /** Puts a chat the server just sent back into the list, without waiting for the next round. */
  const put = useCallback(
    (chat) => setData((d) => ({ ...d, chats: (d.chats || []).map((c) => (c.id === chat.id ? chat : c)) })),
    []
  );
  return { ...data, messages: open.id === chatId ? open.messages : null, problem, reload: load, put };
}

/** For the other pages: how many chats have something new, and a message that comes in meanwhile. */
export function useUnreadChats() {
  const [mine, setMine] = useState(hasChats);
  const [unread, setUnread] = useState(0);
  const [news, setNews] = useState(null);
  const t = useRef(0);
  const seen = useRef({ at: null });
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
      setUnread(res.unread);
      showUnread(res.unread);
      const next = newsIn(res.chats, seen.current);
      if (next && !(await popUpsOn())) {
        setNews(next);
        playSound();
      }
    } catch {
      // tried again in a few seconds
    }
    return undefined;
  }, []);
  useRepeat(load, 15, mine);
  useChatNews(useCallback(() => hasChats() && load(), [load]));
  return { mine, unread: mine ? unread : 0, news: mine ? news : null, closeNews: useCallback(() => setNews(null), []) };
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
