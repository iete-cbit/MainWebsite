/**
 * Every piece of information has one place in the admin panel. Content saved before that, also in a
 * backup or an earlier version, can have it in two. This moves it to its place, so nothing is lost and
 * nothing can differ. It runs whenever content is read or saved, so doing it twice changes nothing.
 */
import { DEFAULT_SITE_DETAILS } from '../data/siteDefaults.js';
import { eventRange } from './eventSchedule.js';
import { normalizeGroupLinks } from './groupLinks.js';
import { UNTIL_GRADUATION, yearsFromWords } from './plans.js';
import { normalizeStudyYear } from './pricing.js';

/** The single older `whatsappLink` becomes the last of the links. */
function linksHome(item, name) {
  if (!item || item.whatsappLink === undefined) return item;
  const { whatsappLink, ...rest } = item;
  return whatsappLink || rest.groupLinks
    ? { ...rest, groupLinks: normalizeGroupLinks(rest.groupLinks, whatsappLink, name ? `Join ${name} WhatsApp Group` : undefined) }
    : rest;
}

/** Links for everyone after applying (`membership`) and after an order (`vault`). */
function aboutHome(about) {
  const out = { ...about };
  for (const prefix of ['membership', 'vault']) {
    const old = out[`${prefix}WhatsappLink`];
    delete out[`${prefix}WhatsappLink`];
    if (old) out[`${prefix}GroupLinks`] = normalizeGroupLinks(out[`${prefix}GroupLinks`], old);
  }
  delete out.introQuote;
  return out;
}

const VALID_PERK = /^valid (for \d+ years?|until graduation|through graduation)( until graduation)?\.?$/i;

/** How long a plan is valid was typed as a text and again as a perk. */
function planHome(plan) {
  const { duration, badge, ...rest } = linksHome(plan, plan.name);
  if (!rest.year && badge) rest.year = normalizeStudyYear(badge); // the badge said it instead
  if (rest.years !== undefined) return rest;
  const text = String(duration || '');
  const typed = Number(/(\d+)\s*-?\s*years?/i.exec(text)?.[1]);
  const years = typed >= 1 && typed <= 10 ? typed : /graduation|tenure/i.test(text) ? UNTIL_GRADUATION : yearsFromWords(`${plan.id} ${plan.name}`, plan.year);
  const more = text.replace(/\d+\s*-?\s*years?/i, '').replace(/\(?\s*until graduation\s*\)?/i, '').trim();
  const perks = (plan.perks || []).filter((p) => !VALID_PERK.test(String(p).trim()));
  return { ...rest, years, perks: more ? [...perks, more] : perks };
}

const OLD_PICKUP = `FREE Campus Pickup · ${DEFAULT_SITE_DETAILS.desk}`;

/** The desk's name was typed in every product. Without its own line, a product shows the line all of them have. */
function productHome(product, desk) {
  const out = linksHome(product, product.title);
  if (desk !== DEFAULT_SITE_DETAILS.desk) return out;
  const pickup = out.pickup === OLD_PICKUP ? '' : String(out.pickup || '').replaceAll(desk, '{desk}');
  const highlights = (out.highlights || []).map((h) => String(h).replaceAll(`${desk} desk`, '{desk} desk'));
  return { ...out, pickup, highlights };
}

const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));

/** "10:00 AM – 1:30 PM" → ['10:00', '13:30'] */
function timesIn(text) {
  const found = [...String(text || '').matchAll(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)/gi)].map(([, h, m, half]) => {
    const hour = (Number(h) % 12) + (half.toLowerCase() === 'pm' ? 12 : 0);
    return `${String(hour).padStart(2, '0')}:${m || '00'}`;
  });
  return found.length >= 1 && found.length <= 2 ? found : null;
}

/** A date that was typed as a text, such as "24 Feb 2027" or "18–19 Jan 2027", becomes a real one. */
function dateHome(text) {
  const whole = /^\s*\d{1,2}(\s*[–-]\s*\d{1,2})?\s+[a-z]{3,9}\s+\d{4}\s*$/i.test(text);
  const range = whole && eventRange({ eventDateText: text });
  if (!range) return { eventDateText: text };
  return { startDate: range.start, endDate: range.end > range.start ? range.end : '' };
}

/** Fest events had their date and time as texts, their team size twice, and the name of the fest each. */
function festEventHome(event) {
  const { festName: _fest, badge: _badge, teamSize, date, time, ...rest } = linksHome(event, event.title || event.name);
  const out = { ...rest };
  if (date && !isDay(out.startDate) && !out.eventDateText) Object.assign(out, dateHome(date));
  const times = !out.startTime && timesIn(time);
  if (times) [out.startTime, out.endTime = ''] = times;
  else if (time && !out.startTime) out.time = time;
  const sizes = String(teamSize || '').match(/\d+/g);
  if (sizes && !out.maxTeam) [out.minTeam, out.maxTeam] = [Number(sizes[0]), Number(sizes[1] || sizes[0])];
  return out;
}

/** The date, and the seats, team size and mode, were saved once more as one ready-made text each. */
function eventHome(event) {
  const { date, format, ...rest } = linksHome(event, event.title);
  return {
    ...rest,
    ...(date !== undefined && !isDay(rest.startDate) && { date }),
    ...(format !== undefined && !rest.mode && { format }),
  };
}

/** "03 Project Wings" was typed: it is counted when it was right. `count` says how; '' is typed by hand. */
const statHome = (stat, wings) =>
  stat.count === undefined && /project wings/i.test(stat.label || '') && Number(stat.value) === wings ? { ...stat, count: 'wings' } : stat;

const START_TAGLINE = 'INNOVATE.CONNECT.ENGINEER.';
const START_FEST_LINE = 'DHYUTHI · CBIT IETE Fest';

/** Texts that were in two places now have one: the tagline, the name of the Vault, and the line above each fest event. */
function textsHome({ siteText, aboutConfig, dhyuthiEvents }) {
  const { 'about.welcome.tagline': aboutLine, 'home.vault.title': vault, ...out } = siteText || {};
  const move = (key, value) => {
    if (value && out[key] === undefined) out[key] = value;
  };
  move('home.welcome.tagline', [aboutLine, aboutConfig?.introQuote].find((line) => line && line !== START_TAGLINE));
  move('vault.shop.title', vault);
  move('fest.form.line', dhyuthiEvents.map((e) => e?.festName).find((line) => line && line !== START_FEST_LINE));
  return out;
}

export function oneHome(content) {
  const list = (key, change) => (content[key] || []).map((item) => (item && typeof item === 'object' ? change(item) : item));
  const desk = content.siteDetails.desk;
  return {
    ...content,
    siteText: textsHome(content),
    aboutConfig: aboutHome(content.aboutConfig),
    impactStats: list('impactStats', (stat) => statHome(stat, content.projectWings.length)),
    membershipPlans: list('membershipPlans', planHome),
    merchProducts: list('merchProducts', (p) => productHome(p, desk)),
    vaultIds: list('vaultIds', (p) => productHome(p, desk)),
    dhyuthiEvents: list('dhyuthiEvents', festEventHome),
    eventDivisions: list('eventDivisions', (d) => ({ ...d, events: (d.events || []).map(eventHome) })),
  };
}
