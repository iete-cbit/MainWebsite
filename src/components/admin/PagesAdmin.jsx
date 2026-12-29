import React, { useState } from 'react';
import { ExternalLink, Eye, EyeOff, Pencil, Plus, Settings2 } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { BLOCK_TYPES, newBlock } from '../../data/blockTypes';
import { PAGES, SHARED_TEXTS } from '../../data/pageContent';
import { findPage, isPageHidden, isPartOff, pageSections, RESERVED_ADDRESSES, toSlug, uniqueSlug } from '../../utils/siteLayout';
import Block from '../blocks/Block';
import SiteIcon from '../SiteIcon';
import { Actions, BackLink, Badge, Button, EditorForm, PageHeader, Tabs, moved } from './AdminUI';
import { Arranged } from './ListTools';
import { pageFields } from './listFields';
import { DragHandle } from './DragOrder';
import ContentForm from './ContentForm';
import { QrButton } from './QrCodes';
import { SchemaFields, findProblem, newId, tidy } from './SchemaForm';

/* ------------------------------------------------------------------ One section */

/** A section the admin added. `after` lists the places a new one can go. */
function BlockForm({ block, isNew, places, onSave, onDelete, onClose }) {
  const type = BLOCK_TYPES[block.type];
  const [values, setValues] = useState(block);
  const [place, setPlace] = useState(places?.[places.length - 1]?.[0] || '');
  const [problem, setProblem] = useState('');

  const save = (e) => {
    e.preventDefault();
    const clean = tidy(type.fields, values);
    const found = findProblem(type.fields, clean);
    if (found) return setProblem(found);
    onSave(clean, place);
  };

  return (
    <EditorForm
      title={isNew ? `New section: ${type.label}` : type.label}
      note={type.hint}
      onSubmit={save}
      onCancel={onClose}
      onDelete={onDelete}
      saveLabel={isNew ? 'Add section' : 'Save'}
      after={
        <section className="adm-preview" aria-label="Preview">
          <p className="adm-label">Preview</p>
          <div inert="">
            <Block block={values} />
          </div>
        </section>
      }
    >
      <SchemaFields fields={type.fields} values={values} onChange={setValues} />
      {isNew && places.length > 1 && (
        <label className="adm-field">
          <span className="adm-label">Place it below</span>
          <select className="adm-input" value={place} onChange={(e) => setPlace(e.target.value)}>
            {places.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        </label>
      )}
      {problem && <p className="adm-wide adm-problem" role="alert">{problem}</p>}
    </EditorForm>
  );
}

function ChooseBlock({ onChoose, onCancel }) {
  return (
    <section className="adm-card">
      <div className="adm-card-head">
        <h3>What do you want to add?</h3>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
      <div className="adm-types">
        {Object.entries(BLOCK_TYPES).map(([id, t]) => (
          <button key={id} type="button" className="adm-type" onClick={() => onChoose(id)}>
            <SiteIcon name={t.icon} />
            <span>
              <strong>{t.label}</strong>
              <small>{t.hint}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ One page */

const blockName = (block) => block.title || block.eyebrow || BLOCK_TYPES[block.type]?.label || 'Section';

function SectionRow({ name, hint, badge, hidden, order, onEdit, onToggle }) {
  return (
    <div className={`adm-item${hidden ? ' adm-ann-hidden' : ''}`} data-drag-row={order ? '' : undefined}>
      <div className="adm-item-body">
        {order || <span className="adm-order-gap" />}
        <div>
          <h3>
            {name} {badge && <Badge tone="info">{badge}</Badge>} {hidden && <Badge tone="wait">Hidden</Badge>}
          </h3>
          {hint && <p>{hint}</p>}
        </div>
      </div>
      <Actions>
        <Button size="sm" icon={Pencil} onClick={onEdit} aria-label={`Edit ${name}`}>Edit</Button>
        {onToggle ? (
          <Button size="sm" icon={hidden ? Eye : EyeOff} onClick={onToggle} aria-label={`${hidden ? 'Show' : 'Hide'} ${name}`}>
            {hidden ? 'Show' : 'Hide'}
          </Button>
        ) : (
          <Button size="sm" icon={EyeOff} disabled title="This part is always shown">Hide</Button>
        )}
      </Actions>
    </div>
  );
}

/** Works for the website's pages (`page`) and the admin's own pages (`own`). */
function PageEditor({ page, own, place, setPlace, onSettings }) {
  const { siteData, updateSection } = useSiteData();
  const [adding, setAdding] = useState(''); // '' | 'choose' | section type
  const pageName = own ? own.title : page.label;
  const path = own ? `/${own.slug}` : page.path;
  const sections = own
    ? (own.sections || []).map((s) => ({ ...s }))
    : pageSections(siteData, page.id);
  const hidden = own ? own.hidden : isPageHidden(siteData, page.id);
  const others = own ? [] : page.sections.filter((s) => s.fixed);

  /** Saves the order and visibility; the website's own sections are stored by name only. */
  const saveSections = (change, what) => {
    const small = (list) => list.map((s) => ({ id: s.id, ...(s.hidden ? { hidden: true } : {}), ...(s.block ? { block: s.block } : {}) }));
    if (own) {
      updateSection(
        'customPages',
        (pages) => pages.map((p) => (p.id === own.id ? { ...p, sections: small(change(p.sections || [])) } : p)),
        `${pageName}: ${what}`
      );
    } else {
      updateSection(
        'pageLayouts',
        (layouts) => ({
          ...layouts,
          [page.id]: {
            ...layouts[page.id],
            sections: small(change(pageSections({ ...siteData, pageLayouts: layouts }, page.id))),
          },
        }),
        `${pageName}: ${what}`
      );
    }
  };
  const togglePage = () => {
    const what = `${pageName}: page ${hidden ? 'shown' : 'hidden'}`;
    if (own) updateSection('customPages', (pages) => pages.map((p) => (p.id === own.id ? { ...p, hidden: !hidden } : p)), what);
    else updateSection('pageLayouts', (l) => ({ ...l, [page.id]: { ...l[page.id], hidden: !hidden } }), what);
  };
  const togglePart = (part, off) =>
    updateSection(
      'pageLayouts',
      (l) => {
        const list = (l[page.id]?.off || []).filter((id) => id !== part.id);
        return { ...l, [page.id]: { ...l[page.id], off: off ? list : [...list, part.id] } };
      },
      `${pageName}: ${part.label} ${off ? 'shown' : 'hidden'}`
    );

  const nameOf = (s) => (s.block ? blockName(s.block) : s.section.label);
  const back = () => {
    setAdding('');
    setPlace({ tab: 'pages', page: place.page });
  };

  /* A section is open: only its form is on the screen */
  const open = sections.find((s) => s.id === place.section && !s.section?.sameAs);
  const openPart = others.find((s) => s.id === place.section && !s.sameAs);
  if (BLOCK_TYPES[adding]) {
    return (
      <BlockForm
        key={adding}
        block={newBlock(adding)}
        isNew
        places={[...(own ? [['', 'The page heading']] : []), ...sections.map((s) => [s.id, nameOf(s)])]}
        onClose={() => setAdding('')}
        onSave={(block, below) => {
          const added = { id: newId(), block };
          saveSections((list) => {
            const at = list.findIndex((s) => s.id === below);
            return [...list.slice(0, at + 1), added, ...list.slice(at + 1)];
          }, `added "${blockName(block)}"`);
          setAdding('');
        }}
      />
    );
  }
  if (open?.block) {
    return (
      <BlockForm
        key={open.id}
        block={open.block}
        onClose={back}
        onSave={(block) => {
          saveSections((list) => list.map((s) => (s.id === open.id ? { ...s, block } : s)), nameOf({ block }));
          back();
        }}
        onDelete={() => {
          if (!window.confirm(`Delete the section "${nameOf(open)}"?`)) return;
          saveSections((list) => list.filter((s) => s.id !== open.id), `deleted "${nameOf(open)}"`);
          back();
        }}
      />
    );
  }
  if (open || openPart) {
    const section = open?.section || openPart;
    return (
      <ContentForm
        key={section.id}
        title={`${pageName}: ${section.label}`}
        prefix={`${page.id}.${section.id}`}
        section={section}
        onClose={back}
        setPlace={setPlace}
      />
    );
  }

  if (adding) return <ChooseBlock onChoose={setAdding} onCancel={() => setAdding('')} />;

  const movable = sections.filter((s) => !s.section?.pinned);
  return (
    <>
      <PageHeader
        title={pageName}
        text={hidden ? 'This page is hidden from visitors.' : 'Press Edit to change a section. Drag a section by its dots to change the order.'}
      >
        <a href={path} target="_blank" rel="noreferrer" className="adm-btn adm-btn--secondary">
          <ExternalLink aria-hidden="true" /> View page
        </a>
        <QrButton size={undefined} path={path} name={pageName} />
        {own && <Button icon={Settings2} onClick={onSettings}>Title and address</Button>}
        {(own || !['home', 'gallery'].includes(page.id)) && (
          <Button icon={hidden ? Eye : EyeOff} onClick={togglePage}>{hidden ? 'Show page' : 'Hide page'}</Button>
        )}
        <Button variant="primary" icon={Plus} onClick={() => setAdding('choose')}>Add section</Button>
      </PageHeader>

      <div className="adm-list">
        {sections.length === 0 && <p className="adm-empty">This page has no sections yet. Press "Add section" to start.</p>}
        {sections.map((s) => {
          const at = movable.indexOf(s);
          const fixed = s.section?.pinned || s.section?.required;
          return (
            <SectionRow
              key={s.id}
              name={nameOf(s)}
              hint={s.block ? BLOCK_TYPES[s.block.type]?.label : s.section.hint}
              badge={s.block && 'Added'}
              hidden={s.hidden}
              order={
                at >= 0 && (
                  <DragHandle
                    name={nameOf(s)}
                    index={at}
                    count={movable.length}
                    onMove={(step) =>
                      saveSections((list) => {
                        const top = list.filter((x) => x.section?.pinned);
                        const rest = list.filter((x) => !x.section?.pinned);
                        return [...top, ...moved(rest, rest.findIndex((x) => x.id === s.id), step)];
                      }, 'order changed')
                    }
                  />
                )
              }
              onEdit={() => setPlace({ tab: 'pages', page: place.page, section: s.id, ...s.section?.sameAs })}
              onToggle={
                fixed
                  ? undefined
                  : () =>
                      saveSections(
                        (list) => list.map((x) => (x.id === s.id ? { ...x, hidden: !s.hidden } : x)),
                        `${nameOf(s)} ${s.hidden ? 'shown' : 'hidden'}`
                      )
              }
            />
          );
        })}
      </div>

      {others.length > 0 && (
        <>
          <h3 className="adm-section-title">Other parts of this page</h3>
          <div className="adm-list">
            {others.map((s) => {
              const off = isPartOff(siteData, page.id, s.id);
              return (
                <SectionRow
                  key={s.id}
                  name={s.label}
                  hint={s.hint}
                  hidden={off}
                  onEdit={() => setPlace({ tab: 'pages', page: page.id, section: s.id, ...s.sameAs })}
                  onToggle={s.canHide ? () => togglePart(s, off) : undefined}
                />
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ Own pages */

const OWN_PAGE_FIELDS = [
  { key: 'title', label: 'Page title', type: 'text', required: true, maxLength: 80 },
  { key: 'slug', label: 'Address (made from the title if left empty)', type: 'text', maxLength: 60, placeholder: 'e.g. sponsors' },
  { key: 'eyebrow', label: 'Small heading (optional)', type: 'text', wide: true },
  { key: 'intro', label: 'Introduction (optional)', type: 'textarea' },
  { key: 'image', label: 'Photo behind the heading (optional)', type: 'image' },
  { key: 'inMenu', label: 'Show in the main menu', type: 'toggle', wide: true },
];

function OwnPageForm({ page, onClose, setPlace }) {
  const { siteData, updateSections } = useSiteData();
  const inMenu = Boolean(page && siteData.navigation.menu.some((m) => m.to === `/${page.slug}`));
  const [values, setValues] = useState(page ? { ...page, inMenu } : { title: '', slug: '', eyebrow: '', intro: '', image: '', inMenu: true });
  const [problem, setProblem] = useState('');

  const save = (e) => {
    e.preventDefault();
    const { inMenu: wanted, ...clean } = tidy(OWN_PAGE_FIELDS, values);
    const found = findProblem(OWN_PAGE_FIELDS, clean);
    if (found) return setProblem(found);
    const taken = new Set([...RESERVED_ADDRESSES, ...siteData.customPages.filter((p) => p.id !== page?.id).map((p) => p.slug)]);
    const typed = toSlug(clean.slug);
    if (typed && taken.has(typed)) return setProblem(`The address /${typed} is already used. Please choose another.`);
    const slug = typed || uniqueSlug(clean.title, taken, 'page');
    const record = { sections: [], hidden: true, ...clean, id: page?.id || newId(), slug };
    const was = page && `/${page.slug}`;
    const now = `/${slug}`;
    updateSections(
      {
        customPages: (list) =>
          page
            ? list.map((p) => (p.id === page.id ? { ...record, sections: p.sections, hidden: p.hidden } : p))
            : [...list, record],
        navigation: (nav) => {
          const others = nav.menu.filter((m) => m.to !== was && m.to !== now);
          const old = nav.menu.findIndex((m) => was && m.to === was);
          if (!wanted) return { ...nav, menu: others };
          const item = { id: newId(), ...nav.menu[old], label: old >= 0 && nav.menu[old].label !== page.title ? nav.menu[old].label : clean.title, to: now };
          const at = old >= 0 ? old : others.length;
          return { ...nav, menu: [...others.slice(0, at), item, ...others.slice(at)] };
        },
      },
      page ? `${clean.title}: title and address` : `New page "${clean.title}"`
    );
    setPlace({ tab: 'pages', page: record.id });
    onClose();
  };

  const remove = () => {
    if (!window.confirm(`Delete the page "${page.title}" and everything on it?`)) return;
    updateSections(
      {
        customPages: (list) => list.filter((p) => p.id !== page.id),
        navigation: (nav) => ({ ...nav, menu: nav.menu.filter((m) => m.to !== `/${page.slug}`) }),
      },
      `Deleted the page "${page.title}"`
    );
    setPlace({ tab: 'pages' });
    onClose();
  };

  return (
    <EditorForm
      title={page ? `${page.title}: title and address` : 'New page'}
      note={page ? undefined : 'The page stays hidden until you press "Show page", so you can finish it first.'}
      onSubmit={save}
      onCancel={onClose}
      onDelete={page && remove}
      saveLabel={page ? 'Save' : 'Create page'}
    >
      <SchemaFields fields={OWN_PAGE_FIELDS} values={values} onChange={setValues} />
      {problem && <p className="adm-wide adm-problem" role="alert">{problem}</p>}
    </EditorForm>
  );
}

/* ------------------------------------------------------------------ All pages */

export default function PagesAdmin({ place, setPlace }) {
  const { siteData } = useSiteData();
  const [form, setForm] = useState(''); // '' | 'new' | 'settings'
  const own = siteData.customPages.find((p) => p.id === place.page);
  const page = own ? null : findPage(place.page);
  const view = ['own', 'texts'].includes(place.view) ? place.view : 'site';

  if (form === 'new') return <OwnPageForm onClose={() => setForm('')} setPlace={setPlace} />;
  if (form === 'settings' && own) return <OwnPageForm key={own.id} page={own} onClose={() => setForm('')} setPlace={setPlace} />;

  if (own || page) {
    return (
      <>
        {!place.section && (
          <BackLink onClick={() => setPlace({ tab: 'pages', ...(own ? { view: 'own' } : {}) })}>All pages</BackLink>
        )}
        <PageEditor key={place.page} page={page} own={own} place={place} setPlace={setPlace} onSettings={() => setForm('settings')} />
      </>
    );
  }

  const shared = SHARED_TEXTS.find((s) => s.id === place.section);
  if (view === 'texts' && shared) {
    return (
      <ContentForm
        key={shared.id}
        title={shared.label}
        prefix={`shared.${shared.id}`}
        section={shared}
        onClose={() => setPlace({ tab: 'pages', view: 'texts' })}
        setPlace={setPlace}
      />
    );
  }

  const rows = {
    site: () => PAGES.map((p) => ({
      id: p.id,
      name: p.label,
      text: pageSections(siteData, p.id).map((s) => (s.block ? blockName(s.block) : s.section.label)).join(', '),
      hidden: isPageHidden(siteData, p.id),
      path: p.path,
      onEdit: () => setPlace({ tab: 'pages', page: p.id }),
    })),
    own: () => siteData.customPages.map((p) => ({
      id: p.id, name: p.title, text: `/${p.slug}`, hidden: p.hidden, path: `/${p.slug}`, onEdit: () => setPlace({ tab: 'pages', page: p.id }),
    })),
    texts: () => SHARED_TEXTS.map((s) => ({ id: s.id, name: s.label, text: s.hint, onEdit: () => setPlace({ tab: 'pages', view: 'texts', section: s.id }) })),
  }[view]();
  const row = ({ id, name, text, hidden, onEdit, path }) => (
    <div key={id} className="adm-item">
      <div className="adm-item-body">
        <div>
          <h3>
            {name} {hidden && <Badge tone="wait">Hidden</Badge>}
          </h3>
          <p>{text}</p>
        </div>
      </div>
      <Actions>
        <Button size="sm" icon={Pencil} onClick={onEdit} aria-label={`Edit ${name}`}>Edit</Button>
        {path && (
          <a href={path} target="_blank" rel="noreferrer" className="adm-btn adm-btn--secondary adm-btn--sm" aria-label={`View ${name}`}>
            <ExternalLink aria-hidden="true" /> View
          </a>
        )}
      </Actions>
    </div>
  );

  return (
    <>
      <PageHeader title="Pages" text="Open a page to change its words and photos, move or hide its sections, or add new ones.">
        <Button variant="primary" icon={Plus} onClick={() => setForm('new')}>New page</Button>
      </PageHeader>
      <Tabs
        label="Kind of page"
        value={view}
        onChange={(id) => setPlace({ tab: 'pages', ...(id === 'site' ? {} : { view: id }) })}
        items={[
          { id: 'site', label: 'Website pages', count: PAGES.length },
          { id: 'own', label: 'Your own pages', count: siteData.customPages.length },
          { id: 'texts', label: 'Other texts', count: SHARED_TEXTS.length },
        ]}
      />
      {rows.length === 0 ? (
        <div className="adm-list"><p className="adm-empty">No pages of your own yet. For example: Sponsors, Results, Newsletter or Alumni meet.</p></div>
      ) : (
        <Arranged key={view} rows={rows} fields={pageFields} placeholder="Search by name or what is on it">
          {(shown) => <div className="adm-list">{shown.map(row)}</div>}
        </Arranged>
      )}
    </>
  );
}
