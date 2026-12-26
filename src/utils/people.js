/** What people in Admin → People fill in about themselves. Used by the server and the pages. */

/** Their name, group, post and email stay with the admin: the post decides who may evaluate interviews. */
const ASKED = [
  ['photo', 'photo'],
  ['batch', 'batch'],
  ['linkedin', 'LinkedIn'],
  ['instagram', 'Instagram'],
  ['topics', 'topics students can ask about'],
  ['bio', 'short bio'],
];

/** The details that are still empty, as words. */
export const missingDetails = (person) =>
  ASKED.filter(([key]) => !(Array.isArray(person?.[key]) ? person[key].length : String(person?.[key] || '').trim())).map(([, label]) => label);

/** What a dashboard needs to know. Someone who saved once is not asked again, even if they left something empty. */
export const detailsStatus = (person) =>
  person ? { title: person.title || '', missing: missingDetails(person), filledAt: person.filledAt || '', ask: !person.filledAt && missingDetails(person).length > 0 } : null;

export const AREAS = ['VLSI & Silicon', 'Embedded & IoT', 'RF & Telecom', 'Higher Studies / MS / GATE'];

/** Every area to choose from: the usual ones and those somebody already has. */
export const areasIn = (directory) => [...new Set([...AREAS, ...directory.map((p) => p.wing)].filter(Boolean))];
