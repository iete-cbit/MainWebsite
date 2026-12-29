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
  CBIT_BRANCHES,
} from '../data/siteData.js';
import { oneHome } from './oneHome.js';
import { DEFAULT_CHAT_SETTINGS, DEFAULT_NAVIGATION, DEFAULT_SITE_DETAILS, DEFAULT_SITE_NOTICE } from '../data/siteDefaults.js';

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
  siteText: {}, // changed page texts only, see src/data/pageContent.js
  pageLayouts: {}, // per page: { hidden, sections: [{ id, hidden, block }], off: [] }
  customPages: [],
  photoAlbums: [],
  navigation: DEFAULT_NAVIGATION,
  siteDetails: DEFAULT_SITE_DETAILS,
  siteNotice: DEFAULT_SITE_NOTICE,
  chatSettings: DEFAULT_CHAT_SETTINGS,
  formOptions: { branches: CBIT_BRANCHES, tshirtSizes: ['S', 'M', 'L', 'XL', 'XXL'] },
};

/** Section names as shown in Admin → History. */
export const SECTION_LABELS = {
  heroSlides: 'Photo slides',
  impactStats: 'Numbers',
  aboutConfig: 'Welcome text, contact and membership settings',
  membershipPlans: 'Membership plans',
  projectWings: 'Project wings',
  eventDivisions: 'Events',
  festEvents: 'Older fest events',
  merchProducts: 'Vault merch',
  vaultIds: 'Vault IDs',
  directory: 'People',
  facultyBoard: 'Faculty board',
  campusGallery: 'Home photo gallery',
  announcements: 'Announcements',
  dhyuthiEvents: 'Fest events',
  siteText: 'Page texts',
  pageLayouts: 'Page sections',
  customPages: 'Own pages',
  photoAlbums: 'Photo albums',
  navigation: 'Menu and footer',
  siteDetails: 'Site details',
  siteNotice: 'Pop-up notice',
  chatSettings: 'Chat rules',
  formOptions: 'Form choices',
};

/** Fills anything missing from saved content with the starting content, and gives each detail its one place. */
export function mergeWithDefaults(content) {
  const saved = content && typeof content === 'object' ? content : {};
  const whole = Object.fromEntries(
    Object.entries(INITIAL_CMS_STATE).map(([key, start]) => {
      const value = saved[key];
      if (Array.isArray(start)) return [key, Array.isArray(value) ? value : start];
      return [key, { ...start, ...(value && typeof value === 'object' && !Array.isArray(value) ? value : {}) }];
    })
  );
  return oneHome(whole);
}

/** Private post-registration / post-payment fields meant only for confirmed students and admins. */
export const PRIVATE_FEST_FIELDS = ['whatsappLink', 'groupLinks', 'defaultSlot', 'instructions'];
export const PRIVATE_ABOUT_FIELDS = [
  'membershipWhatsappLink',
  'membershipGroupLinks',
  'membershipInstructions',
  'vaultWhatsappLink',
  'vaultGroupLinks',
  'vaultInstructions',
];
/** A listed student's email is only for sending them chat messages. */
export const PRIVATE_PERSON_FIELDS = ['email', 'filledAt'];

/** What visitors may load: no student-only details and nothing an admin has hidden or not finished. */
export function withoutPrivateFestDetails(content) {
  const without = (fields) => (item) =>
    item && typeof item === 'object'
      ? Object.fromEntries(Object.entries(item).filter(([key]) => !fields.includes(key)))
      : item;
  const strip = without(PRIVATE_FEST_FIELDS);
  const aboutConfig =
    content.aboutConfig && typeof content.aboutConfig === 'object'
      ? Object.fromEntries(
          Object.entries(content.aboutConfig).filter(([key]) => !PRIVATE_ABOUT_FIELDS.includes(key))
        )
      : content.aboutConfig;
  return {
    ...content,
    aboutConfig,
    customPages: (content.customPages || []).map((p) => 
      p.hidden ? { id: p.id, slug: p.slug, hidden: true } : { ...p, sections: (p.sections || []).filter((s) => !s.hidden) }
    ),
    photoAlbums: (content.photoAlbums || []).filter((a) => !a.hidden),
    pageLayouts: Object.fromEntries(
      Object.entries(content.pageLayouts || {}).map(([page, layout]) => [
        page,
        { ...layout, sections: (layout.sections || []).filter((s) => !(s.hidden && s.block)) },
      ])
    ),
    siteNotice: content.siteNotice?.on ? content.siteNotice : { on: false },
    directory: (content.directory || []).map(without(PRIVATE_PERSON_FIELDS)),
    chatSettings: without(['blockedWords'])(content.chatSettings),
    festEvents: (content.festEvents || []).map(strip),
    dhyuthiEvents: (content.dhyuthiEvents || []).map(strip),
    membershipPlans: (content.membershipPlans || []).map(strip),
    merchProducts: (content.merchProducts || []).map(strip),
    vaultIds: (content.vaultIds || []).map(strip),
    eventDivisions: (content.eventDivisions || []).map((div) => ({
      ...div,
      events: (div.events || []).map(strip),
    })),
  };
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
