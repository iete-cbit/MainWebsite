import React, { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CheckCircle2, Eye, EyeOff, Images, Megaphone, MessageCircle, Pencil, Plus, Trash2, XCircle } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import {
  buildNormalizedPlanDiscounts,
  computeFestPlanPricing,
} from '../../utils/pricing';
import {
  DEFAULT_FEST_NAME,
  CUSTOM_FIELD_TYPES,
  normalizeFormConfig,
  normalizeCustomFields,
} from '../../utils/dhyuthi';
import { PlanDiscountsEditor } from './AdminCatalogEditors';
import { AnnouncementTicker, safeAnnouncementLink } from '../AnnouncementBar';
import ImagePickerField from './ImagePickerField';
import MultiImagePickerField from './MultiImagePickerField';
import GroupLinksEditor from './GroupLinksEditor';
import NextStepsForm from './NextStepsForm';
import { groupLinksForEditor, normalizeGroupLinks } from '../../utils/groupLinks';
import { uniqueSlug } from '../../utils/siteLayout';
import ContentForm from './ContentForm';
import { LinkField } from './SchemaForm';
import { Actions, Badge, Button, EditDelete, EditorForm, Field, MoveButtons, PageHeader, Tabs, moved, useOpenAtStart } from './AdminUI';
import { EventQrButton } from './QrCodes';

export function WingsAdmin({ place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const [selectedSlug, setSelectedSlug] = useState(siteData.projectWings[0]?.slug || '');
  const [editingWing, setEditingWing] = useState(false);
  const [newWingMode, setNewWingMode] = useState(false);
  const [editingProject, setEditingProject] = useState(null);

  const wing =
    siteData.projectWings.find((w) => w.slug === selectedSlug) || siteData.projectWings[0];

  const [wingForm, setWingForm] = useState({
    slug: '',
    code: '',
    name: '',
    shortName: '',
    tagline: '',
    lead: '',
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
        code: `WING 0${siteData.projectWings.length + 1}`,
        name: '',
        shortName: '',
        tagline: '',
        lead: '',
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
      code: wingForm.code,
      name: wingForm.name,
      shortName: wingForm.shortName || wingForm.name,
      tagline: wingForm.tagline,
      lead: wingForm.lead,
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
      (prev) => (newWingMode ? [...prev, record] : prev.map((w) => (w.slug === wing.slug ? { ...record, projects: w.projects } : w))),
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
  const moveWing = (step) =>
    updateSection('projectWings', (prev) => moved(prev, prev.findIndex((w) => w.slug === wing.slug), step), 'Order of the wings');
  const wingAt = siteData.projectWings.indexOf(wing);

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
          <Field label="Wing lead" {...setW('lead')} />
          <Field label="Lab" {...setW('lab')} />
          <Field label="Weekly session" wide={!newWingMode} placeholder="e.g. Fridays · 3:30 PM" {...setW('meetingTime')} />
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
              <Button size="sm" icon={ArrowLeft} disabled={wingAt === 0} onClick={() => moveWing(-1)}>Earlier</Button>
              <Button size="sm" icon={ArrowRight} disabled={wingAt === siteData.projectWings.length - 1} onClick={() => moveWing(1)}>Later</Button>
            </Actions>
          </div>
          {wing.projects.length === 0 && <p className="adm-empty">No projects in this wing yet.</p>}
          {wing.projects.map((p, i) => (
            <div key={p.id} className="adm-item">
              <div className="adm-item-body">
                <MoveButtons
                  name={p.title}
                  index={i}
                  count={wing.projects.length}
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
    </>
  );
}

export function DirectoryAdmin({ place, setPlace }) {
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

  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  return (
    <>
      {!editing && (
        <PageHeader title="People" text="Committee members and alumni listed on the Chat with a Student page.">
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
            options={[
              ...new Set([
                'VLSI & Silicon',
                'Embedded & IoT',
                'RF & Telecom',
                'Higher Studies / MS / GATE',
                ...siteData.directory.map((p) => p.wing),
              ].filter(Boolean)),
            ]}
            allowCustom
            customLabel="Choose another…"
            customPlaceholder="e.g. AI & ML, Robotics, Cyber Security"
            {...set('wing')}
          />
          <Field label="LinkedIn" type="url" {...set('linkedin')} />
          <Field label="Instagram" type="url" {...set('instagram')} />
          <Field label="Email (private)" type="email" note="For chat messages, and for team heads and other Core Committee members to sign in to the interviews. Visitors never see it." {...set('email')} />
          <Field label="Ask me about (separate with commas)" wide {...set('topicsText')} />
          <Field label="Short bio" wide rows={3} {...set('bio')} />
        </EditorForm>
      )}

      {!editing && <div className="adm-list">
        {siteData.directory.length === 0 && <p className="adm-empty">Nobody is listed yet.</p>}
        {siteData.directory.map((person, i) => (
          <div key={person.id} className="adm-item">
            <div className="adm-item-body">
              <MoveButtons
                name={person.name}
                index={i}
                count={siteData.directory.length}
                onMove={(step) => updateSection('directory', (prev) => moved(prev, prev.findIndex((p) => p.id === person.id), step), 'Order of people')}
              />
              {person.photo && <img src={person.photo} alt="" />}
              <div>
                <h3>{person.name}</h3>
                <div>{person.title}</div>
                <div>{[person.batch, person.email].filter(Boolean).join(' · ')}</div>
              </div>
              <Badge tone={person.roleType === 'Alumni' ? undefined : 'info'}>{person.roleType}</Badge>
            </div>
            <EditDelete name={person.name} onEdit={() => startEdit(person)} onDelete={() => deletePerson(person)} />
          </div>
        ))}
      </div>}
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
  const [form, setForm] = useState({
    id: '',
    year: '2nd Year',
    name: '',
    duration: '',
    price: 813,
    mrp: '',
    badge: '',
    description: '',
    perksText: '',
    whatsappLink: '',
    groupLinks: [],
    instructions: '',
  });
  const startNew = () => {
    setEditing('new');
    setForm({
      id: `isf-${Date.now()}`,
      year: '2nd Year',
      name: '',
      duration: '1 Year',
      price: 500,
      mrp: '',
      badge: '',
      description: '',
      perksText: 'Member discounts on fest events\nJoin project wings & pitch projects',
      whatsappLink: '',
      groupLinks: [],
      instructions: '',
    });
  };

  const startEdit = (plan) => {
    setEditing(plan.id);
    setForm({
      ...plan,
      year: plan.year || '',
      mrp: plan.mrp ?? '',
      perksText: plan.perks.join('\n'),
      whatsappLink: plan.whatsappLink || '',
      groupLinks: groupLinksForEditor(
        plan.groupLinks,
        plan.whatsappLink,
        plan.name ? `Join ${plan.name} WhatsApp Group` : 'Join Members WhatsApp Group'
      ),
      instructions: plan.instructions || '',
    });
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
      duration: form.duration,
      price: Number(form.price) || 0,
      mrp: form.mrp !== '' && form.mrp !== null && Number(form.mrp) > Number(form.price) ? Number(form.mrp) : undefined,
      badge: form.badge || (form.year ? form.year.toUpperCase() : ''),
      description: form.description,
      perks: form.perksText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      whatsappLink: normalizeGroupLinks(form.groupLinks, '', 'Join Members WhatsApp Group')[0]?.url || '',
      groupLinks: normalizeGroupLinks(form.groupLinks, '', 'Join Members WhatsApp Group'),
      instructions: (form.instructions || '').trim(),
    };
    updateSection(
      'membershipPlans',
      (prev) => (editing === 'new' ? [...prev, record] : prev.map((p) => (p.id === editing ? record : p))),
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
      {!editing && (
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
      {view === 'after' && (
        <NextStepsForm
          prefix="membership"
          title="After applying"
          note="Shown on the confirmation page right after a student applies. A plan can also have its own links."
          linkName="Join IETE–ISF Members WhatsApp Group"
          placeholder="e.g. Check your portal for your interview date & time."
        />
      )}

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
          <Field label="Duration" {...set('duration')} />
          <Field label="Badge" {...set('badge')} />
          <Field label="Description" wide rows={2} {...set('description')} />
          <Field label="Perks (one per line)" wide rows={4} {...set('perksText')} />
          <h4 className="adm-section-title adm-wide">After application (optional plan-specific links &amp; notes)</h4>
          <GroupLinksEditor
            links={form.groupLinks || []}
            onChange={(next) => setForm({ ...form, groupLinks: next })}
            labelPlaceholder="e.g. Join 2nd Year Members WhatsApp Group"
          />
          <Field
            label="Important instructions for this plan (optional)"
            wide
            rows={2}
            placeholder="e.g. 2nd Year orientation schedule & interview details."
            {...set('instructions')}
          />
        </EditorForm>
      )}

      {!editing && view === 'plans' && <div className="adm-list">
        {siteData.membershipPlans.length === 0 && <p className="adm-empty">No plans yet.</p>}
        {siteData.membershipPlans.map((plan, i) => (
          <div key={plan.id} className="adm-item">
            <div className="adm-item-body">
              <MoveButtons
                name={plan.name}
                index={i}
                count={siteData.membershipPlans.length}
                onMove={(step) => updateSection('membershipPlans', (prev) => moved(prev, prev.findIndex((p) => p.id === plan.id), step), 'Order of plans')}
              />
              <div>
                <h3>{plan.name}</h3>
                <div>{[plan.year || 'All years', plan.duration].filter(Boolean).join(' · ')}</div>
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
      </div>}
    </>
  );
}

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

  const moveItem = (idx, delta) => {
    updateSection('announcements', (prev) => {
      const current = [...(Array.isArray(prev) ? prev : [])];
      const target = idx + delta;
      if (target < 0 || target >= current.length) return current;
      const [moved] = current.splice(idx, 1);
      current.splice(target, 0, moved);
      return current;
    });
  };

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

      {!editing && <div className="adm-list">
        {list.length === 0 && (
          <p className="adm-empty">
            No announcements yet. Click &ldquo;Add announcement&rdquo; to show updates in the header.
          </p>
        )}
        {list.map((item, idx) => {
          const isLive = item.active !== false;
          return (
            <div key={item.id} className={`adm-item${isLive ? '' : ' adm-ann-hidden'}`}>
              <div className="adm-item-body">
                <div className="adm-ann-order">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    aria-label={`Move "${item.text}" up`}
                    title="Move up"
                    className="adm-ann-move"
                  >
                    <ArrowUp aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === list.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    aria-label={`Move "${item.text}" down`}
                    title="Move down"
                    className="adm-ann-move"
                  >
                    <ArrowDown aria-hidden="true" />
                  </button>
                </div>
                <div>
                  <h3>{item.text}</h3>
                  <div>{item.link || 'No link attached'}</div>
                  <div className="adm-ann-badges">
                    {item.tag && <Badge tone="info">{item.tag}</Badge>}
                    <Badge tone={isLive ? 'ok' : undefined}>
                      {isLive ? 'Live' : 'Hidden'}
                    </Badge>
                  </div>
                </div>
              </div>
              <Actions>
                <Button size="sm" icon={Pencil} onClick={() => startEdit(item)} aria-label={`Edit ${item.text}`}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Trash2}
                  onClick={() => deleteItem(item)}
                  aria-label={`Delete ${item.text}`}
                >
                  Delete
                </Button>
                <Button
                  size="sm"
                  icon={isLive ? EyeOff : Eye}
                  onClick={() => toggleActive(item.id)}
                >
                  {isLive ? 'Hide from header' : 'Show in header'}
                </Button>
              </Actions>
            </div>
          );
        })}
      </div>}
    </>
  );
}

export function DhyuthiAdmin({ showToast, place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const list = Array.isArray(siteData.dhyuthiEvents) ? siteData.dhyuthiEvents : [];
  const [editing, setEditing] = useState(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    id: '',
    title: '',
    tag: '',
    description: '',
    link: '/fest-registrations',
    linkLabel: 'Register Now',
    festName: DEFAULT_FEST_NAME,
    badge: '',
    date: '',
    time: '',
    venue: '',
    teamSize: '1 – 4 Members',
    minTeam: 1,
    maxTeam: 4,
    isfFee: 0,
    standardFee: 100,
    planDiscounts: {},
    prizePool: '',
    tracksText: '',
    rulesText: '',
    defaultSlot: '',
    whatsappLink: '',
    groupLinks: [],
    instructions: '',
    registrationOpen: true,
    formConfig: normalizeFormConfig({ minTeam: 1, maxTeam: 4 }),
    customFields: [],
    images: [],
  });

  const startNew = () => {
    setFormError('');
    setEditing('new');
    setForm({
      id: `dhy-${Date.now()}`,
      title: '',
      tag: 'DHYUTHI Event',
      description: '',
      link: '/fest-registrations',
      linkLabel: 'Register Now',
      festName: DEFAULT_FEST_NAME,
      badge: 'DHYUTHI EVENT',
      date: '',
      time: '',
      venue: `CBIT ${siteData.siteDetails.desk}`,
      teamSize: '1 – 4 Members',
      minTeam: 1,
      maxTeam: 4,
      isfFee: 0,
      standardFee: 100,
      planDiscounts: {},
      prizePool: '',
      tracksText: '',
      rulesText: 'Carry valid college ID card.\nReport 15 mins before event start.',
      defaultSlot: '',
      whatsappLink: '',
      groupLinks: [],
      instructions: '',
      registrationOpen: true,
      formConfig: normalizeFormConfig({ minTeam: 1, maxTeam: 4 }),
      customFields: [],
      images: [],
    });
  };

  const startEdit = (item) => {
    setFormError('');
    setEditing(item.id);
    setForm({
      id: item.id,
      title: item.title || item.name || '',
      tag: item.tag || '',
      description: item.description || '',
      link: item.link || '/fest-registrations',
      linkLabel: item.linkLabel || 'Register Now',
      festName: item.festName || DEFAULT_FEST_NAME,
      badge: item.badge || '',
      date: item.date || '',
      time: item.time || '',
      venue: item.venue || '',
      teamSize: item.teamSize || '',
      minTeam: Number(item.minTeam) || 1,
      maxTeam: Number(item.maxTeam) || 4,
      isfFee: Number(item.isfFee) || 0,
      standardFee: Number(item.standardFee) || 0,
      planDiscounts: item.planDiscounts || {},
      prizePool: item.prizePool || '',
      tracksText: Array.isArray(item.tracks) ? item.tracks.join(', ') : '',
      rulesText: Array.isArray(item.rules) ? item.rules.join('\n') : '',
      defaultSlot: item.defaultSlot || '',
      whatsappLink: item.whatsappLink || '',
      groupLinks: groupLinksForEditor(
        item.groupLinks,
        item.whatsappLink,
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

  const toggleRegistration = (item) => {
    const nextOpen = item.registrationOpen === false;
    updateSection('dhyuthiEvents', (prev) =>
      (Array.isArray(prev) ? prev : []).map((ev) =>
        ev.id === item.id ? { ...ev, registrationOpen: nextOpen } : ev
      )
    );
    showToast?.(
      nextOpen
        ? `Registrations reopened for "${item.title}".`
        : `Registrations stopped for "${item.title}".`
    );
  };

  const addCustomField = () => {
    setForm((prev) => ({
      ...prev,
      customFields: [
        ...(prev.customFields || []),
        {
          id: `cf_${Date.now()}`,
          label: '',
          type: 'text',
          required: false,
          placeholder: '',
          optionsText: '',
        },
      ],
    }));
  };

  const updateCustomField = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      customFields: (prev.customFields || []).map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    }));
  };

  const moveCustomField = (idx, delta) => {
    setForm((prev) => {
      const next = [...(prev.customFields || [])];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, customFields: next };
    });
  };

  const removeCustomField = (idx) => {
    setForm((prev) => ({
      ...prev,
      customFields: (prev.customFields || []).filter((_, i) => i !== idx),
    }));
  };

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
    const isfFeeNum = Math.max(0, Number(form.isfFee) || 0);
    const mergedDiscounts = {
      ...(form.planDiscounts || {}),
      ...buildNormalizedPlanDiscounts(siteData.membershipPlans || [], {
        standardFee: stdFee,
        isfFee: isfFeeNum,
        planDiscounts: form.planDiscounts,
      }),
    };
    const record = {
      id: form.id,
      title,
      tag: form.tag.trim(),
      description,
      link: cleanLink || '/fest-registrations',
      linkLabel: form.linkLabel.trim() || 'Register Now',
      festName: form.festName.trim() || DEFAULT_FEST_NAME,
      badge: form.badge.trim(),
      date: form.date.trim(),
      time: form.time.trim(),
      venue: form.venue.trim(),
      teamSize: form.teamSize.trim(),
      minTeam,
      maxTeam,
      isfFee: isfFeeNum,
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
      whatsappLink: normalizeGroupLinks(form.groupLinks, '', `Join ${title} WhatsApp Group`)[0]?.url || '',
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
        : current.map((ev) => (ev.id === editing ? record : ev));
    });
    setEditing(null);
    setFormError('');
  };

  const moveItem = (idx, delta) => {
    updateSection('dhyuthiEvents', (prev) => {
      const current = [...(Array.isArray(prev) ? prev : [])];
      const target = idx + delta;
      if (target < 0 || target >= current.length) return current;
      const [moved] = current.splice(idx, 1);
      current.splice(target, 0, moved);
      return current;
    });
  };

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

  return (
    <>
      {!editing && (
        <>
          <PageHeader
            title="DHYUTHI fest"
            text="These events are shown on the Home page and on Fest Registrations."
          >
            <Button variant="primary" icon={Plus} onClick={startNew}>
              Add DHYUTHI event
            </Button>
          </PageHeader>
        </>
      )}

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? 'New DHYUTHI event' : `Edit ${form.title || 'event'}`}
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
            required
            maxLength={80}
            placeholder="e.g. Quiz Zap"
            {...set('title')}
          />
          <Field
            label="Subtitle / tag (optional)"
            maxLength={60}
            placeholder="e.g. DHYUTHI Event · Rapid-Fire Quiz"
            {...set('tag')}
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
          <Field label="Fest name" placeholder={DEFAULT_FEST_NAME} {...set('festName')} />
          <Field
            label="Registrations status"
            options={[
              ['open', 'Accepting registrations'],
              ['closed', 'Stopped (closed)'],
            ]}
            value={form.registrationOpen === false ? 'closed' : 'open'}
            onChange={(val) => setForm({ ...form, registrationOpen: val !== 'closed' })}
          />
          <Field label="Prize pool (optional)" placeholder="e.g. ₹10,000 + Certificates" {...set('prizePool')} />
          <Field label="Date (optional)" placeholder="e.g. 24 Feb 2027" {...set('date')} />
          <Field label="Time (optional)" placeholder="e.g. 10:00 AM – 01:00 PM" {...set('time')} />
          <Field label="Venue (optional)" wide placeholder="e.g. CBIT ECE Block" {...set('venue')} />
          <div className="adm-fields adm-fields--3 adm-wide">
            <Field label="Smallest team" type="number" min={1} {...set('minTeam')} />
            <Field label="Largest team" type="number" min={1} {...set('maxTeam')} />
            <Field label="Team size shown" placeholder="e.g. 2 – 4 Members" {...set('teamSize')} />
          </div>
          <Field label="Default member fee (₹)" type="number" min={0} {...set('isfFee')} />
          <Field label="Non-member fee (₹)" type="number" min={0} {...set('standardFee')} />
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

          <div className="adm-wide adm-cf-list">
            <div className="adm-cf-head">
              <span className="adm-label">Custom fields ({(form.customFields || []).length})</span>
              <Button size="sm" icon={Plus} disabled={(form.customFields || []).length >= 25} data-changes onClick={addCustomField}>
                Add field
              </Button>
            </div>
            {(form.customFields || []).length === 0 && (
              <p className="adm-muted">No custom fields yet. Add fields like &ldquo;Pitch Deck URL&rdquo;, &ldquo;Bot Weight (kg)&rdquo;, or &ldquo;Branch&rdquo;.</p>
            )}
            {(form.customFields || []).map((cf, idx) => (
              <div key={cf.id || idx} className="adm-cf-card">
                <div className="adm-fields adm-fields--3">
                  <Field
                    label="Field label"
                    placeholder="e.g. Startup Pitch Deck URL"
                    value={cf.label}
                    onChange={(v) => updateCustomField(idx, { label: v })}
                  />
                  <Field
                    label="Input type"
                    options={CUSTOM_FIELD_TYPES}
                    value={cf.type}
                    onChange={(v) => updateCustomField(idx, { type: v })}
                  />
                  {cf.type === 'select' ? (
                    <Field
                      label="Options (comma-separated)"
                      placeholder="e.g. Beginner, Intermediate, Pro"
                      value={cf.optionsText ?? (cf.options || []).join(', ')}
                      onChange={(v) => updateCustomField(idx, { optionsText: v })}
                    />
                  ) : cf.type === 'checkbox' ? (
                    <div className="adm-cf-placeholder-note">Tick-box confirmation field</div>
                  ) : (
                    <Field
                      label="Placeholder (optional)"
                      placeholder="e.g. Paste Google Drive link"
                      value={cf.placeholder || ''}
                      onChange={(v) => updateCustomField(idx, { placeholder: v })}
                    />
                  )}
                </div>
                <div className="adm-cf-actions">
                  <label className="adm-check">
                    <input
                      type="checkbox"
                      checked={Boolean(cf.required)}
                      onChange={(e) => updateCustomField(idx, { required: e.target.checked })}
                    />
                    Required
                  </label>
                  <div className="adm-cf-btns">
                    <button
                      type="button"
                      className="adm-ann-move"
                      disabled={idx === 0}
                      data-changes
                      onClick={() => moveCustomField(idx, -1)}
                      title="Move up"
                      aria-label="Move field up"
                    >
                      <ArrowUp aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="adm-ann-move"
                      disabled={idx === (form.customFields || []).length - 1}
                      data-changes
                      onClick={() => moveCustomField(idx, 1)}
                      title="Move down"
                      aria-label="Move field down"
                    >
                      <ArrowDown aria-hidden="true" />
                    </button>
                    <Button
                      size="icon"
                      variant="danger"
                      icon={Trash2}
                      title="Remove field"
                      aria-label="Remove field"
                      data-changes
                      onClick={() => removeCustomField(idx)}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <h4 className="adm-section-title adm-wide">After registration (only shown on the Next Steps page)</h4>
          <Field label="Default slot or batch (optional)" wide placeholder="e.g. Slot A · 10:00 AM, Lab 204" {...set('defaultSlot')} />
          <GroupLinksEditor
            links={form.groupLinks || []}
            onChange={(next) => setForm({ ...form, groupLinks: next })}
            labelPlaceholder={`e.g. Join ${form.title || 'event'} WhatsApp group`}
          />
          <Field
            label="Important instructions for registered students (optional)"
            wide
            rows={2}
            placeholder="e.g. Join the group before Friday, bring a laptop, and report at the ECE desk."
            {...set('instructions')}
          />
        </EditorForm>
      )}

      {!editing && <div className="adm-list">
        {list.length === 0 && (
          <p className="adm-empty">
            No DHYUTHI events yet. Click &ldquo;Add DHYUTHI event&rdquo; to post one.
          </p>
        )}
        {list.map((item, idx) => {
          const imgs = (Array.isArray(item.images) ? item.images : []).filter(Boolean);
          const feeLabel = (siteData.membershipPlans || [])
            .map((p) => {
              const pp = computeFestPlanPricing(item, p.id);
              if (!pp.hasDiscount) return null;
              return `${p.year || p.badge || p.name}: ${pp.finalFee === 0 ? 'Free' : `₹${pp.finalFee}`}`;
            })
            .filter(Boolean)
            .join(' · ');
          const stdFee = Number(item.standardFee) || 0;
          const regOpen = item.registrationOpen !== false;
          return (
            <div key={item.id || idx} className="adm-item">
              <div className="adm-item-body">
                <div className="adm-ann-order">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    aria-label={`Move "${item.title}" up`}
                    title="Move up"
                    className="adm-ann-move"
                  >
                    <ArrowUp aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === list.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    aria-label={`Move "${item.title}" down`}
                    title="Move down"
                    className="adm-ann-move"
                  >
                    <ArrowDown aria-hidden="true" />
                  </button>
                </div>
                {imgs[0] && <img src={imgs[0]} alt="" />}
                <div>
                  <h3>
                    {String(idx + 1).padStart(2, '0')} · {item.title}
                  </h3>
                  <div>
                    {[item.date, item.venue, stdFee > 0 ? `Standard ₹${stdFee}` : 'Free'].filter(Boolean).join(' · ')}
                    {feeLabel ? ` · ${feeLabel}` : ''}
                  </div>
                  <div className="adm-ann-badges">
                    {!regOpen && <Badge tone="bad">Closed</Badge>}
                    {item.tag && <Badge tone="info">{item.tag}</Badge>}
                    <Badge>{imgs.length} {imgs.length === 1 ? 'photo' : 'photos'}</Badge>
                  </div>
                  <div className="adm-event-reg-bar">
                    <Button
                      size="sm"
                      variant={regOpen ? 'danger' : 'success'}
                      icon={regOpen ? XCircle : CheckCircle2}
                      onClick={() => toggleRegistration(item)}
                    >
                      {regOpen ? 'Stop registrations' : 'Accept registrations'}
                    </Button>
                    <EventQrButton event={item} />
                    <Button size="sm" icon={Images} onClick={() => setPlace({ tab: 'albums', event: item.id })}>
                      Photo album
                    </Button>
                  </div>
                </div>
              </div>
              <EditDelete
                name={item.title}
                onEdit={() => startEdit(item)}
                onDelete={() => deleteItem(item)}
              />
            </div>
          );
        })}
      </div>}
    </>
  );
}
