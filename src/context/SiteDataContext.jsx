import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { INITIAL_CMS_STATE } from '../utils/cmsExport';
import { api, ApiError } from '../utils/api';

/**
 * Website content comes from the server (/api/content), so every visitor sees the same thing.
 *
 * Admin edits go into a *draft* kept in the admin's own browser. The draft is shown only in
 * that browser (as a preview) until the admin presses "Publish", which uploads any new photos
 * and saves the content on the server for everyone.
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
    return false; // quota exceeded (large photos) – the draft still lives in memory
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
  const [draft, setDraft] = useState(() => {
    const saved = readJson(DRAFT_KEY);
    return saved?.content ? { content: withDefaults(saved.content), base: saved.base ?? null } : null;
  });
  const [draftSavedLocally, setDraftSavedLocally] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [contentLoaded, setContentLoaded] = useState(false); // true once the server has answered
  const [payments, setPayments] = useState(null); // 'live' | 'simulator' | 'disabled', null until loaded

  const reloadPublished = useCallback(async () => {
    try {
      const data = await api('/api/content');
      const next = { content: withDefaults(data.content), updatedAt: data.updatedAt || null };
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
    localStorage.removeItem(LEGACY_KEY);
    reloadPublished();
  }, [reloadPublished]);

  useEffect(() => {
    setDraftSavedLocally(writeJson(DRAFT_KEY, draft));
  }, [draft]);

  const siteData = draft ? draft.content : published.content;

  /** Edit one section of the content (creates a draft on first edit). */
  const updateSection = (key, updater) => {
    setDraft((prev) => {
      const base = prev || { content: published.content, base: published.updatedAt };
      const current = base.content[key];
      return {
        ...base,
        content: { ...base.content, [key]: typeof updater === 'function' ? updater(current) : updater },
      };
    });
  };

  /** Replace everything (JSON import) – goes into the draft, not live. */
  const replaceAllData = (nextState) => {
    setDraft({ content: withDefaults(nextState), base: published.updatedAt });
  };

  const discardDraft = () => setDraft(null);

  /** Publish the draft for every visitor. Throws ApiError (status 409 = someone else published). */
  const publishDraft = async ({ force = false, onProgress } = {}) => {
    if (!draft) return;
    const content = await uploadEmbeddedImages(draft.content, onProgress);
    onProgress?.('Publishing...');
    const saved = await api('/api/content', {
      method: 'PUT',
      body: { content, baseUpdatedAt: draft.base, force },
    });
    const next = { content: withDefaults(saved.content || content), updatedAt: saved.updatedAt };
    setPublished(next);
    writeJson(PUBLISHED_CACHE_KEY, next);
    setDraft(null);
  };

  /** Put the live website back to the built-in starter content. */
  const resetLiveToDefaults = async () => {
    await api('/api/content', { method: 'DELETE' });
    const next = { content: withDefaults(), updatedAt: null };
    setPublished(next);
    writeJson(PUBLISHED_CACHE_KEY, next);
    setDraft(null);
  };

  /** Apply a change the server already made to live content (e.g. approving a profile). */
  const applyServerChange = (fn, updatedAt) => {
    setPublished((prev) => {
      const next = { content: fn(prev.content), updatedAt };
      writeJson(PUBLISHED_CACHE_KEY, next);
      return next;
    });
    setDraft((prev) => (prev ? { content: fn(prev.content), base: updatedAt } : prev));
  };

  return (
    <SiteDataContext.Provider
      value={{
        siteData,
        published,
        hasDraft: Boolean(draft),
        draftSavedLocally,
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
