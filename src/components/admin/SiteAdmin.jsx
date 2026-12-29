import React, { useEffect, useState } from 'react';
import { Copy, Download, History, Loader2, Trash2, Upload } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { downloadTextFile } from '../../utils/cmsExport';
import { api } from '../../utils/api';
import { uploadPhotos } from '../../utils/imageFiles';
import { isNoticeLive } from '../SiteNotice';
import ContentForm from './ContentForm';
import { usePhotoLibrary } from './PhotoLibrary';
import { newId } from './SchemaForm';
import { Badge, Button, FileButton, PageHeader, Tabs } from './AdminUI';
import { Arranged } from './ListTools';
import { historyFields } from './listFields';

/* ------------------------------------------------------------------ Menu and footer */

const LINK_FIELDS = [
  { key: 'label', label: 'Words', type: 'text', required: true, maxLength: 60 },
  { key: 'to', label: 'Opens', type: 'link', required: true },
];
const LIST_KINDS = [
  ['wings', 'All project wings (updated by itself)'],
  ['divisions', 'All event types (updated by itself)'],
  ['links', 'My own list of links'],
];
const OWN_LINKS = { key: 'links', label: 'Links', type: 'items', one: 'link', fields: LINK_FIELDS, showIf: (v) => v.dropdown === 'links' };

const MENU_TABS = {
  menu: {
    label: 'Main menu',
    section: {
      hint: 'Links that do not fit on a smaller screen move into "More" by themselves. A link to a hidden page is left out.',
      fields: [
        {
          key: 'menu', at: 'navigation.menu', label: 'Menu links', type: 'items', one: 'link', min: 1, max: 14,
          fields: [
            ...LINK_FIELDS,
            { key: 'dropdown', label: 'List that opens under it', type: 'select', wide: true, value: '', options: [['', 'No list'], ...LIST_KINDS] },
            {
              key: 'allLabel', label: 'Last line of the list (optional)', type: 'text', wide: true,
              showIf: (v) => ['wings', 'divisions'].includes(v.dropdown),
            },
            OWN_LINKS,
          ],
        },
      ],
    },
  },
  footer: {
    label: 'Footer',
    section: {
      hint: 'The columns of links at the bottom of every page.',
      manage: ['pages', 'Edit the other footer texts'],
      fields: [
        {
          key: 'footer', at: 'navigation.footer', label: 'Columns', type: 'items', one: 'column', max: 4,
          fields: [
            { key: 'title', label: 'Heading', type: 'text', required: true },
            { key: 'dropdown', label: 'What it lists', type: 'select', value: 'links', options: LIST_KINDS },
            OWN_LINKS,
          ],
        },
      ],
    },
  },
  top: {
    label: 'Top line',
    section: {
      hint: 'Small links in the dark line above the menu.',
      fields: [{ key: 'top', at: 'navigation.top', label: 'Links', type: 'items', one: 'link', max: 4, fields: LINK_FIELDS }],
    },
  },
};

const tabList = (tabs) => Object.entries(tabs).map(([id, t]) => ({ id, label: t.label }));

/** Tabs with one always-open form each. */
function SettingsTabs({ tab, tabs, place, setPlace, label, ...form }) {
  const id = tabs[place.view] ? place.view : Object.keys(tabs)[0];
  const { label: title, section, change } = tabs[id];
  return (
    <>
      <Tabs label={label} value={id} onChange={(view) => setPlace({ tab, view }, true)} items={tabList(tabs)} />
      <ContentForm key={id} title={title} section={section} setPlace={setPlace} alsoChange={change} {...form} />
    </>
  );
}

export function MenuAdmin({ place, setPlace }) {
  return (
    <>
      <PageHeader title="Menu and footer" text="Add, rename, reorder or remove the links at the top and bottom of the website." />
      <SettingsTabs tab="menu" tabs={MENU_TABS} place={place} setPlace={setPlace} label="Part of the website" />
    </>
  );
}

/* ------------------------------------------------------------------ Site details */

const at = (key, label, type = 'text', more = {}) => ({ key, label, type, at: key, ...more });

const DETAIL_TABS = {
  name: {
    label: 'Name and logo',
    section: {
      fields: [
        at('siteDetails.logo', 'Logo', 'image', { note: 'Used in the menu, the opening screen, the footer and the browser tab.' }),
        at('siteDetails.brandName', 'Name in the menu', 'text', { required: true, maxLength: 40 }),
        at('siteDetails.brandLine', 'Small line under it', 'text', { maxLength: 60 }),
        at('siteDetails.browserTitle', 'Title in the browser tab and Google', 'text', { required: true, wide: true, maxLength: 80 }),
        at('siteDetails.browserText', 'Description in Google and shared links', 'textarea', { maxLength: 200 }),
        at('siteDetails.shareImage', 'Photo shown when the website is shared (WhatsApp, LinkedIn)', 'image', { note: 'Left empty, the logo is used.' }),
      ],
    },
  },
  contact: {
    label: 'Contact and social',
    section: {
      hint: 'Anything left empty is not shown.',
      fields: [
        at('aboutConfig.email', 'Email'),
        at('siteDetails.phone', 'Phone'),
        at('aboutConfig.address', 'Address', 'textarea', { rows: 2 }),
        at('siteDetails.desk', 'IETE desk on campus', 'text', {
          required: true, wide: true, note: 'Where students collect orders and ask for help. It replaces {desk} in every text.',
        }),
        at('siteDetails.siteUrl', 'Address of this website', 'web', {
          wide: true, note: 'Used for the links inside emails and QR codes, e.g. https://www.example.org. Left empty, the address from the hosting is used.',
        }),
        at('siteDetails.instagram', 'Instagram link', 'web'),
        at('siteDetails.linkedin', 'LinkedIn link', 'web'),
        at('siteDetails.youtube', 'YouTube link', 'web'),
        at('siteDetails.whatsapp', 'WhatsApp link', 'web'),
        at('siteDetails.facebook', 'Facebook link', 'web'),
        at('siteDetails.x', 'X (Twitter) link', 'web'),
      ],
    },
  },
  colours: {
    label: 'Colours',
    section: {
      hint: 'All the other shades of the website are made from these two.',
      fields: [
        at('siteDetails.mainColor', 'Main colour', 'color', { value: '#0304d2', note: 'Buttons, links and headings. The usual one is #0304d2.' }),
        at('siteDetails.darkColor', 'Dark colour', 'color', { value: '#05053a', note: 'Dark backgrounds and titles. The usual one is #05053a.' }),
      ],
    },
  },
  notice: {
    label: 'Pop-up notice',
    // A new id makes a changed notice appear again for visitors who closed the earlier one
    change: { siteNotice: (now) => ({ ...now, id: newId() }) },
    section: {
      hint: 'A message in the middle of the screen, for example when registrations open. Each visitor sees it once, and again after you change it.',
      fields: [
        at('siteNotice.on', 'Show the notice', 'toggle', { wide: true }),
        at('siteNotice.title', 'Heading', 'text', { wide: true, maxLength: 100 }),
        at('siteNotice.text', 'Text', 'textarea', { rows: 3 }),
        at('siteNotice.image', 'Photo or poster (optional)', 'image'),
        at('siteNotice.button', 'Button text (optional)', 'text', { maxLength: 40 }),
        at('siteNotice.link', 'Button opens', 'link'),
        at('siteNotice.from', 'Start showing (optional)', 'datetime'),
        at('siteNotice.until', 'Stop showing (optional)', 'datetime'),
        at('siteNotice.where', 'Where', 'select', { wide: true, options: [['home', 'Only on the Home page'], ['all', 'On every page']], value: 'home' }),
      ],
    },
  },
};

export function SiteDetailsAdmin({ place, setPlace }) {
  const { siteData } = useSiteData();
  return (
    <>
      <PageHeader title="Site details" text="Name, logo, contact, social links, colours and the pop-up notice.">
        {isNoticeLive(siteData.siteNotice) && <Badge tone="ok">Pop-up notice is showing</Badge>}
      </PageHeader>
      <SettingsTabs tab="site" tabs={DETAIL_TABS} place={place} setPlace={setPlace} label="Kind of detail" />
    </>
  );
}

/* ------------------------------------------------------------------ Photo library */

export function LibraryAdmin({ showToast }) {
  const { photos, loading, error, reload, setUploads } = usePhotoLibrary();
  const [view, setView] = useState('all');
  const [progress, setProgress] = useState('');
  const uploads = photos.filter((p) => p.uploaded);
  const unused = uploads.filter((p) => !p.places.length);
  const shown = view === 'unused' ? unused : photos;

  const upload = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    const { problems } = await uploadPhotos(files, (done, total) => setProgress(`Uploading ${done} of ${total}...`));
    setProgress('');
    await reload();
    if (problems.length) showToast(problems.join(' '), 'error');
  };

  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(new URL(url, window.location.origin).href);
      showToast('Photo link copied.');
    } catch {
      showToast('The link could not be copied.', 'error');
    }
  };

  const remove = async (url) => {
    if (!window.confirm('Delete this photo for good? This cannot be undone.')) return;
    try {
      await api('/api/image', { method: 'DELETE', body: { url } });
      setUploads((list) => list.filter((p) => p.url !== url));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <>
      <PageHeader title="Photo library" text="Every photo on the website. A photo can be deleted once nothing uses it.">
        <FileButton variant="primary" icon={progress ? Loader2 : Upload} multiple accept="image/*" disabled={Boolean(progress)} onChange={upload}>
          {progress || 'Upload photos'}
        </FileButton>
      </PageHeader>
      <Tabs
        label="Which photos"
        value={view}
        onChange={setView}
        items={[
          { id: 'all', label: 'All photos', count: photos.length },
          { id: 'unused', label: 'Not used', count: unused.length },
        ]}
      />
      {error && <p className="adm-bad" role="alert">{error}</p>}
      <div className="adm-card">
        {loading && <p className="adm-muted">Loading photos...</p>}
        {!loading && !shown.length && <p className="adm-empty">{view === 'unused' ? 'Every uploaded photo is in use.' : 'No photos yet.'}</p>}
        <div className="adm-lib is-wide">
          {shown.map((p) => (
            <figure key={p.url} className="adm-lib-item">
              <img src={p.url} alt="" loading="lazy" />
              <figcaption title={p.places.join(', ')}>{p.places.length ? p.places.join(', ') : 'Not used'}</figcaption>
              <div>
                <Button size="icon" icon={Copy} aria-label="Copy photo link" title="Copy link" onClick={() => copy(p.url)} />
                <Button
                  size="icon"
                  variant="danger"
                  icon={Trash2}
                  disabled={!p.uploaded || p.places.length > 0}
                  aria-label="Delete photo"
                  title={!p.uploaded ? 'This photo came with the website' : p.places.length ? 'Remove it from the website first' : 'Delete'}
                  onClick={() => remove(p.url)}
                />
              </div>
            </figure>
          ))}
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ History and backup */

const timeText = (iso) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function HistoryAdmin({ showToast }) {
  const { siteData, published, replaceLive } = useSiteData();
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Loads again after every change
  useEffect(() => {
    api('/api/content?history=1')
      .then((d) => setHistory(d.history))
      .catch((err) => {
        setHistory([]);
        setError(err.message);
      });
  }, [published.updatedAt]);

  const replace = async (options, done) => {
    setBusy(true);
    try {
      await replaceLive(options);
      showToast(done);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const goBack = (v) => {
    if (!window.confirm(`Put the website back to how it was on ${timeText(v.id)}? You can undo this here too.`)) return;
    replace({ method: 'POST', body: { restore: v.id } }, 'The earlier version is live again.');
  };
  const loadBackup = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let content;
    try {
      content = JSON.parse(await file.text());
    } catch {
      content = null;
    }
    if (!content || typeof content !== 'object' || !Array.isArray(content.eventDivisions)) {
      showToast('That file is not a backup of this website.', 'error');
      return;
    }
    if (!window.confirm(`Replace all website content with "${file.name}"? You can undo this in the list below.`)) return;
    replace({ method: 'PUT', body: { content } }, 'The backup is live.');
  };
  const name = (id) => history.find((v) => v.id === id);

  return (
    <>
      <PageHeader title="History and backup" text="The last 40 changes are kept, so a mistake can always be undone. Orders and registrations are never affected.">
        <FileButton icon={Upload} accept="application/json,.json" disabled={busy} onChange={loadBackup}>Load a backup</FileButton>
        <Button
          variant="primary"
          icon={Download}
          onClick={() =>
            downloadTextFile(`iete-website-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(siteData, null, 2), 'application/json')
          }
        >
          Download backup
        </Button>
      </PageHeader>
      {error && <p className="adm-bad" role="alert">{error}</p>}
      {!history?.length && !(history && error) && (
        <div className="adm-list"><p className="adm-empty">{history ? 'No changes yet. Every change you save will be listed here.' : 'Loading...'}</p></div>
      )}
      {history?.length > 0 && (
        <Arranged rows={history} fields={historyFields} placeholder="Search what changed" usual="Newest first">
          {(rows) => (
            <div className="adm-list">
              {rows.map((v) => (
                <div key={v.id} className="adm-item">
                  <div className="adm-item-body">
                    <div>
                      <h3>
                        {v.what || 'Change'}
                        {v.from && name(v.from) ? ` (${timeText(v.from)})` : ''} {v === history[0] && <Badge tone="ok">Live now</Badge>}
                      </h3>
                      <p>{timeText(v.id)}</p>
                    </div>
                  </div>
                  {v !== history[0] && (
                    <div className="adm-actions">
                      <Button size="sm" icon={History} disabled={busy} onClick={() => goBack(v)} aria-label={`Go back to ${timeText(v.id)}`}>
                        Go back to this
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Arranged>
      )}
    </>
  );
}
