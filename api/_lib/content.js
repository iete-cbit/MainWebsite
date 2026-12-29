/** Published website content (what every visitor sees), stored on the server, with its history. */
import {
  INITIAL_CMS_STATE,
  PRIVATE_FEST_FIELDS,
  PRIVATE_ABOUT_FIELDS,
  PRIVATE_PERSON_FIELDS,
  SECTION_LABELS,
  mergeWithDefaults,
} from '../../src/utils/cmsExport.js';
import { del, getJSON, setJSON, StorageNotConfiguredError } from './store.js';
import { httpError } from './http.js';

export { mergeWithDefaults };
export const CONTENT_KEY = 'site:content';
export const CONTENT_SECTIONS = Object.keys(INITIAL_CMS_STATE);

const HISTORY_KEY = 'site:history';
const KEEP_VERSIONS = 40;
const versionKey = (id) => `site:version:${id}`;

const MAX_CONTENT_BYTES = 3.5 * 1024 * 1024;

/** Saves run one after another, so two admins saving at the same moment cannot undo each other. */
let queue = Promise.resolve();
function oneAtATime(job) {
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
}

function checkContent(content) {
  const unknown = Object.keys(content).filter((k) => !CONTENT_SECTIONS.includes(k));
  if (unknown.length) throw httpError(400, `Unknown content sections: ${unknown.join(', ')}`);
  for (const [key, value] of Object.entries(content)) {
    const list = Array.isArray(INITIAL_CMS_STATE[key]);
    if (list ? !Array.isArray(value) : !value || typeof value !== 'object' || Array.isArray(value)) {
      throw httpError(400, `${SECTION_LABELS[key]}: this content is damaged and was not saved.`);
    }
  }
  const text = JSON.stringify(content);
  if (text.includes('data:image/')) {
    throw httpError(400, 'Images must be uploaded before publishing (found an embedded image).');
  }
  if (Buffer.byteLength(text) > MAX_CONTENT_BYTES) {
    throw httpError(413, 'Website content is too large to publish. Remove some items or images.');
  }
}

/** Writes the new content, and keeps a copy of it for Admin → History. */
async function store(current, content, keys, entry) {
  // Two saves in the same millisecond still need different ids
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(current?.updatedAt || 0) + 1)).toISOString();
  const changed = { ...current?.changed, ...Object.fromEntries(keys.map((k) => [k, updatedAt])) };
  await setJSON(CONTENT_KEY, { content, updatedAt, changed });
  recent = null;
  recent = { content, at: Date.now() };

  try {
    const history = await getHistory();
    // Content saved before history existed gets a version too, so the first change can be undone
    if (current && !history.some((v) => v.id === current.updatedAt)) {
      await setJSON(versionKey(current.updatedAt), current.content);
      history.unshift({ id: current.updatedAt, what: 'Website before the next change' });
    }
    await setJSON(versionKey(updatedAt), content);
    // Many people saving the same kind of change share one entry, so they do not push the admin's changes out
    const dropped = entry.group && history[0]?.group === entry.group ? [history.shift()] : [];
    history.unshift({ id: updatedAt, ...entry });
    dropped.push(...history.splice(KEEP_VERSIONS));
    await setJSON(HISTORY_KEY, history);
    await Promise.all(dropped.map((v) => del(versionKey(v.id))));
  } catch (err) {
    // The change itself is saved; only its history entry is missing
    console.error('[content history]', err);
  }
  return { content, updatedAt };
}

/**
 * Changes some sections and leaves the rest as they are on the live website.
 * `changes`: { section: newValue | (currentValue) => newValue }.
 * With `base` (when the admin's copy was loaded), a section someone else changed since then is
 * refused with a 409 so their work is not lost.
 */
export function saveSections(changes, { base, what, group } = {}) {
  return oneAtATime(async () => {
    const keys = Object.keys(changes);
    const current = await getJSON(CONTENT_KEY);
    const live = mergeWithDefaults(current?.content);
    if (base !== undefined && keys.some((k) => (current?.changed?.[k] || '') > (base || ''))) {
      throw httpError(409, 'Someone else changed this part of the website a moment ago.');
    }
    const next = { ...live };
    for (const key of keys) {
      next[key] = typeof changes[key] === 'function' ? changes[key](live[key]) : changes[key];
    }
    checkContent(next);
    return store(
      current,
      keepPrivateFestDetails(mergeWithDefaults(next), live),
      keys,
      { what: what || keys.map((k) => SECTION_LABELS[k]).join(', '), ...(group && { group }) }
    );
  });
}

/** Loads a backup. Sections an older backup does not have yet stay as they are. */
export function replaceContent(content, what) {
  return oneAtATime(async () => {
    checkContent(content);
    const current = await getJSON(CONTENT_KEY);
    const next = keepPrivateFestDetails(
      mergeWithDefaults({ ...current?.content, ...content }),
      mergeWithDefaults(current?.content)
    );
    return store(current, next, CONTENT_SECTIONS, { what });
  });
}

export async function getHistory() {
  return (await getJSON(HISTORY_KEY)) || [];
}

/** Puts an earlier version back on the live website. The current one stays in the history. */
export function restoreVersion(id) {
  return oneAtATime(async () => {
    const version = (await getHistory()).find((v) => v.id === id);
    const content = version && (await getJSON(versionKey(version.id)));
    if (!content) throw httpError(404, 'That version is no longer kept. Please choose a newer one.');
    const current = await getJSON(CONTENT_KEY);
    return store(current, mergeWithDefaults(content), CONTENT_SECTIONS, {
      what: 'Went back to an earlier version',
      from: id,
    });
  });
}

/**
 * Visitors are sent fest events without their student-only fields. If an event comes back from the
 * admin panel with such a field missing (not just blank), keep the saved value instead of losing it.
 */
export function keepPrivateFestDetails(content, saved) {
  const mergePrivate = (list = [], beforeList = [], fields = PRIVATE_FEST_FIELDS) => {
    const savedItems = new Map((beforeList || []).map((e) => [e.id, e]));
    return (list || []).map((item) => {
      const before = savedItems.get(item.id) || {};
      const kept = fields.filter((f) => item[f] === undefined && before[f] !== undefined);
      return kept.length ? { ...item, ...Object.fromEntries(kept.map((f) => [f, before[f]])) } : item;
    });
  };
  const savedAbout = saved?.aboutConfig || {};
  const nextAbout = { ...(content.aboutConfig || {}) };
  for (const f of PRIVATE_ABOUT_FIELDS) {
    if (nextAbout[f] === undefined && savedAbout[f] !== undefined) nextAbout[f] = savedAbout[f];
  }
  const savedDivs = new Map((saved?.eventDivisions || []).map((d) => [d.slug, d]));
  return {
    ...content,
    aboutConfig: nextAbout,
    festEvents: mergePrivate(content.festEvents, saved?.festEvents),
    dhyuthiEvents: mergePrivate(content.dhyuthiEvents, saved?.dhyuthiEvents),
    membershipPlans: mergePrivate(content.membershipPlans, saved?.membershipPlans),
    merchProducts: mergePrivate(content.merchProducts, saved?.merchProducts),
    vaultIds: mergePrivate(content.vaultIds, saved?.vaultIds),
    directory: mergePrivate(content.directory, saved?.directory, PRIVATE_PERSON_FIELDS),
    eventDivisions: (content.eventDivisions || []).map((div) => ({
      ...div,
      events: mergePrivate(div.events, savedDivs.get(div.slug)?.events),
    })),
  };
}

let recent = null;

/** The published content, at most a minute old. For requests that come every few seconds. */
export async function getRecentContent() {
  if (!recent || Date.now() - recent.at > 60 * 1000) recent = { content: (await getPublished()).content, at: Date.now() };
  return recent.content;
}

/** Returns the published content, falling back to the built-in defaults. */
export async function getPublished() {
  try {
    const stored = await getJSON(CONTENT_KEY);
    return {
      content: mergeWithDefaults(stored?.content),
      updatedAt: stored?.updatedAt || null,
    };
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) {
      return { content: mergeWithDefaults(), updatedAt: null };
    }
    throw err;
  }
}
