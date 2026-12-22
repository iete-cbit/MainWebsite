import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { INITIAL_CMS_STATE } from '../utils/cmsExport';
import { api, ApiError } from '../utils/api';

/**
 * Website content comes from the server (/api/content), so every visitor sees the same thing.
 *
 * Admin changes auto-publish straight to the live website the moment Save / Delete is clicked
 * (uploading any new embedded photos automatically). No draft preview banner is ever shown.
 */

const PUBLISHED_CACHE_KEY = 'cbit_iete_published_cache';
const DRAFT_KEY = 'cbit_iete_cms_draft';
const LEGACY_KEY = 'cbit_iete_cms_v1';

const SiteDataContext = createContext(null);

function withDefaults(content = {}) {
  return {
    ...INITIAL_CMS_STATE,
    ...content,
    campusGallery: content.campusGallery || INITIAL_CMS_STATE.campusGallery,
    announcements: Array.isArray(content.announcements)
      ? content.announcements
      : INITIAL_CMS_STATE.announcements,
    dhyuthiEvents: Array.isArray(content.dhyuthiEvents)
      ? content.dhyuthiEvents
      : INITIAL_CMS_STATE.dhyuthiEvents,
    aboutConfig: {
      ...INITIAL_CMS_STATE.aboutConfig,
      ...(content.aboutConfig || {}),
    },
  };
}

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
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Finds embedded photos (data URLs), uploads each once, and swaps in the hosted URL. */
async function uploadEmbeddedImages(content, onProgress) {
  const found = new Set();
  const walk = (v) => {
    if (typeof v === 'string') {
      if (v.startsWith('data:image/')) found.add(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(content);
  if (found.size === 0) return content;

  const urls = new Map();
  let done = 0;
  for (const dataUrl of found) {
    onProgress?.(`Uploading photo ${done + 1} of ${found.size}...`);
    const { url } = await api('/api/image', { method: 'POST', body: { dataUrl } });
    urls.set(dataUrl, url);
    done += 1;
  }
  const replace = (v) => {
    if (typeof v === 'string') return urls.get(v) || v;
    if (Array.isArray(v)) return v.map(replace);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, replace(x)]));
    return v;
  };
  return replace(content);
}

export function SiteDataProvider({ children }) {
  const [published, setPublished] = useState(() => {
    const cached = readJson(PUBLISHED_CACHE_KEY);
    return { content: withDefaults(cached?.content), updatedAt: cached?.updatedAt || null };
  });
  const [loadError, setLoadError] = useState('');
  const [contentLoaded, setContentLoaded] = useState(false);
  const [payments, setPayments] = useState(null); // 'live' | 'simulator' | 'disabled', null until loaded
  const [saveState, setSaveState] = useState({ status: 'idle', message: '' }); // idle | saving | saved | error
  const [pendingContent, setPendingContent] = useState(null); // kept only in memory if a live save fails

  const latestRef = useRef(published);
  const saveChainRef = useRef(Promise.resolve());
  const savedTimerRef = useRef(null);

  useEffect(() => {
    latestRef.current = published;
  }, [published]);

  const reloadPublished = useCallback(async () => {
    try {
      const data = await api('/api/content');
      const next = { content: withDefaults(data.content), updatedAt: data.updatedAt || null };
      latestRef.current = next;
      setPublished(next);
      writeJson(PUBLISHED_CACHE_KEY, next);
      setPayments(data.payments || null);
      setLoadError('');
      return next;
    } catch (err) {
      setLoadError(err.message);
      return null;
    } finally {
      setContentLoaded(true);
    }
  }, []);

  useEffect(() => {
    // Always clear any old local draft keys so the preview popout can never reappear.
    localStorage.removeItem(LEGACY_KEY);
    localStorage.removeItem(DRAFT_KEY);
    reloadPublished();
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, [reloadPublished]);

  const persistLive = useCallback((contentToSave, { force = false } = {}) => {
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    setSaveState({ status: 'saving', message: 'Saving changes live...' });

    saveChainRef.current = saveChainRef.current.then(async () => {
      try {
        const uploaded = await uploadEmbeddedImages(contentToSave, (msg) => {
          setSaveState({ status: 'saving', message: msg });
        });
        setSaveState({ status: 'saving', message: 'Publishing live...' });

        let saved;
        try {
          saved = await api('/api/content', {
            method: 'PUT',
            body: { content: uploaded, baseUpdatedAt: latestRef.current.updatedAt, force },
          });
        } catch (err) {
          if (err.status !== 409) throw err;
          // Auto-retry with force so an admin saving from two tabs never gets stuck on a stale draft.
          saved = await api('/api/content', {
            method: 'PUT',
            body: { content: uploaded, baseUpdatedAt: null, force: true },
          });
        }

        const next = { content: withDefaults(saved.content || uploaded), updatedAt: saved.updatedAt };
        latestRef.current = next;
        setPublished(next);
        writeJson(PUBLISHED_CACHE_KEY, next);
        setPendingContent(null);
        setSaveState({ status: 'saved', message: 'Saved live!' });
        savedTimerRef.current = setTimeout(() => {
          setSaveState((prev) => (prev.status === 'saved' ? { status: 'idle', message: '' } : prev));
        }, 3000);
      } catch (err) {
        setPendingContent(contentToSave);
        setSaveState({ status: 'error', message: err.message || 'Could not save changes live.' });
      }
    });

    return saveChainRef.current;
  }, []);

  /** Edit one section and immediately publish it to the live website. */
  const updateSection = useCallback(
    (key, updater) => {
      const currentContent = latestRef.current.content;
      const currentVal = currentContent[key];
      const nextVal = typeof updater === 'function' ? updater(currentVal) : updater;
      const nextContent = { ...currentContent, [key]: nextVal };

      // Update immediately in state & ref for instant UI feedback while saving to server.
      latestRef.current = { ...latestRef.current, content: nextContent };
      setPublished(latestRef.current);
      writeJson(PUBLISHED_CACHE_KEY, latestRef.current);

      persistLive(nextContent);
    },
    [persistLive]
  );

  /** Replace all content (JSON import) and publish it live immediately. */
  const replaceAllData = useCallback(
    (nextState) => {
      const nextContent = withDefaults(nextState);
      latestRef.current = { ...latestRef.current, content: nextContent };
      setPublished(latestRef.current);
      writeJson(PUBLISHED_CACHE_KEY, latestRef.current);
      persistLive(nextContent, { force: true });
    },
    [persistLive]
  );

  const discardDraft = useCallback(() => {
    setPendingContent(null);
    setSaveState({ status: 'idle', message: '' });
    reloadPublished();
  }, [reloadPublished]);

  const publishDraft = useCallback(
    ({ force = true } = {}) => {
      if (!pendingContent) return Promise.resolve();
      return persistLive(pendingContent, { force });
    },
    [pendingContent, persistLive]
  );

  /** Put the live website back to the built-in starter content. */
  const resetLiveToDefaults = useCallback(async () => {
    await api('/api/content', { method: 'DELETE' });
    const next = { content: withDefaults(), updatedAt: null };
    latestRef.current = next;
    setPublished(next);
    writeJson(PUBLISHED_CACHE_KEY, next);
    setPendingContent(null);
    setSaveState({ status: 'idle', message: '' });
  }, []);

  /** Apply a change the server already made to live content (e.g. approving a profile). */
  const applyServerChange = useCallback((fn, updatedAt) => {
    setPublished((prev) => {
      const next = { content: fn(prev.content), updatedAt };
      latestRef.current = next;
      writeJson(PUBLISHED_CACHE_KEY, next);
      return next;
    });
  }, []);

  return (
    <SiteDataContext.Provider
      value={{
        siteData: published.content,
        published,
        hasDraft: Boolean(pendingContent),
        draftSavedLocally: true,
        saveState,
        loadError,
        contentLoaded,
        payments,
        updateSection,
        replaceAllData,
        discardDraft,
        publishDraft,
        resetLiveToDefaults,
        reloadPublished,
        applyServerChange,
      }}
    >
      {children}
    </SiteDataContext.Provider>
  );
}

export function useSiteData() {
  const ctx = useContext(SiteDataContext);
  if (!ctx) {
    throw new Error('useSiteData must be used inside SiteDataProvider');
  }
  return ctx;
}

export { ApiError };
