import React, { useState } from 'react';
import { Check, Copy, GripVertical, Megaphone, MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import {
  buildNormalizedPlanDiscounts,
  computeFestPlanPricing,
} from '../../utils/pricing';
import { getDhyuthiFestEvents, normalizeCustomFields, normalizeFormConfig } from '../../utils/dhyuthi';
import { formatEventDate, formatEventTime } from '../../utils/eventDetails';
import { teamSizeText, twinOf } from '../../utils/events';
import { UNTIL_GRADUATION, planDuration, planPerks } from '../../utils/plans';
import { sharedWords } from '../../utils/siteText';
import { useNow } from '../../utils/useEvents';
import { PlanDiscountsEditor } from './AdminCatalogEditors';
import { EventPanel, RegistrationFields, RegistrationSelect, ScheduleFields, useRegistrationSwitch } from './EventParts';
import { AnnouncementTicker, safeAnnouncementLink } from '../AnnouncementBar';
import ImagePickerField from './ImagePickerField';
import MultiImagePickerField from './MultiImagePickerField';
import GroupLinksEditor from './GroupLinksEditor';
import NextSteps, { AfterLine } from './NextStepsForm';
import { groupLinksForEditor, normalizeGroupLinks } from '../../utils/groupLinks';
import { areasIn, missingDetails } from '../../utils/people';
import { uniqueSlug } from '../../utils/siteLayout';
import ContentForm from './ContentForm';
import CustomFieldsEditor from './CustomFieldsEditor';
import { LinkField } from './SchemaForm';
import { Actions, Badge, Button, EditDelete, EditorForm, Field, PageHeader, PickList, PickRow, Tabs, TypedElsewhere, moved, useOpenAtStart } from './AdminUI';
import { Arranged, WEBSITE_ORDER } from './ListTools';
import { announcementFields, eventFields, personFields, planFields, projectFields } from './listFields';
import { DragHandle, OrderList } from './DragOrder';
import { StatusSelect } from './Status';

export function WingsAdmin({ place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const [selectedSlug, setSelectedSlug] = useState(siteData.projectWings[0]?.slug || '');
  const [ordering, setOrdering] = useState(false); // the order of the wings is open
  const [editingWing, setEditingWing] = useState(false);
  const [newWingMode, setNewWingMode] = useState(false);
  const [editingProject, setEditingProject] = useState(null);

  const wing =
    siteData.projectWings.find((w) => w.slug === selectedSlug) || siteData.projectWings[0];

  const [wingForm, setWingForm] = useState({
    slug: '',
    name: '',
    shortName: '',
    tagline: '',
    lab: '',
    meetingTime: '',
    image: '/images/hero-electronics-lab.jpg',
    overview: '',
    toolsText: '',
    equipmentText: '',
  });

  const [projForm, setProjForm] = useState({
    id: '',
    title: '',
    status: 'Prototype Active',
    year: '2026',
    teamSize: '3 Students',
    summary: '',
    stackText: '',
    images: [],
  });

  useOpenAtStart(place, setPlace, ({ item }) => setSelectedSlug(item));

  const openEditWing = (isNew = false) => {
    setNewWingMode(isNew);
    setEditingWing(true);
    if (isNew) {
      setWingForm({
        slug: '',
        name: '',
        shortName: '',
        tagline: '',
        lab: '',
        meetingTime: '',
        image: '/images/hero-electronics-lab.jpg',
        images: [],
        overview: '',
        toolsText: '',
        equipmentText: '',
      });
    } else if (wing) {
      setWingForm({
        ...wing,
        toolsText: wing.tools.join(', '),
        equipmentText: wing.equipment.join('\n'),
      });
    }
  };

  const saveWing = (e) => {
    e.preventDefault();
    const slug = newWingMode
      ? uniqueSlug(wingForm.slug.trim() || wingForm.shortName, new Set(['pitch', ...siteData.projectWings.map((w) => w.slug)]), 'wing')
      : wing.slug;
    const record = {
      slug,
      name: wingForm.name,
      shortName: wingForm.shortName || wingForm.name,
      tagline: wingForm.tagline,
      lab: wingForm.lab,
      meetingTime: wingForm.meetingTime,
      image: (wingForm.images && wingForm.images[0]) || wingForm.image,
      images: wingForm.images?.length ? wingForm.images : [wingForm.image].filter(Boolean),
      overview: wingForm.overview,
      tools: wingForm.toolsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      equipment: wingForm.equipmentText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      projects: newWingMode ? [] : wing.projects,
    };
    updateSection(
      'projectWings',
      (prev) => (newWingMode ? [...prev, record] : prev.map((w) => (w.slug === wing.slug ? { ...w, ...record, projects: w.projects } : w))),
      `Wing "${record.name}"`
    );
    setSelectedSlug(slug);
    setEditingWing(false);
  };

  const openNewProject = () => {
    setEditingProject('new');
    setProjForm({
      id: `${wing.slug}-${Date.now()}`,
      title: '',
      status: 'Prototype Active',
      year: String(new Date().getFullYear()),
      teamSize: '',
      summary: '',
      stackText: '',
      images: [],
    });
  };

  const openEditProject = (proj) => {
    setEditingProject(proj.id);
    setProjForm({ ...proj, stackText: proj.stack.join(', '), images: proj.images || [] });
  };

  const saveProject = (e) => {
    e.preventDefault();
    const record = {
      id: projForm.id,
      title: projForm.title,
      status: projForm.status,
      year: projForm.year,
      teamSize: projForm.teamSize,
      summary: projForm.summary,
      images: projForm.images || [],
      stack: projForm.stackText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    updateSection('projectWings', (prev) =>
      prev.map((w) => {
        if (w.slug !== wing.slug) return w;
        const projects =
          editingProject === 'new'
            ? [record, ...w.projects]
            : w.projects.map((p) => (p.id === editingProject ? record : p));
        return { ...w, projects };
      }),
      `Project "${record.title}"`
    );
    setEditingProject(null);
  };

  const changeProjects = (change, what) =>
    updateSection(
      'projectWings',
      (prev) => prev.map((w) => (w.slug === wing.slug ? { ...w, projects: change(w.projects) } : w)),
      what
    );
  const deleteProject = (proj) => {
    if (!window.confirm(`Delete the project "${proj.title}"?`)) return;
    changeProjects((list) => list.filter((p) => p.id !== proj.id), `Deleted the project "${proj.title}"`);
  };
  const deleteWing = () => {
    const count = wing.projects.length;
    if (!window.confirm(`Delete the wing "${wing.name}"${count ? ` and its ${count} project${count === 1 ? '' : 's'}` : ''}?`)) return;
    updateSection('projectWings', (prev) => prev.filter((w) => w.slug !== wing.slug), `Deleted the wing "${wing.name}"`);
    setSelectedSlug('');
  };
  const moveWing = (slug, step) =>
    updateSection('projectWings', (prev) => moved(prev, prev.findIndex((w) => w.slug === slug), step), 'Order of the wings');

  const setW = (key) => ({ value: wingForm[key], onChange: (v) => setWingForm({ ...wingForm, [key]: v }) });
  const setP = (key) => ({ value: projForm[key], onChange: (v) => setProjForm({ ...projForm, [key]: v }) });

  const formOpen = editingWing || editingProject;

  return (
    <>
      {!formOpen && (
        <>
          <PageHeader title="Project wings" text="Each wing has its own page. Pick a wing to edit its details and projects.">
            <Button icon={Plus} onClick={() => openEditWing(true)}>New wing</Button>
            {wing && <Button variant="primary" icon={Plus} onClick={openNewProject}>Add project</Button>}
          </PageHeader>
          <Tabs
            label="Wing"
            value={wing?.slug}
            onChange={setSelectedSlug}
            items={siteData.projectWings.map((w) => ({ id: w.slug, label: w.shortName, count: w.projects.length }))}
          />
        </>
      )}

      {editingWing && (
        <EditorForm
          key={newWingMode ? 'new' : wing.slug}
          title={newWingMode ? 'New wing' : `Edit ${wing.name}`}
          saveLabel="Save wing"
          onSubmit={saveWing}
          onCancel={() => setEditingWing(false)}
        >
          <Field label="Full name" required {...setW('name')} />
          <Field label="Short name" required placeholder="e.g. Quantum Wing" {...setW('shortName')} />
          {newWingMode && <Field label="Page address (made from the short name if left empty)" placeholder="e.g. quantum-tech" {...setW('slug')} />}
          <Field label="Lab" {...setW('lab')} />
          <Field label="Weekly session" wide={newWingMode} placeholder="e.g. Fridays · 3:30 PM" {...setW('meetingTime')} />
          <Field label="Tagline" wide required {...setW('tagline')} />
          <Field label="Overview" wide rows={3} {...setW('overview')} />
          <Field label="Tools (separate with commas)" wide {...setW('toolsText')} />
          <Field label="Equipment (one per line)" wide rows={3} {...setW('equipmentText')} />
          <div className="adm-wide">
            <MultiImagePickerField
              label="Banner and lab photos (the first is the cover)"
              images={wingForm.images?.length ? wingForm.images : wingForm.image ? [wingForm.image] : []}
              onChange={(imgs) => setWingForm({ ...wingForm, images: imgs, image: imgs[0] || wingForm.image })}
            />
          </div>
        </EditorForm>
      )}

      {editingProject && (
        <EditorForm
          key={editingProject}
          title={editingProject === 'new' ? `New project in ${wing.shortName}` : 'Edit project'}
          saveLabel="Save project"
          onSubmit={saveProject}
          onCancel={() => setEditingProject(null)}
        >
          <Field label="Project title" wide required {...setP('title')} />
          <Field label="Status" placeholder="e.g. Synthesized on FPGA" {...setP('status')} />
          <Field label="Year" placeholder="e.g. 2026" {...setP('year')} />
          <Field label="Team size" placeholder="e.g. 4 Students" {...setP('teamSize')} />
          <Field label="Tech used (separate with commas)" {...setP('stackText')} />
          <Field label="Summary" wide required rows={3} {...setP('summary')} />
          <div className="adm-wide">
            <MultiImagePickerField
              label="Project photos"
              images={projForm.images || []}
              onChange={(imgs) => setProjForm({ ...projForm, images: imgs })}
            />
          </div>
        </EditorForm>
      )}

      {!formOpen && wing && (
        <div className="adm-list">
          <div className="adm-item is-lead">
            <div className="adm-item-body">
              <div>
                <h3>{wing.name}</h3>
                <div>{wing.lab} · {wing.meetingTime}</div>
                <div>Page: /projects/{wing.slug}</div>
              </div>
            </div>
            <Actions>
              <Button size="sm" icon={Pencil} onClick={() => openEditWing(false)}>Edit</Button>
              <Button size="sm" variant="danger" icon={Trash2} onClick={deleteWing}>Delete</Button>
              <Button size="sm" icon={ordering ? Check : GripVertical} disabled={siteData.projectWings.length < 2} aria-expanded={ordering} onClick={() => setOrdering(!ordering)}>{ordering ? 'Done' : 'Change order'}</Button>
            </Actions>
          </div>
          {ordering && <div className="adm-item"><OrderList items={siteData.projectWings.map((w) => ({ id: w.slug, name: w.name }))} onMove={moveWing} /></div>}
          {wing.projects.length === 0 && <p className="adm-empty">No projects in this wing yet.</p>}
        </div>
      )}
      {!formOpen && wing?.projects.length > 0 && (
        <Arranged key={wing.slug} rows={wing.projects} fields={projectFields} placeholder="Search by name, tech or summary" {...WEBSITE_ORDER}>
          {(rows, tools) => (
            <div className="adm-list">
              {rows.map((p, i) => (
                <div key={p.id} className="adm-item" data-drag-row>
                  <div className="adm-item-body">
                    <DragHandle
                      name={p.title}
                      index={i}
                      count={wing.projects.length}
                      off={tools.isArranged}
                      onMove={(step) => changeProjects((list) => moved(list, list.findIndex((x) => x.id === p.id), step), 'Order of projects')}
                    />
                    <div>
                      <h3>{p.title}</h3>
                      <div>{[p.status, p.year, p.teamSize].filter(Boolean).join(' · ')}</div>
                      <div className="line-clamp-1">{p.summary}</div>
                    </div>
                  </div>
                  <EditDelete name={p.title} onEdit={() => openEditProject(p)} onDelete={() => deleteProject(p)} />
                </div>
              ))}
            </div>
          )}
        </Arranged>
      )}
    </>
  );
}

const PERSON_FIELDS = personFields();

export function DirectoryAdmin({ place, setPlace, showToast }) {
  const { siteData, updateSection } = useSiteData();
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    id: '',
    name: '',
    roleType: 'Core Committee',
    title: '',
    batch: '',
    org: '',
    wing: 'VLSI & Silicon',
    availability: 'Open to DM',
    topicsText: '',
    bio: '',
    linkedin: '',
    instagram: '',
    github: '',
    email: '',
    photo: '',
  });

  const startNew = () => {
    setEditing('new');
    setForm({
      id: `person-${Date.now()}`,
      name: '',
      roleType: 'Alumni',
      title: '',
      batch: '',
      org: '',
      wing: 'VLSI & Silicon',
      availability: 'Open to DM',
      topicsText: '',
      bio: '',
      linkedin: '',
      instagram: '',
      github: '',
      email: '',
      photo: '',
    });
  };

  const startEdit = (p) => {
    setEditing(p.id);
    setForm({ photo: '', ...p, topicsText: (p.topics || []).join(', ') });
  };

  useOpenAtStart(place, setPlace, ({ item }) => {
    const found = siteData.directory.find((x) => x.id === item);
    if (found) startEdit(found);
    else startNew();
  });

  const handleSave = (e) => {
    e.preventDefault();
    const parts = form.name.trim().split(/\s+/);
    const initials = parts
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    const record = {
      id: form.id,
      name: form.name,
      roleType: form.roleType,
      title: form.title,
      batch: form.batch,
      org: form.org,
      wing: form.wing,
      initials: initials || 'CI',
      avatarColor:
        form.roleType === 'Alumni' ? 'from-iete-950 to-iete-600' : 'from-iete-600 to-iete-800',
      availability: form.availability,
      topics: form.topicsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      bio: form.bio,
      linkedin: form.linkedin,
      instagram: form.instagram,
      github: form.github,
      email: form.email,
      photo: form.photo,
    };
    updateSection(
      'directory',
      (prev) => (editing === 'new' ? [record, ...prev] : prev.map((p) => (p.id === editing ? { ...p, ...record } : p))),
      `Person "${record.name}"`
    );
    setEditing(null);
  };

  const deletePerson = (person) => {
    if (!window.confirm(`Remove ${person.name} from the website?`)) return;
    updateSection('directory', (prev) => prev.filter((p) => p.id !== person.id), `Removed ${person.name}`);
  };

  const copyLink = async () => {
    const link = `${window.location.origin}/my-details`;
    try {
      await navigator.clipboard.writeText(link);
      showToast('Link copied. Send it to the people on this list: they sign in and fill in their own details.');
    } catch {
      window.prompt('Send this link to the people on this list:', link);
    }
  };

  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  return (
    <>
      {!editing && (
        <PageHeader title="People" text="Committee members and alumni listed on the Chat with a Student page. You only need to add their name, role and email. When they sign in with that email, their dashboard asks them for the rest.">
          <Button icon={Copy} onClick={copyLink}>Copy details link</Button>
          <Button icon={MessageCircle} onClick={() => setPlace({ tab: 'chats' })}>Chat invitations</Button>
          <Button variant="primary" icon={Plus} onClick={startNew}>Add person</Button>
        </PageHeader>
      )}

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? 'New person' : 'Edit person'}
          saveLabel="Save person"
          onSubmit={handleSave}
          onCancel={() => setEditing(null)}
        >
          <ImagePickerField label="Photo (optional)" value={form.photo} onChange={(photo) => setForm((f) => ({ ...f, photo }))} note="Without a photo, the person's initials are shown." />
          <Field label="Full name" required {...set('name')} />
          <Field
            label="Group"
            required
            options={[
              ...new Set([
                'Core Committee',
                'Alumni',
                ...siteData.directory.map((p) => p.roleType),
              ].filter(Boolean)),
            ]}
            allowCustom
            customLabel="Choose another…"
            customPlaceholder="e.g. Faculty Advisor, Sub-Core, Mentor"
            {...set('roleType')}
          />
          <Field label="Role or job title" required {...set('title')} />
          <Field label="Batch" placeholder="e.g. B.E. ECE '27 or Alumni · ECE '24" {...set('batch')} />
          <Field label="Organization or lab" {...set('org')} />
          <Field
            label="Area"
            options={areasIn(siteData.directory)}
            allowCustom
            customLabel="Choose another…"
            customPlaceholder="e.g. AI & ML, Robotics, Cyber Security"
            {...set('wing')}
          />
          <Field label="LinkedIn" type="url" {...set('linkedin')} />
          <Field label="Instagram" type="url" {...set('instagram')} />
          <Field label="Email (private)" type="email" note="For chat messages, and for this person to sign in and fill in their own details. Team heads and other Core Committee members also open the interviews with it. Visitors never see it." {...set('email')} />
          <Field label="Ask me about (separate with commas)" wide {...set('topicsText')} />
          <Field label="Short bio" wide rows={3} {...set('bio')} />
        </EditorForm>
      )}

      {!editing && siteData.directory.length === 0 && <div className="adm-list"><p className="adm-empty">Nobody is listed yet.</p></div>}
      {!editing && siteData.directory.length > 0 && (
        <Arranged rows={siteData.directory} fields={PERSON_FIELDS} placeholder="Search by name, post, batch, area or email" {...WEBSITE_ORDER}>
          {(rows, tools) => (
            <div className="adm-list">
              {rows.map((person, i) => (
                <div key={person.id} className="adm-item" data-drag-row>
                  <div className="adm-item-body">
                    <DragHandle
                      name={person.name}
                      index={i}
                      count={siteData.directory.length}
                      off={tools.isArranged}
                      onMove={(step) => updateSection('directory', (prev) => moved(prev, prev.findIndex((p) => p.id === person.id), step), 'Order of people')}
                    />
                    {person.photo && <img src={person.photo} alt="" />}
                    <div>
                      <h3>{person.name}</h3>
                      <div>{person.title}</div>
                      <div>{[person.batch, person.email].filter(Boolean).join(' · ')}</div>
                    </div>
                    <Badge tone={person.roleType === 'Alumni' ? undefined : 'info'}>{person.roleType}</Badge>
                    {!person.email ? <Badge tone="wait">No email</Badge> : missingDetails(person).length > 0 && <Badge tone="wait">Details missing</Badge>}
                  </div>
                  <EditDelete name={person.name} onEdit={() => startEdit(person)} onDelete={() => deletePerson(person)} />
                </div>
              ))}
            </div>
          )}
        </Arranged>
      )}
    </>
  );
}

const FORM_CHOICES = {
  hint: 'Choices students get when they apply for membership or edit their profile.',
  fields: [
    {
      key: 'branches', at: 'formOptions.branches', label: 'Branches', type: 'items', one: 'branch', min: 1,
      fields: [
        { key: 'label', label: 'Name shown to students', type: 'text', required: true },
        { key: 'value', label: 'Short name saved with the application', type: 'text', required: true },
      ],
    },
    { key: 'sizes', at: 'formOptions.tshirtSizes', label: 'T-shirt sizes (one per line)', type: 'lines', required: true },
  ],
};

export function MembershipAdmin({ place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const view = place.view || 'plans';
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const startNew = () => {
    setEditing('new');
    setForm({
      id: `isf-${Date.now()}`,
      year: '2nd Year',
      name: '',
      years: 1,
      price: 500,
      mrp: '',
      description: '',
      perksText: 'Member discounts on fest events\nJoin project wings & pitch projects',
    });
  };

  const startEdit = (plan) => {
    setEditing(plan.id);
    setForm({ ...plan, year: plan.year || '', mrp: plan.mrp ?? '', perksText: plan.perks.join('\n') });
  };

  useOpenAtStart(place, setPlace, ({ item }) => {
    const found = siteData.membershipPlans.find((x) => x.id === item);
    if (found) startEdit(found);
    else startNew();
  });

  const handleSave = (e) => {
    e.preventDefault();
    const record = {
      id: form.id,
      year: form.year || '',
      name: form.name,
      years: form.years === UNTIL_GRADUATION ? UNTIL_GRADUATION : Number(form.years),
      price: Number(form.price) || 0,
      mrp: form.mrp !== '' && form.mrp !== null && Number(form.mrp) > Number(form.price) ? Number(form.mrp) : undefined,
      description: form.description,
      perks: form.perksText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    // Its links and instructions are typed in the "After applying" tab, and stay as they are
    updateSection(
      'membershipPlans',
      (prev) => (editing === 'new' ? [...prev, record] : prev.map((p) => (p.id === editing ? { ...p, ...record } : p))),
      `Plan "${record.name}"`
    );
    setEditing(null);
  };

  const deletePlan = (plan) => {
    if (!window.confirm(`Delete the plan "${plan.name}"? Members who already joined with it are not affected.`)) return;
    updateSection('membershipPlans', (prev) => prev.filter((p) => p.id !== plan.id), `Deleted the plan "${plan.name}"`);
  };

  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  return (
    <>
      {!editing && !(view === 'after' && place.item) && (
        <>
          <PageHeader title="Membership" text="Plans and prices, what students see after applying, and the choices in the form.">
            {view === 'plans' && <Button variant="primary" icon={Plus} onClick={startNew}>Add plan</Button>}
          </PageHeader>
          <Tabs
            label="Part of membership"
            value={view}
            onChange={(id) => setPlace({ tab: 'membership', view: id }, true)}
            items={[
              { id: 'plans', label: 'Plans', count: siteData.membershipPlans.length },
              { id: 'after', label: 'After applying' },
              { id: 'choices', label: 'Form choices' },
            ]}
          />
        </>
      )}

      {view === 'choices' && <ContentForm title="Form choices" section={FORM_CHOICES} setPlace={setPlace} />}
      {view === 'after' && <NextSteps kind="membership" section="membershipPlans" place={place} setPlace={setPlace} />}

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? 'New plan' : 'Edit plan'}
          saveLabel="Save plan"
          onSubmit={handleSave}
          onCancel={() => setEditing(null)}
        >
          <Field label="Plan name" required {...set('name')} />
          <Field
            label="Year of study"
            options={[
              ['', 'All years'],
              ['1st Year', '1st Year'],
              ['2nd Year', '2nd Year'],
              ['3rd Year', '3rd Year'],
              ['4th Year', '4th Year'],
              ...siteData.membershipPlans
                .map((p) => String(p.year || '').trim())
                .filter((y) => y && !['1st Year', '2nd Year', '3rd Year', '4th Year'].includes(y))
                .filter((y, i, arr) => arr.indexOf(y) === i)
                .map((y) => [y, y]),
            ]}
            allowCustom
            customLabel="Choose another…"
            customPlaceholder="e.g. M.Tech, Lateral Entry, Alumni"
            {...set('year')}
          />
          <Field label="Price (₹)" type="number" min={0} required {...set('price')} />
          <Field label="Original price before discount (₹, optional)" type="number" min={0} {...set('mrp')} />
          <Field
            label="Valid for"
            wide
            options={[
              ...[...new Set([1, 2, 3, 4, ...(Number(form.years) ? [Number(form.years)] : [])])].map((n) => [n, `${n} ${n === 1 ? 'year' : 'years'}`]),
              [UNTIL_GRADUATION, 'Until graduation, whatever the year of study'],
            ]}
            note={`Shown as "${planDuration(form)}". New memberships end by it.`}
            {...set('years')}
          />
          <Field label="Description" wide rows={2} {...set('description')} />
          <Field label="Perks (one per line)" wide rows={4} note={`"${planPerks(form)[0]}" is added above them by itself.`} {...set('perksText')} />
          <AfterLine
            kind="membership"
            item={siteData.membershipPlans.find((p) => p.id === editing) || {}}
            isNew={editing === 'new'}
            onOpen={() => setPlace({ tab: 'membership', view: 'after', item: editing }, true) && setEditing(null)}
          />
        </EditorForm>
      )}

      {!editing && view === 'plans' && siteData.membershipPlans.length === 0 && <div className="adm-list"><p className="adm-empty">No plans yet.</p></div>}
      {!editing && view === 'plans' && siteData.membershipPlans.length > 0 && (
        <Arranged rows={siteData.membershipPlans} fields={planFields} placeholder="Search plans" {...WEBSITE_ORDER}>
          {(rows, tools) => (
            <div className="adm-list">
              {rows.map((plan, i) => (
                <div key={plan.id} className="adm-item" data-drag-row>
                  <div className="adm-item-body">
                    <DragHandle
                      name={plan.name}
                      index={i}
                      count={siteData.membershipPlans.length}
                      off={tools.isArranged}
                      onMove={(step) => updateSection('membershipPlans', (prev) => moved(prev, prev.findIndex((p) => p.id === plan.id), step), 'Order of plans')}
                    />
                    <div>
                      <h3>{plan.name}</h3>
                      <div>{[plan.year || 'All years', planDuration(plan)].join(' · ')}</div>
                    </div>
                    <div className="adm-item-price">
                      ₹{plan.price}
                      {plan.mrp > plan.price && <s>₹{plan.mrp}</s>}
                    </div>
                  </div>
                  <EditDelete
                    name={plan.name}
                    onEdit={() => startEdit(plan)}
                    onDelete={() => deletePlan(plan)}
                  />
                </div>
              ))}
            </div>
          )}
        </Arranged>
      )}
    </>
  );
}

const LIVE_STATES = [['live', 'Shown in header', 'ok'], ['hidden', 'Hidden', undefined]];

export function AnnouncementsAdmin({ place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const list = Array.isArray(siteData.announcements) ? siteData.announcements : [];
  const [editing, setEditing] = useState(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    id: '',
    tag: '',
    text: '',
    link: '',
    status: 'active',
  });

  const startNew = () => {
    setFormError('');
    setEditing('new');
    setForm({
      id: `ann-${Date.now()}`,
      tag: '',
      text: '',
      link: '',
      status: 'active',
    });
  };

  const startEdit = (item) => {
    setFormError('');
    setEditing(item.id);
    setForm({
      id: item.id,
      tag: item.tag || '',
      text: item.text || '',
      link: item.link || '',
      status: item.active === false ? 'hidden' : 'active',
    });
  };

  useOpenAtStart(place, setPlace, ({ item }) => {
    const found = list.find((x) => x.id === item);
    if (found) startEdit(found);
    else startNew();
  });

  const handleSave = (e) => {
    e.preventDefault();
    const text = form.text.trim();
    if (!text) {
      setFormError('Please enter the announcement text.');
      return;
    }
    const cleanLink = safeAnnouncementLink(form.link);
    if (cleanLink === null) {
      setFormError('That link will not work. Choose a page, or start the address with https://.');
      return;
    }
    const record = {
      id: form.id,
      tag: form.tag.trim().toUpperCase(),
      text,
      link: cleanLink,
      active: form.status !== 'hidden',
    };
    updateSection('announcements', (prev) => {
      const current = Array.isArray(prev) ? prev : [];
      return editing === 'new'
        ? [record, ...current]
        : current.map((a) => (a.id === editing ? record : a));
    });
    setEditing(null);
    setFormError('');
  };

  const toggleActive = (id) => {
    updateSection('announcements', (prev) =>
      (Array.isArray(prev) ? prev : []).map((a) =>
        a.id === id ? { ...a, active: a.active === false } : a
      )
    );
  };

  const moveItem = (idx, step) => updateSection('announcements', (prev) => moved(Array.isArray(prev) ? prev : [], idx, step), 'Order of announcements');

  const deleteItem = (item) => {
    if (!window.confirm(`Delete the announcement "${item.text}"?`)) return;
    updateSection('announcements', (prev) => (Array.isArray(prev) ? prev : []).filter((a) => a.id !== item.id), 'Deleted an announcement');
  };

  const set = (key) => ({
    value: form[key],
    onChange: (v) => {
      if (formError) setFormError('');
      setForm({ ...form, [key]: v });
    },
  });

  const liveCount = list.filter((a) => a && a.active !== false && String(a.text || '').trim()).length;

  return (
    <>
      {!editing && (
        <>
          <PageHeader
            title="Announcements"
            text={`${liveCount} live of ${list.length}. Manage the continuously scrolling ticker in the website header.`}
          >
            <Button variant="primary" icon={Plus} onClick={startNew}>
              Add announcement
            </Button>
          </PageHeader>

          <section className="adm-ann-preview-card" aria-label="Live header preview">
            <div className="adm-ann-preview-label">Live header preview</div>
            <div className="adm-ann-preview-bar">
              <span className="announcement-trigger adm-ann-preview-trigger">
                <Megaphone className="announcement-trigger-icon" aria-hidden="true" />
                <span>Announcements</span>
              </span>
              <AnnouncementTicker announcements={list} interactive={false} />
            </div>
          </section>
        </>
      )}

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? 'New announcement' : 'Edit announcement'}
          saveLabel="Save announcement"
          onSubmit={handleSave}
          onCancel={() => {
            setEditing(null);
            setFormError('');
          }}
        >
          {formError && (
            <div className="adm-wide p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}
          <Field
            label="Announcement text"
            wide
            required
            rows={2}
            maxLength={200}
            placeholder="e.g. Aavishkar 2027 registrations are now open — register your team today!"
            {...set('text')}
          />
          <Field
            label="Badge / tag (optional)"
            maxLength={20}
            placeholder="e.g. NEW, FEST, WORKSHOP"
            {...set('tag')}
          />
          <Field
            label="Status"
            options={[
              ['active', 'Live (visible in header)'],
              ['hidden', 'Hidden (draft)'],
            ]}
            {...set('status')}
          />
          <LinkField label="Opens when clicked (optional)" wide {...set('link')} />
        </EditorForm>
      )}

      {!editing && list.length === 0 && (
        <div className="adm-list">
          <p className="adm-empty">
            No announcements yet. Click &ldquo;Add announcement&rdquo; to show updates in the header.
          </p>
        </div>
      )}
      {!editing && list.length > 0 && (
        <Arranged rows={list} fields={announcementFields} placeholder="Search announcements" {...WEBSITE_ORDER}>
          {(rows, tools) => (
            <PickList edits className="is-wordy">
              {rows.map((item, idx) => {
                const isLive = item.active !== false;
                return (
                  <PickRow
                    key={item.id}
                    drags
                    name={item.text}
                    className={isLive ? undefined : 'is-off'}
                    title={(
                      <div className="adm-cell-lead">
                        <DragHandle name={`"${item.text}"`} index={idx} count={list.length} off={tools.isArranged} onMove={(step) => moveItem(idx, step)} />
                        <div><strong>{item.text}</strong></div>
                      </div>
                    )}
                    info={(
                      <>
                        {item.tag && <Badge tone="info">{item.tag}</Badge>}
                        <div className="adm-muted">{item.link || 'No link attached'}</div>
                      </>
                    )}
                    status={<StatusSelect name={item.text} value={isLive ? 'live' : 'hidden'} choices={LIVE_STATES} onPick={() => toggleActive(item.id)} />}
                    action={<Button size="sm" icon={Pencil} onClick={() => startEdit(item)} aria-label={`Edit ${item.text}`}>Edit</Button>}
                    button={<Button size="sm" variant="danger" icon={Trash2} onClick={() => deleteItem(item)} aria-label={`Delete ${item.text}`}>Delete</Button>}
                  />
                );
              })}
            </PickList>
          )}
        </Arranged>
      )}
    </>
  );
}

export function DhyuthiAdmin({ showToast, place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const [openId, setOpenId] = useState('');
  const list = getDhyuthiFestEvents(siteData);
  const now = useNow();
  const festName = sharedWords(siteData).fest;
  const switchRegistration = useRegistrationSwitch(showToast);
  const [editing, setEditing] = useState(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({});

  const startNew = () => {
    setFormError('');
    setEditing('new');
    setForm({
      id: `dhy-${Date.now()}`,
      title: '',
      description: '',
      link: '/fest-registrations',
      linkLabel: 'Register Now',
      startDate: '',
      endDate: '',
      startTime: '',
      endTime: '',
      venue: '',
      registrationDeadline: '',
      minTeam: 1,
      maxTeam: 4,
      standardFee: 100,
      planDiscounts: {},
      prizePool: '',
      tracksText: '',
      rulesText: 'Carry valid college ID card.\nReport 15 mins before event start.',
      defaultSlot: '',
      groupLinks: [],
      instructions: '',
      registrationOpen: true,
      formConfig: normalizeFormConfig({ minTeam: 1, maxTeam: 4 }),
      customFields: [],
      images: [],
    });
  };

  // The list shows an event with the date and place of its calendar event. The form has what is saved here.
  const startEdit = ({ id }) => {
    const item = siteData.dhyuthiEvents.find((x) => x.id === id);
    setFormError('');
    setEditing(item.id);
    setForm({
      id: item.id,
      title: item.title || item.name || '',
      description: item.description || '',
      link: item.link || '/fest-registrations',
      linkLabel: item.linkLabel || 'Register Now',
      startDate: item.startDate || '',
      endDate: item.endDate || '',
      eventDateText: item.eventDateText || '',
      startTime: item.startTime || '',
      endTime: item.endTime || '',
      time: item.time || '',
      venue: item.venue || '',
      registrationDeadline: item.registrationDeadline || '',
      minTeam: Number(item.minTeam) || 1,
      maxTeam: Number(item.maxTeam) || 4,
      isfFee: item.isfFee,
      standardFee: Number(item.standardFee) || 0,
      planDiscounts: item.planDiscounts || {},
      prizePool: item.prizePool || '',
      tracksText: Array.isArray(item.tracks) ? item.tracks.join(', ') : '',
      rulesText: Array.isArray(item.rules) ? item.rules.join('\n') : '',
      defaultSlot: item.defaultSlot || '',
      groupLinks: groupLinksForEditor(
        item.groupLinks,
        '',
        `Join ${item.title || 'Event'} WhatsApp Group`
      ),
      instructions: item.instructions || '',
      registrationOpen: item.registrationOpen !== false,
      formConfig: normalizeFormConfig(item),
      customFields: normalizeCustomFields(item.customFields).map((f) => ({
        ...f,
        optionsText: (f.options || []).join(', '),
      })),
      images: Array.isArray(item.images) ? item.images : [],
    });
  };

  useOpenAtStart(place, setPlace, ({ item }) => {
    const found = list.find((x) => x.id === item);
    if (found) startEdit(found);
    else startNew();
  });

  const setFc = (key, val) => {
    setForm((prev) => ({
      ...prev,
      formConfig: { ...normalizeFormConfig(prev), [key]: val },
    }));
  };

  const handleSave = (e) => {
    e.preventDefault();
    const title = form.title.trim();
    const description = form.description.trim();
    if (!title) {
      setFormError('Please enter an event title.');
      return;
    }
    if (!description) {
      setFormError('Please enter an event description.');
      return;
    }
    const cleanLink = safeAnnouncementLink(form.link);
    if (cleanLink === null) {
      setFormError('That link will not work. Choose a page, or start the address with https://.');
      return;
    }
    const minTeam = Math.max(1, Number(form.minTeam) || 1);
    const maxTeam = Math.max(minTeam, Number(form.maxTeam) || minTeam);
    const stdFee = Math.max(0, Number(form.standardFee) || 0);
    const mergedDiscounts = {
      ...(form.planDiscounts || {}),
      ...buildNormalizedPlanDiscounts(
        siteData.membershipPlans || [],
        { standardFee: stdFee, isfFee: form.isfFee, planDiscounts: form.planDiscounts },
        { defaultMode: 'free' }
      ),
    };
    const record = {
      id: form.id,
      title,
      description,
      link: cleanLink || '/fest-registrations',
      linkLabel: form.linkLabel.trim() || 'Register Now',
      startDate: form.startDate || '',
      endDate: form.endDate || '',
      eventDateText: form.startDate ? '' : (form.eventDateText || '').trim(),
      startTime: form.startTime || '',
      endTime: form.endTime || '',
      time: form.startTime ? '' : (form.time || '').trim(),
      venue: form.venue.trim(),
      registrationDeadline: form.registrationDeadline || '',
      minTeam,
      maxTeam,
      standardFee: stdFee,
      planDiscounts: mergedDiscounts,
      prizePool: form.prizePool.trim(),
      tracks: form.tracksText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      rules: form.rulesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      defaultSlot: form.defaultSlot.trim(),
      groupLinks: normalizeGroupLinks(form.groupLinks, '', `Join ${title} WhatsApp Group`),
      instructions: form.instructions.trim(),
      registrationOpen: form.registrationOpen !== false,
      formConfig: {
        showTeamName: form.formConfig?.showTeamName !== false,
        requireTeamName: Boolean(form.formConfig?.requireTeamName),
        showCollege: form.formConfig?.showCollege !== false,
        requireCollege: form.formConfig?.requireCollege !== false,
        showTrack: form.formConfig?.showTrack !== false,
        requireTrack: form.formConfig?.requireTrack !== false,
        showTeammates: form.formConfig?.showTeammates !== false,
      },
      customFields: normalizeCustomFields(form.customFields),
      images: (form.images || []).filter(Boolean),
    };
    updateSection('dhyuthiEvents', (prev) => {
      const current = Array.isArray(prev) ? prev : [];
      return editing === 'new'
        ? [...current, record]
        : current.map((ev) => (ev.id === editing ? { ...record, tag: ev.tag } : ev));
    });
    setEditing(null);
    setFormError('');
  };

  const moveItem = (id, step) => updateSection('dhyuthiEvents', (prev) => moved(prev, prev.findIndex((x) => x.id === id), step), `Order of ${festName} events`);

  const deleteItem = (item) => {
    if (!window.confirm(`Delete "${item.title}"? Students who already registered stay in Fest registrations.`)) return;
    updateSection('dhyuthiEvents', (prev) => (Array.isArray(prev) ? prev : []).filter((ev) => ev.id !== item.id), `Deleted "${item.title}"`);
  };

  const set = (key) => ({
    value: form[key],
    onChange: (v) => {
      if (formError) setFormError('');
      setForm({ ...form, [key]: v });
    },
  });
  // The same event on the Events page: it has the date, time and place
  const twin = twinOf(siteData, form.id);
  const prize = <Field label="Prize pool (optional)" wide={Boolean(twin)} placeholder="e.g. ₹10,000 + Certificates" {...set('prizePool')} />;

  return (
    <>
      {!editing && (
        <>
          <PageHeader
            title={`${festName} fest`}
            text="These events are shown on the Home page and on Fest Registrations."
          >
            <Button icon={Pencil} onClick={() => setPlace({ tab: 'pages', page: 'home', section: 'fest' })}>Fest name</Button>
            <Button variant="primary" icon={Plus} onClick={startNew}>
              Add {festName} event
            </Button>
          </PageHeader>
        </>
      )}

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? `New ${festName} event` : `Edit ${form.title || 'event'}`}
          saveLabel="Save event"
          onSubmit={handleSave}
          onCancel={() => {
            setEditing(null);
            setFormError('');
          }}
        >
          {formError && (
            <div className="adm-wide p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          <h4 className="adm-section-title adm-wide">Showcase Details (Home page &amp; Fest card)</h4>
          <Field
            label="Event title"
            wide
            required
            maxLength={80}
            placeholder="e.g. Quiz Zap"
            {...set('title')}
          />
          <Field
            label="Description"
            wide
            required
            rows={4}
            maxLength={800}
            placeholder="Describe the event format and challenge..."
            {...set('description')}
          />
          <LinkField label="Button opens" {...set('link')} />
          <Field
            label="Button text"
            maxLength={40}
            placeholder="Register Now"
            {...set('linkLabel')}
          />
          <div className="adm-wide">
            <MultiImagePickerField
              label="Event photos (the first 3 are shown on Home)"
              images={form.images || []}
              onChange={(imgs) => setForm({ ...form, images: imgs })}
            />
          </div>

          <h4 className="adm-section-title adm-wide">Registration Details (/fest-registrations)</h4>
          {twin ? (
            <TypedElsewhere label="Date, time, venue and last day to register" button="Change in Events" onOpen={() => setPlace({ tab: 'events', item: twin.id }, true)}>
              {[formatEventDate(twin) || 'No date yet', formatEventTime(twin), twin.venue].filter(Boolean).join(' · ')}
            </TypedElsewhere>
          ) : (
            <ScheduleFields form={form} setForm={setForm} now={now} />
          )}
          {twin ? (
            <Field
              label="Registrations"
              options={[['open', 'Open'], ['closed', 'Closed']]}
              value={form.registrationOpen === false ? 'closed' : 'open'}
              onChange={(to) => setForm({ ...form, registrationOpen: to !== 'closed' })}
            />
          ) : (
            <RegistrationFields form={form} setForm={setForm} />
          )}
          <Field label="Fee (₹)" type="number" min={0} {...set('standardFee')} />
          {!twin && prize}
          <Field label="Smallest team" type="number" min={1} {...set('minTeam')} />
          <Field label="Largest team" type="number" min={1} note={`Shown as "${teamSizeText(form)}"`} {...set('maxTeam')} />
          {twin && prize}
          <PlanDiscountsEditor
            plans={siteData.membershipPlans || []}
            standardFee={form.standardFee}
            isfFee={form.isfFee}
            planDiscounts={form.planDiscounts || {}}
            onChange={(next) => setForm({ ...form, planDiscounts: next })}
          />
          <Field
            label="Tracks / categories (optional, comma-separated)"
            wide
            placeholder="e.g. Hardware, Software, General"
            {...set('tracksText')}
          />
          <Field
            label="Rules & guidelines (optional, one per line)"
            wide
            rows={3}
            placeholder={"Carry valid college ID card.\nReport 15 mins before event start."}
            {...set('rulesText')}
          />

          <h4 className="adm-section-title adm-wide">Registration Form Fields (Unique to this event)</h4>
          <p className="adm-muted adm-wide" style={{ marginTop: '-0.35rem' }}>
            <strong>Team Leader Name, Roll No., Email &amp; Mobile</strong> are always collected (needed for entry QR &amp; member discounts). Toggle optional built-in fields and add custom questions below.
          </p>

          <div className="adm-wide adm-form-toggles">
            {[
              { key: 'showTeamName', reqKey: 'requireTeamName', label: 'Team Name' },
              { key: 'showCollege', reqKey: 'requireCollege', label: 'College Name' },
              { key: 'showTrack', reqKey: 'requireTrack', label: 'Track dropdown (when tracks listed)' },
              { key: 'showTeammates', reqKey: null, label: 'Teammates list (when max team > 1)' },
            ].map((item) => {
              const shown = form.formConfig?.[item.key] !== false;
              return (
                <div key={item.key} className="adm-form-toggle-row">
                  <label className="adm-check">
                    <input
                      type="checkbox"
                      checked={shown}
                      onChange={(e) => setFc(item.key, e.target.checked)}
                    />
                    <strong>{item.label}</strong>
                  </label>
                  {item.reqKey && (
                    <label className="adm-check">
                      <input
                        type="checkbox"
                        disabled={!shown}
                        checked={shown && Boolean(form.formConfig?.[item.reqKey])}
                        onChange={(e) => setFc(item.reqKey, e.target.checked)}
                      />
                      <span>Required</span>
                    </label>
                  )}
                </div>
              );
            })}
          </div>

          <CustomFieldsEditor
            fields={form.customFields}
            onChange={(customFields) => setForm((prev) => ({ ...prev, customFields }))}
            empty="No custom fields yet. Add fields like “Pitch Deck URL”, “Bot Weight (kg)”, or “Branch”."
          />

          <h4 className="adm-section-title adm-wide">After registration (only registered students see this)</h4>
          <Field label="Default slot or batch (optional)" wide placeholder="e.g. Slot A · 10:00 AM, Lab 204" {...set('defaultSlot')} />
          <GroupLinksEditor
            links={form.groupLinks || []}
            onChange={(next) => setForm({ ...form, groupLinks: next })}
            title="Links"
            labelPlaceholder={`e.g. Join ${form.title || 'event'} WhatsApp group`}
          />
          <Field
            label="Important instructions (optional)"
            wide
            rows={2}
            placeholder="e.g. Join the group before Friday and bring a laptop."
            {...set('instructions')}
          />
        </EditorForm>
      )}

      {!editing && list.length === 0 && (
        <div className="adm-list">
          <p className="adm-empty">
            No {festName} events yet. Click &ldquo;Add {festName} event&rdquo; to post one.
          </p>
        </div>
      )}
      {!editing && list.length > 0 && (
        <Arranged rows={list} fields={eventFields({ now })} placeholder="Search by name, venue or prizes" {...WEBSITE_ORDER}>
          {(rows, tools) => (
            <PickList edits>
              {rows.map((item, idx) => {
                const imgs = item.images;
                const discounts = (siteData.membershipPlans || [])
                  .map((p) => {
                    const pp = computeFestPlanPricing(item, p.id);
                    return pp.hasDiscount && `${p.year || p.name}: ${pp.finalFee === 0 ? 'Free' : `₹${pp.finalFee}`}`;
                  })
                  .filter(Boolean);
                const isOpen = openId === item.id;
                return (
                  <PickRow
                    key={item.id}
                    drags
                    name={item.title}
                    title={(
                      <div className="adm-cell-lead">
                        <DragHandle name={`"${item.title}"`} index={idx} count={list.length} off={tools.isArranged} onStart={() => setOpenId('')} onMove={(step) => moveItem(item.id, step)} />
                        {imgs[0] && <img src={imgs[0]} alt="" />}
                        <div>
                          <strong>{item.title}</strong>
                          <div className="adm-muted">{[item.date, item.venue].filter(Boolean).join(' · ')}</div>
                        </div>
                      </div>
                    )}
                    info={(
                      <>
                        <div className="adm-cell-line">
                          <strong>{item.standardFee > 0 ? `₹${item.standardFee}` : 'Free'}</strong>
                          <span className="adm-muted">{item.teamSize}</span>
                        </div>
                        <div className="adm-muted">{[...discounts, `${imgs.length} ${imgs.length === 1 ? 'photo' : 'photos'}`].join(' · ')}</div>
                      </>
                    )}
                    status={<RegistrationSelect event={item} onSwitch={switchRegistration} />}
                    action={<Button size="sm" icon={Pencil} onClick={() => startEdit(item)} aria-label={`Edit ${item.title}`}>Edit</Button>}
                    open={isOpen}
                    onOpen={() => setOpenId(isOpen ? '' : item.id)}
                  >
                    <EventPanel
                      event={item}
                      feedbackId={item.id}
                      onRegistrations={() => setPlace({ tab: 'registrations', event: item.id })}
                      onDelete={() => deleteItem(item)}
                      setPlace={setPlace}
                    />
                  </PickRow>
                );
              })}
            </PickList>
          )}
        </Arranged>
      )}
    </>
  );
}
