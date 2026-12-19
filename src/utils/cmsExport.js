import {
  HERO_SLIDES,
  IMPACT_STATS,
  MEMBERSHIP_PLANS,
  PROJECT_WINGS,
  EVENT_DIVISIONS,
  FEST_EVENTS,
  MERCH_PRODUCTS,
  STUDENT_ALUMNI_DIRECTORY,
  FACULTY_BOARD,
  CAMPUS_GALLERY,
} from '../data/siteData.js';

export const DEFAULT_ABOUT_CONFIG = {
  chapterTitle: 'About the IETE Student Forum at CBIT Hyderabad',
  chapterSubtitle:
    'Operating under the Department of Electronics and Communication Engineering (ECE) at Chaitanya Bharathi Institute of Technology, Gandipet, Hyderabad.',
  mottoSanskrit: 'सह वीर्यं करवावहै',
  mottoEnglish: 'Let us work together with vigor',
  email: 'cbitietestudentforum@gmail.com',
  address:
    'Department of ECE, Chaitanya Bharathi Institute of Technology (CBIT), Gandipet, Hyderabad, Telangana – 500075',
  highlights: [
    'Hands-on PCB Design workshops (including OUCE collaborations)',
    'Guest lectures by telecom, VLSI & semiconductor industry experts',
    'Aavishkar hardware/software prototyping and IETE Students’ Day events',
    'Career guidance seminars for core placements, GATE & MS pathways',
  ],
};

export const INITIAL_CMS_STATE = {
  heroSlides: HERO_SLIDES,
  impactStats: IMPACT_STATS,
  aboutConfig: DEFAULT_ABOUT_CONFIG,
  membershipPlans: MEMBERSHIP_PLANS,
  projectWings: PROJECT_WINGS,
  eventDivisions: EVENT_DIVISIONS,
  festEvents: FEST_EVENTS,
  merchProducts: MERCH_PRODUCTS,
  directory: STUDENT_ALUMNI_DIRECTORY,
  facultyBoard: FACULTY_BOARD,
  campusGallery: CAMPUS_GALLERY,
};

/**
 * Generates a ready-to-commit `src/data/siteData.js` module string from the current CMS state
 * so coordinators can permanently publish changes made in the Admin Panel without hand-editing code.
 */
export function generateSiteDataModule(state) {
  const serialize = (val) => JSON.stringify(val, null, 2);
  return `// Exported from CBIT IETE Admin Panel on ${new Date().toLocaleString('en-IN')}

export const HERO_SLIDES = ${serialize(state.heroSlides)};

export const IMPACT_STATS = ${serialize(state.impactStats)};

export const MEMBERSHIP_PLANS = ${serialize(state.membershipPlans)};

export const PROJECT_WINGS = ${serialize(state.projectWings)};

export const EVENT_DIVISIONS = ${serialize(state.eventDivisions)};

export const FEST_EVENTS = ${serialize(state.festEvents)};

export const MERCH_PRODUCTS = ${serialize(state.merchProducts)};

export const STUDENT_ALUMNI_DIRECTORY = ${serialize(state.directory)};

export const FACULTY_BOARD = ${serialize(state.facultyBoard)};

export const CAMPUS_GALLERY = ${serialize(state.campusGallery)};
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
