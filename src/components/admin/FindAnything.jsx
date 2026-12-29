import React, { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { BLOCK_TYPES } from '../../data/blockTypes';
import { PAGES, SHARED_TEXTS } from '../../data/pageContent';
import { divisionsNow, festEventsNow } from '../../utils/events';
import { planDuration, planPerks } from '../../utils/plans';
import { allAlbums, pageSections } from '../../utils/siteLayout';
import { readField } from '../../utils/siteText';
import { SearchBar } from './AdminUI';

/** All the words inside a value, for searching. */
const wordsOf = (value) => {
  if (typeof value === 'string') return /^(https?:|\/|data:)/.test(value) ? '' : value;
  if (value && typeof value === 'object') return Object.values(value).map(wordsOf).join(' ');
  return '';
};

/** Words that are not on the website itself but that an admin may type: [name, words, place]. */
const SCREENS = [
  ['Menu and footer links', 'menu navigation header footer links dropdown', { tab: 'menu' }],
  ['Name and logo', 'logo brand name title browser google description favicon icon share', { tab: 'site', view: 'name' }],
  ['Contact and social links', 'contact email phone address desk instagram linkedin youtube whatsapp facebook twitter social', { tab: 'site', view: 'contact' }],
  ['Website colours', 'colour color theme blue', { tab: 'site', view: 'colours' }],
  ['Pop-up notice', 'popup pop-up notice message banner', { tab: 'site', view: 'notice' }],
  ['Branches and T-shirt sizes', 'branch branches tshirt t-shirt size form choices', { tab: 'membership', view: 'choices' }],
  ['Accept or reject a membership', 'membership application apply accept reject in process status hq headquarters decision aadhaar photo payment delete remove', { tab: 'members', view: 'in_process' }],
  ['Change the status of a member', 'status change membership application mark as new in process accepted rejected cancelled payment pending paid cash offline desk undo', { tab: 'members', view: 'all' }],
  ['Change the status of an interview', 'status change mark as candidate to schedule scheduled completed did not join no show skipped executive board selected not selected', { tab: 'recruitment' }],
  ['Change the status of an order', 'status change mark as vault merch hand over collected cancelled payment pending paid cash offline desk undo', { tab: 'orders' }],
  ['Change the status of a registration', 'status change mark as fest event team pass confirmed checked in check-in cancelled payment pending paid cash offline desk undo', { tab: 'registrations' }],
  ['Correct the details of a student', 'edit change student details name roll number year of study branch section email phone wrong mistake', { tab: 'members', view: 'all' }],
  ['Students who are here twice', 'duplicate duplicates double same student twice merge records', { tab: 'members', view: 'duplicates' }],
  ['Upload form answers from Excel', 'upload excel sheet spreadsheet google form answers csv xlsx import membership add member by hand offline cash stop receive applications', { tab: 'members' }],
  ['Active members, HQ cards and certificates', 'member id card issued certificate import csv expiry delete remove', { tab: 'active-members' }],
  ['Interviews and Executive Board selection', 'eb recruitment form interview time schedule rearrange swap move change order automatic all minutes email panel head evaluation scorecard shared core committee score marks edit rank seats team position role post skip delete publish results room waiting room moderator admit finish meeting link', { tab: 'recruitment' }],
  ['Interview times: set, rearrange or email', 'interview time schedule unschedule remove cancel rearrange swap move change order automatic all minutes email slot first preference choice team group design technical events pr media', { tab: 'recruitment', view: 'times' }],
  ['Interview room, moderators and scorecards', 'interview room waiting room moderator admit finish meeting link guest alumni invite outsider join ask questions panel head evaluation scorecard marks sign-in link', { tab: 'recruitment', view: 'interviews' }],
  ['Choose the Executive Board and publish results', 'eb executive board rank ranking seats select top team position role publish results vault add member', { tab: 'recruitment', view: 'board' }],
  ['Feedback after events', 'feedback review rating stars survey opinion participants questions answers results certificate after event email', { tab: 'feedback' }],
  ['Core Committee meetings', 'meeting meetings schedule online video call cc core committee reminder email join link share guest invite outsider cancel', { tab: 'meetings' }],
  ['Chat invitations', 'chat student invite invitation email message', { tab: 'chats' }],
  ['Reported chats', 'report spam block pause abuse chat', { tab: 'chats', view: 'reports' }],
  ['Chat rules and ready replies', 'chat limit spam blocked words ready replies questions per day', { tab: 'chats', view: 'rules' }],
  ['QR codes for posters', 'qr code scan poster download print flyer', { tab: 'qr' }],
  ['Undo a change', 'undo history backup restore version', { tab: 'history' }],
];

/** Type a word seen on the website and go to the place where it is edited. */
export default function FindAnything({ setPlace }) {
  const { siteData } = useSiteData();
  const [query, setQuery] = useState('');

  const index = useMemo(() => {
    const out = SCREENS.map(([name, words, place]) => ({ name, words: `${name} ${words}`, place }));
    const add = (name, value, place) => out.push({ name, words: `${name} ${wordsOf(value)}`, place });
    PAGES.forEach((page) => {
      add(`${page.label} page`, '', { tab: 'pages', page: page.id });
      page.sections.forEach((s) =>
        add(
          `${page.label}: ${s.label}`,
          [s.hint, ...s.fields.map((f) => readField(siteData, `${page.id}.${s.id}.${f.key}`))],
          { tab: 'pages', page: page.id, section: s.id, ...s.sameAs }
        )
      );
      pageSections(siteData, page.id).filter((s) => s.block).forEach((s) =>
        add(`${page.label}: ${s.block.title || BLOCK_TYPES[s.block.type]?.label}`, s.block, { tab: 'pages', page: page.id, section: s.id })
      );
    });
    siteData.customPages.forEach((p) => add(`Page: ${p.title}`, p, { tab: 'pages', page: p.id }));
    SHARED_TEXTS.forEach((s) =>
      add(s.label, [s.hint, ...s.fields.map((f) => readField(siteData, `shared.${s.id}.${f.key}`))], { tab: 'pages', view: 'texts', section: s.id })
    );
    allAlbums(siteData).forEach((a) => add(`Album: ${a.title}`, a, { tab: 'albums', item: a.id }));
    divisionsNow(siteData).forEach((d) => d.events.forEach((e) => add(`Event: ${e.title}`, e, { tab: 'events', view: d.slug, item: e.id })));
    festEventsNow(siteData).forEach((e) => add(`Fest event: ${e.title}`, e, { tab: 'dhyuthi', item: e.id }));
    siteData.projectWings.forEach((w) => add(`Wing: ${w.name}`, w, { tab: 'wings', item: w.slug }));
    siteData.directory.forEach((p) => add(`Person: ${p.name}`, p, { tab: 'directory', item: p.id }));
    siteData.membershipPlans.forEach(({ groupLinks, instructions, ...p }) => {
      add(`Plan: ${p.name}`, [p, planDuration(p), planPerks(p)], { tab: 'membership', item: p.id });
      add(`After applying: ${p.name}`, ['links instructions whatsapp group', groupLinks, instructions], { tab: 'membership', view: 'after', item: p.id });
    });
    const products = (list, tab, what) =>
      list.forEach(({ groupLinks, instructions, ...p }) => {
        add(`${what}: ${p.title}`, p, { tab, item: p.id });
        add(`After an order: ${p.title}`, ['links instructions whatsapp group', groupLinks, instructions], { tab, view: 'after', item: p.id });
      });
    products(siteData.merchProducts, 'merch', 'Merch');
    products(siteData.vaultIds, 'vault-ids', 'Vault ID');
    const about = siteData.aboutConfig;
    add('After applying: everyone who applies', ['links instructions whatsapp group', about.membershipGroupLinks, about.membershipInstructions], { tab: 'membership', view: 'after', item: 'everyone' });
    add('After an order: every order', ['links instructions whatsapp group', about.vaultGroupLinks, about.vaultInstructions], { tab: 'merch', view: 'after', item: 'everyone' });
    siteData.announcements.forEach((a) => add(`Announcement: ${a.text}`, a, { tab: 'announcements', item: a.id }));
    return out.map((x) => ({ ...x, words: x.words.toLowerCase() }));
  }, [siteData]);

  const typed = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inName = (x) => typed.every((w) => x.name.toLowerCase().includes(w));
  const found = typed.length
    ? index.filter((x) => typed.every((w) => x.words.includes(w))).sort((a, b) => inName(b) - inName(a))
    : [];

  return (
    <div>
      <SearchBar value={query} onChange={setQuery} placeholder="Or type any words from the website to find where to change them" />
      {typed.length > 0 && (
        <ul className="adm-found">
          {found.slice(0, 8).map((x, i) => (
            <li key={i}>
              <button type="button" onClick={() => setPlace(x.place)}>
                <span>{x.name}</span>
                <ChevronRight aria-hidden="true" />
              </button>
            </li>
          ))}
          {!found.length && <li className="adm-muted">Nothing found. Try fewer words.</li>}
          {found.length > 8 && <li className="adm-muted">{found.length - 8} more. Type another word to narrow it down.</li>}
        </ul>
      )}
    </div>
  );
}
