/** Which pages, sections and links the website shows. Used by the website, admin panel and server. */
import { PAGES } from '../data/pageContent.js';
import { findEvent, idsOf } from './events.js';
import { makeText } from './siteText.js';

/** Addresses the website itself uses, so an admin's own page cannot take them. */
export const RESERVED_ADDRESSES = new Set([
  'about', 'admin', 'api', 'assets', 'chat-with-a-student', 'chats', 'e', 'eb-recruitment', 'events', 'feedback', 'fest-registrations', 'gallery',
  'healthz', 'images', 'interview', 'login', 'meetings', 'member-login', 'membership', 'merch', 'my-details', 'my-membership', 'next-steps',
  'portal', 'projects', 'student-login', 'team-head', 'vault',
]);

export const toSlug = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

/** Adds -2, -3 … until the address is free. */
export function uniqueSlug(value, taken, fallback) {
  const base = toSlug(value) || fallback;
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

export const findPage = (id) => PAGES.find((p) => p.id === id);

/**
 * The sections of a page in the order they are shown:
 * { id, hidden, section } for the website's own sections, { id, hidden, block } for added ones.
 */
export function pageSections(content, pageId) {
  const builtIn = (findPage(pageId)?.sections || []).filter((s) => !s.fixed);
  const known = new Map(builtIn.map((s) => [s.id, s]));
  const saved = content.pageLayouts?.[pageId]?.sections;
  const out = (Array.isArray(saved) ? saved : [])
    .filter((x) => x && (x.block || known.has(x.id)))
    .map((x) => (x.block ? x : { id: x.id, hidden: Boolean(x.hidden), section: known.get(x.id) }));
  // A section not in the saved order yet goes after the one it normally follows
  builtIn.forEach((section, i) => {
    if (out.some((x) => x.id === section.id)) return;
    const before = builtIn[i - 1];
    out.splice(before ? out.findIndex((x) => x.id === before.id) + 1 : 0, 0, { id: section.id, hidden: false, section });
  });
  const top = (x) => Boolean(x.section?.pinned);
  return [...out.filter(top), ...out.filter((x) => !top(x))];
}

export const isPageHidden = (content, pageId) => Boolean(content.pageLayouts?.[pageId]?.hidden);

/** For parts outside the normal order, such as the opening logo screen. */
export const isPartOff = (content, pageId, partId) =>
  (content.pageLayouts?.[pageId]?.off || []).includes(partId);

/** Every photo album. An album of an event has its date, and its name unless the album has its own. */
export const allAlbums = (content) =>
  (content.photoAlbums || []).filter(Boolean).map((album) => {
    const event = findEvent(content, album.event)?.event;
    return event ? { ...album, title: album.title || event.title || event.name, date: event.startDate || album.date } : album;
  });

export const visibleAlbums = (content) => allAlbums(content).filter((a) => !a.hidden && (a.photos || []).length > 0);

export function albumsForEvent(content, eventId) {
  const ids = idsOf(content, eventId);
  return ids.length ? visibleAlbums(content).filter((a) => ids.includes(a.event)) : [];
}

export const findCustomPage = (content, pathname) => {
  const slug = String(pathname || '').replace(/^\/+|\/+$/g, '');
  return (content.customPages || []).find((p) => p.slug === slug);
};

/**
 * Short address of an event, used in QR codes. It finds the event by its id, so a printed poster
 * keeps working after the event is renamed or moved to another event type.
 */
export const eventAddress = (id) => `/e/${encodeURIComponent(id)}`;

/** { event, path } with the page an event is shown on now, or null. */
export function eventById(content, id) {
  const found = findEvent(content, id);
  if (!found) return null;
  const page = found.isFest ? '/fest-registrations' : `/events/${found.divisionSlug}`;
  return { event: found.event, path: `${page}?event=${encodeURIComponent(id)}` };
}

/** The website page an address belongs to, e.g. /projects/vlsi -> projects. */
export function pageForPath(pathname) {
  const path = String(pathname || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return PAGES.find((p) => (p.path === '/' ? path === '/' : path === p.path || path.startsWith(`${p.path}/`)));
}

/** False for links to a page that is hidden, deleted or still empty, so menus never lead nowhere. */
export function isLinkShown(content, to) {
  const link = String(to || '');
  if (!link.startsWith('/')) return Boolean(link);
  const page = pageForPath(link);
  if (page) {
    if (isPageHidden(content, page.id)) return false;
    return page.id !== 'gallery' || visibleAlbums(content).length > 0;
  }
  const slug = link.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  if (RESERVED_ADDRESSES.has(slug.split('/')[0])) return true;
  const own = findCustomPage(content, slug);
  return Boolean(own && !own.hidden);
}

/** Browser title and description for an address; the server uses it for link previews too. */
export function pageMeta(content, pathname) {
  const details = content.siteDetails;
  const meta = { title: details.browserTitle, text: details.browserText, image: details.shareImage || details.logo };
  const withName = (name) => (name ? `${name} | ${details.brandName}` : details.browserTitle);
  const path = String(pathname || '/').replace(/\/+$/, '') || '/';
  if (path === '/') return meta;

  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'gallery' && parts[1]) {
    const album = visibleAlbums(content).find((a) => a.slug === parts[1]);
    if (album) {
      return { title: withName(album.title), text: album.text || meta.text, image: album.photos[0].image || meta.image };
    }
  }
  if (parts[0] === 'projects' && parts[1]) {
    const wing = content.projectWings.find((w) => w.slug === parts[1]);
    if (wing) return { title: withName(wing.name), text: wing.tagline || meta.text, image: wing.image || meta.image };
  }
  if (parts[0] === 'events' && parts[1]) {
    const division = content.eventDivisions.find((d) => d.slug === parts[1]);
    if (division) {
      return { title: withName(division.name), text: division.tagline || meta.text, image: division.heroImage || meta.image };
    }
  }
  if (parts[0] === 'e' && parts[1]) {
    const event = eventById(content, parts[1])?.event;
    if (event) {
      return { title: withName(event.title), text: event.summary || event.description || meta.text, image: event.images?.[0] || meta.image };
    }
  }
  if (parts[0] === 'feedback') {
    let id = parts[1] || '';
    try {
      id = decodeURIComponent(id);
    } catch {
      // not one of ours
    }
    const name = eventById(content, id)?.event.title;
    return { ...meta, title: withName(name ? `Feedback: ${name}` : 'Feedback'), text: name ? `How was ${name}? Tell us in a minute.` : meta.text };
  }
  if (parts[0] === 'interview') return { ...meta, title: withName('Interview') };
  if (parts[0] === 'eb-recruitment') return { ...meta, title: withName('Executive Board recruitment') };
  if (parts[0] === 'my-details') return { ...meta, title: withName('My details') };
  if (parts[0] === 'meetings') return { ...meta, title: withName('Meetings') };
  if (parts[0] === 'team-head') return { ...meta, title: withName('Team Head Dashboard') };
  if (parts[0] === 'chats') return { ...meta, title: withName(makeText(content)('chat.tab.mine')) };
  const page = pageForPath(path);
  if (page) return { ...meta, title: withName(page.id === 'about' ? page.label : makeText(content)(`${page.id}.${page.id === 'vault' ? 'shop' : 'top'}.title`)) };
  const own = findCustomPage(content, path);
  if (own && !own.hidden) return { title: withName(own.title), text: own.intro || meta.text, image: own.image || meta.image };
  return meta;
}
