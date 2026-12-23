import {
  HERO_SLIDES,
  IMPACT_STATS,
  ABOUT_CONFIG,
  MEMBERSHIP_PLANS,
  PROJECT_WINGS,
  EVENT_DIVISIONS,
  FEST_EVENTS,
  MERCH_PRODUCTS,
  VAULT_IDS,
  STUDENT_ALUMNI_DIRECTORY,
  FACULTY_BOARD,
  CAMPUS_GALLERY,
  ANNOUNCEMENTS,
  DHYUTHI_EVENTS,
} from '../data/siteData.js';

export const INITIAL_CMS_STATE = {
  heroSlides: HERO_SLIDES,
  impactStats: IMPACT_STATS,
  aboutConfig: ABOUT_CONFIG,
  membershipPlans: MEMBERSHIP_PLANS,
  projectWings: PROJECT_WINGS,
  eventDivisions: EVENT_DIVISIONS,
  festEvents: FEST_EVENTS,
  merchProducts: MERCH_PRODUCTS,
  vaultIds: VAULT_IDS,
  directory: STUDENT_ALUMNI_DIRECTORY,
  facultyBoard: FACULTY_BOARD,
  campusGallery: CAMPUS_GALLERY,
  announcements: ANNOUNCEMENTS,
  dhyuthiEvents: DHYUTHI_EVENTS,
};

/** Fest event fields meant only for registered students (shown in their portal) and admins. */
export const PRIVATE_FEST_FIELDS = ['whatsappLink', 'defaultSlot', 'instructions'];

export function withoutPrivateFestDetails(content) {
  const strip = (evt) =>
    Object.fromEntries(Object.entries(evt).filter(([key]) => !PRIVATE_FEST_FIELDS.includes(key)));
  return {
    ...content,
    festEvents: (content.festEvents || []).map(strip),
    dhyuthiEvents: (content.dhyuthiEvents || []).map(strip),
  };
}

/**
 * Generates a ready-to-commit `src/data/siteData.js` module string from the current CMS state
 * so coordinators can permanently publish changes made in the Admin Panel without hand-editing code.
 * That file ships to every visitor, so student-only fest details are left out.
 */
export function generateSiteDataModule(fullState) {
  const state = withoutPrivateFestDetails(fullState);
  const serialize = (val) => JSON.stringify(val, null, 2);
  return `// Exported from CBIT IETE Admin Panel on ${new Date().toLocaleString('en-IN')}

export const HERO_SLIDES = ${serialize(state.heroSlides)};

export const IMPACT_STATS = ${serialize(state.impactStats)};

export const ABOUT_CONFIG = ${serialize(state.aboutConfig)};

export const MEMBERSHIP_PLANS = ${serialize(state.membershipPlans)};

export const PROJECT_WINGS = ${serialize(state.projectWings)};

export const EVENT_DIVISIONS = ${serialize(state.eventDivisions)};

export const FEST_EVENTS = ${serialize(state.festEvents)};

export const MERCH_PRODUCTS = ${serialize(state.merchProducts)};

export const VAULT_IDS = ${serialize(state.vaultIds)};

export const STUDENT_ALUMNI_DIRECTORY = ${serialize(state.directory)};

export const FACULTY_BOARD = ${serialize(state.facultyBoard)};

export const CAMPUS_GALLERY = ${serialize(state.campusGallery)};

export const ANNOUNCEMENTS = ${serialize(state.announcements)};

export const DHYUTHI_EVENTS = ${serialize(state.dhyuthiEvents)};
`;
}

export function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
