/** Published website content (what every visitor sees), stored on the server. */
import { INITIAL_CMS_STATE } from '../../src/utils/cmsExport.js';
import { getJSON, StorageNotConfiguredError } from './store.js';

export const CONTENT_KEY = 'site:content';
export const CONTENT_SECTIONS = Object.keys(INITIAL_CMS_STATE);

export function mergeWithDefaults(content = {}) {
  return {
    ...INITIAL_CMS_STATE,
    ...content,
    aboutConfig: {
      ...INITIAL_CMS_STATE.aboutConfig,
      ...(content.aboutConfig || {}),
    },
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
