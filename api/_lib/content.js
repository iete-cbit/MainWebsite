/** Published website content (what every visitor sees), stored on the server. */
import { INITIAL_CMS_STATE, PRIVATE_FEST_FIELDS, PRIVATE_ABOUT_FIELDS } from '../../src/utils/cmsExport.js';
import { getJSON, StorageNotConfiguredError } from './store.js';

export const CONTENT_KEY = 'site:content';
export const CONTENT_SECTIONS = Object.keys(INITIAL_CMS_STATE);

export function mergeWithDefaults(content = {}) {
  return {
    ...INITIAL_CMS_STATE,
    ...content,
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

/**
 * Visitors are sent fest events without their student-only fields. If an event comes back from the
 * admin panel with such a field missing (not just blank), keep the saved value instead of losing it.
 */
export function keepPrivateFestDetails(content, saved) {
  const mergePrivate = (list = [], beforeList = []) => {
    const savedItems = new Map((beforeList || []).map((e) => [e.id, e]));
    return (list || []).map((item) => {
      const before = savedItems.get(item.id) || {};
      const kept = PRIVATE_FEST_FIELDS.filter((f) => item[f] === undefined && before[f] !== undefined);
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
    eventDivisions: (content.eventDivisions || []).map((div) => ({
      ...div,
      events: mergePrivate(div.events, savedDivs.get(div.slug)?.events),
    })),
  };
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
