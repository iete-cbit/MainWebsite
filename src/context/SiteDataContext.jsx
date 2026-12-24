import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { mergeWithDefaults } from '../utils/cmsExport';
import { makeText } from '../utils/siteText';
import { api, ApiError } from '../utils/api';

/**
 * Website content comes from the server (/api/content), so every visitor sees the same thing.
 *
 * Admin changes go live the moment Save or Delete is clicked. Only the changed section is sent.
 * If another admin changed the same section meanwhile, the change is applied on top of theirs.
 */

const PUBLISHED_CACHE_KEY = 'cbit_iete_published_cache';
const OLD_KEYS = ['cbit_iete_cms_draft', 'cbit_iete_cms_v1'];

const SiteDataContext = createContext(null);

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked: the site still works, it just loads fresh next time
  }
}

const uploaded = new Map(); // photo data -> web address, so a retry does not upload it again

/** Finds embedded photos (data URLs), uploads each once, and swaps in the hosted URL. */
async function uploadEmbeddedImages(value, onProgress) {
  const found = new Set();
  const walk = (v) => {
    if (typeof v === 'string') {
      if (v.startsWith('data:image/') && !uploaded.has(v)) found.add(v);
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(value);

  let done = 0;
  for (const dataUrl of found) {
    done += 1;
    onProgress(`Uploading photo ${done} of ${found.size}...`);
    const { url } = await api('/api/image', { method: 'POST', body: { dataUrl } });
    uploaded.set(dataUrl, url);
  }
  const replace = (v) => {
    if (typeof v === 'string') return uploaded.get(v) || v;
    if (Array.isArray(v)) return v.map(replace);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, replace(x)]));
    return v;
  };
  return uploaded.size ? replace(value) : value;
}

/** The changed sections only: { section: newValue }. */
const changedParts = (content, { sections }) =>
  Object.fromEntries(
    Object.entries(sections).map(([key, updater]) => [key, typeof updater === 'function' ? updater(content[key]) : updater])
  );

const applyChange = (content, change) => ({ ...content, ...changedParts(content, change) });

export function SiteDataProvider({ children }) {
  /** What the server has. `published` below also contains changes still being saved. */
  const serverRef = useRef(null);
  const waitingRef = useRef([]); // changes not saved yet, oldest first
  const busyRef = useRef(false);
  const savedTimerRef = useRef(null);

  const [published, setPublished] = useState(() => {
    const cached = readJson(PUBLISHED_CACHE_KEY);
    return { content: mergeWithDefaults(cached?.content), updatedAt: cached?.updatedAt || null };
  });
  if (!serverRef.current) serverRef.current = published;
  const [loadError, setLoadError] = useState('');
  const [contentLoaded, setContentLoaded] = useState(false);
  const [payments, setPayments] = useState(null); // 'live' | 'simulator' | 'disabled', null until loaded
  const [saveState, setSaveState] = useState({ status: 'idle', message: '' }); // idle | saving | saved | error

  /** Shows the server's content with any waiting changes on top. */
  const show = useCallback((fromServer) => {
    if (fromServer) {
      serverRef.current = {
        content: mergeWithDefaults(fromServer.content),
        updatedAt: fromServer.updatedAt || null,
        admin: Boolean(fromServer.admin),
      };
      writeJson(PUBLISHED_CACHE_KEY, { content: serverRef.current.content, updatedAt: serverRef.current.updatedAt });
    }
    const { content, updatedAt, admin } = serverRef.current;
    setPublished({ content: waitingRef.current.reduce(applyChange, content), updatedAt, admin });
  }, []);

  const reloadPublished = useCallback(async () => {
    try {
      const data = await api('/api/content');
      show(data);
      setPayments(data.payments || null);
      setLoadError('');
      return true;
    } catch (err) {
      setLoadError(err.message);
      return false;
    } finally {
      setContentLoaded(true);
    }
  }, [show]);

  useEffect(() => {
    OLD_KEYS.forEach((key) => localStorage.removeItem(key));
    reloadPublished();
    return () => clearTimeout(savedTimerRef.current);
  }, [reloadPublished]);

  /** Sends the waiting changes one by one. Stops at the first that fails, keeping it for a retry. */
  const saveWaiting = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    clearTimeout(savedTimerRef.current);
    const progress = (message) => setSaveState({ status: 'saving', message });
    try {
      while (waitingRef.current.length) {
        const change = waitingRef.current[0];
        progress('Saving...');
        for (let tries = 1; ; tries += 1) {
          const ready = await uploadEmbeddedImages(changedParts(serverRef.current.content, change), progress);
          try {
            const saved = await api('/api/content', {
              method: 'PATCH',
              // A copy loaded as a visitor lacks the private parts. Without a base the server refuses
              // it, so the full copy is loaded first and the change is made on that one.
              body: {
                changes: ready,
                base: serverRef.current.admin ? serverRef.current.updatedAt : null,
                what: change.what,
              },
            });
            waitingRef.current = waitingRef.current.slice(1);
            show(saved);
            change.done(true);
            break;
          } catch (err) {
            // Someone else just changed this section: load theirs, then put this change on top
            if (err.status !== 409 || tries === 4) throw err;
            show(await api('/api/content'));
          }
        }
      }
      setSaveState({ status: 'saved', message: 'Saved live!' });
      savedTimerRef.current = setTimeout(() => setSaveState({ status: 'idle', message: '' }), 3000);
    } catch (err) {
      waitingRef.current.forEach((change) => change.done(false));
      setSaveState({ status: 'error', message: err.message || 'Could not save.' });
    } finally {
      busyRef.current = false;
    }
  }, [show]);

  /**
   * Changes sections and publishes them together: { section: newValue | (current) => newValue }.
   * Use a function where possible, so the change still fits if someone else edited that section.
   * `what` is the line shown in Admin → History. Resolves to true once it is live.
   */
  const updateSections = useCallback(
    (sections, what) =>
      new Promise((done) => {
        waitingRef.current = [...waitingRef.current, { sections, what, done }];
        show();
        saveWaiting();
      }),
    [show, saveWaiting]
  );
  const updateSection = useCallback(
    (key, updater, what) => updateSections({ [key]: updater }, what),
    [updateSections]
  );

  /** Sends one request that replaces the live content (backup or earlier version). */
  const replaceLive = useCallback(
    async (options) => {
      setSaveState({ status: 'saving', message: 'Saving...' });
      try {
        show(await api('/api/content', options));
        setSaveState({ status: 'idle', message: '' });
      } catch (err) {
        setSaveState({ status: 'idle', message: '' });
        throw err;
      }
    },
    [show]
  );

  const discardChanges = useCallback(() => {
    waitingRef.current = [];
    setSaveState({ status: 'idle', message: '' });
    show();
    reloadPublished();
  }, [show, reloadPublished]);

  /** Apply a change the server already made to live content (e.g. approving a profile). */
  const applyServerChange = useCallback(
    (fn, updatedAt) => show({ ...serverRef.current, content: fn(serverRef.current.content), updatedAt }),
    [show]
  );

  const value = useMemo(
    () => ({
      siteData: published.content,
      published,
      isAdmin: Boolean(published.admin),
      saveState,
      loadError,
      contentLoaded,
      payments,
      updateSection,
      updateSections,
      replaceLive,
      discardChanges,
      retrySave: saveWaiting,
      reloadPublished,
      applyServerChange,
    }),
    [published, saveState, loadError, contentLoaded, payments, updateSection, updateSections, replaceLive, discardChanges, saveWaiting, reloadPublished, applyServerChange]
  );

  return <SiteDataContext.Provider value={value}>{children}</SiteDataContext.Provider>;
}

export function useSiteData() {
  const ctx = useContext(SiteDataContext);
  if (!ctx) {
    throw new Error('useSiteData must be used inside SiteDataProvider');
  }
  return ctx;
}

/** const t = useText(); t('home.about.title') */
export function useText() {
  const { siteData } = useSiteData();
  return useMemo(() => makeText(siteData), [siteData]);
}

export { ApiError };
