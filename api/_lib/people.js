/**
 * People in Admin → People fill in their own details after signing in, so the admin only has to add
 * their name, post and email.
 *
 * Who they are comes from the email they proved they own, never from the request. Only the details
 * below can be changed. Changes are on the website at once, and the admin can edit or undo them.
 */
import { clean, httpError } from './http.js';
import { getPublished, saveSections } from './content.js';
import { saveImage } from './images.js';
import { signedInPerson } from './panel.js';
import { incrWithTtl } from './store.js';
import { areasIn } from '../../src/utils/people.js';

const view = (p, content) => ({
  person: {
    name: p.name, title: p.title || '', group: p.roleType || '', email: p.email,
    photo: p.photo || '', batch: p.batch || '', org: p.org || '', wing: p.wing || '',
    linkedin: p.linkedin || '', instagram: p.instagram || '', topics: (p.topics || []).join(', '), bio: p.bio || '',
    filledAt: p.filledAt || '',
  },
  areas: areasIn(content.directory),
});

/** Accepts a full link, a link without https://, or just the name in the link. */
function profileLink(value, { site, name, path }) {
  const text = clean(value, 200);
  if (!text) return '';
  const typed = /^@?[\w.-]+$/.test(text) && !text.toLowerCase().includes(site) ? `https://www.${site}/${path}${text.replace(/^@/, '')}` : text;
  let url = null;
  try {
    url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    // not a link
  }
  const host = url?.hostname.toLowerCase() || '';
  if ((host !== site && !host.endsWith(`.${site}`)) || url.pathname.length < 2) throw httpError(400, `Paste the link to your ${name} profile, or leave it empty.`);
  url.protocol = 'https:';
  return url.href;
}

export async function myDetails(req) {
  const { person, signedIn } = await signedInPerson(req);
  if (!person) return { signedIn, person: null };
  const { content } = await getPublished();
  const me = content.directory.find((p) => p.id === person.id);
  return me ? { signedIn, ...view(me, content) } : { signedIn, person: null };
}

export async function saveMyDetails(req, body) {
  const { person, signedIn } = await signedInPerson(req);
  if (!person) throw httpError(signedIn ? 403 : 401, signedIn ? 'Your email is not in the People list of the website.' : 'Please sign in first.');
  if ((await incrWithTtl(`person-details:${person.id}`, 60 * 60)) > 20) throw httpError(429, 'You saved many times. Please try again in an hour.');

  const details = {
    batch: clean(body.batch, 60),
    org: clean(body.org, 80),
    wing: clean(body.wing, 60),
    linkedin: profileLink(body.linkedin, { site: 'linkedin.com', name: 'LinkedIn', path: 'in/' }),
    instagram: profileLink(body.instagram, { site: 'instagram.com', name: 'Instagram', path: '' }),
    topics: [...new Set(clean(body.topics, 600).split(',').map((t) => t.trim().slice(0, 50)).filter(Boolean))].slice(0, 10),
    bio: clean(body.bio, 600),
    filledAt: new Date().toISOString(),
  };
  if (body.newPhoto) {
    if (!/^data:image\/(jpeg|png|webp);base64,(\/9j\/|iVBORw0KGgo|UklGR)/.test(String(body.newPhoto))) throw httpError(400, 'Choose a JPG, PNG or WebP photo.');
    details.photo = (await saveImage(body.newPhoto)).url;
  } else if (body.removePhoto) details.photo = '';

  const { content } = await saveSections(
    { directory: (list) => list.map((p) => (p.id === person.id ? { ...p, ...details } : p)) },
    { what: 'People filled in their own details', group: 'own-details' }
  );
  return { signedIn, ...view(content.directory.find((p) => p.id === person.id), content) };
}
