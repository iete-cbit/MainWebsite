import React, { useState } from 'react';
import { Plus, Pencil, Trash2, X, Check } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import ImagePickerField from './ImagePickerField';
import MultiImagePickerField from './MultiImagePickerField';

export function WingsAdmin() {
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
        lead: 'Wing Lead · B.E. ECE',
        lab: 'ECE Innovation Lab, CBIT',
        meetingTime: 'Fridays · 3:30 PM',
        image: '/images/hero-electronics-lab.jpg',
        overview: '',
        toolsText: 'KiCad, STM32, MATLAB',
        equipmentText: 'Lab Workstations & Oscilloscopes',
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
    const slug =
      wingForm.slug.trim() ||
      wingForm.shortName.toLowerCase().replace(/[^a-z0-9]+/g, '-') ||
      `wing-${Date.now()}`;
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
    updateSection('projectWings', (prev) =>
      newWingMode ? [...prev, record] : prev.map((w) => (w.slug === wing.slug ? record : w))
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
      year: '2026',
      teamSize: '3 Students',
      summary: '',
      stackText: 'Verilog, FPGA, Embedded C',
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
      })
    );
    setEditingProject(null);
  };

  const deleteProject = (projId) => {
    updateSection('projectWings', (prev) =>
      prev.map((w) =>
        w.slug !== wing.slug
          ? w
          : { ...w, projects: w.projects.filter((p) => p.id !== projId) }
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-iete-950">
            Project Wings &amp; Projects Manager
          </h2>
          <p className="text-xs text-slate-500">
            Add new wings (dedicated URLs are created automatically) or update wing projects.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => openEditWing(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Wing
          </button>
          {wing && (
            <button
              onClick={openNewProject}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-iete-600 hover:bg-iete-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Project to {wing.shortName}
            </button>
          )}
        </div>
      </div>

      {/* Wing Pills */}
      <div className="flex flex-wrap gap-2">
        {siteData.projectWings.map((w) => (
          <button
            key={w.slug}
            onClick={() => {
              setSelectedSlug(w.slug);
              setEditingWing(false);
              setEditingProject(null);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              w.slug === wing?.slug
                ? 'bg-iete-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {w.shortName} ({w.projects.length})
          </button>
        ))}
      </div>

      {wing && !editingWing && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono-tech text-iete-600 font-bold">
              {wing.code} · Route: /projects/{wing.slug}
            </div>
            <div className="font-display font-bold text-base">{wing.name}</div>
            <div className="text-xs text-slate-500">
              {wing.lab} · {wing.meetingTime}
            </div>
          </div>
          <button
            onClick={() => openEditWing(false)}
            className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:text-iete-600 cursor-pointer self-start sm:self-center"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit Wing Details
          </button>
        </div>
      )}

      {editingWing && (
        <form
          onSubmit={saveWing}
          className="bg-white rounded-2xl border-2 border-iete-600 p-6 space-y-4 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">
              {newWingMode ? 'Create New Project Wing' : `Edit ${wing.name}`}
            </h3>
            <button type="button" onClick={() => setEditingWing(false)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Wing Full Name *"
              value={wingForm.name}
              onChange={(e) => setWingForm({ ...wingForm, name: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Short Name (e.g. Quantum Wing)"
              value={wingForm.shortName}
              onChange={(e) => setWingForm({ ...wingForm, shortName: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            {newWingMode && (
              <input
                type="text"
                placeholder="URL Slug (auto if blank, e.g. quantum-tech)"
                value={wingForm.slug}
                onChange={(e) => setWingForm({ ...wingForm, slug: e.target.value })}
                className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
              />
            )}
            <input
              type="text"
              placeholder="Wing Lead"
              value={wingForm.lead}
              onChange={(e) => setWingForm({ ...wingForm, lead: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Lab Location"
              value={wingForm.lab}
              onChange={(e) => setWingForm({ ...wingForm, lab: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Weekly Session Time"
              value={wingForm.meetingTime}
              onChange={(e) => setWingForm({ ...wingForm, meetingTime: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Tagline"
              value={wingForm.tagline}
              onChange={(e) => setWingForm({ ...wingForm, tagline: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <input
              type="text"
              placeholder="Tools (comma separated)"
              value={wingForm.toolsText}
              onChange={(e) => setWingForm({ ...wingForm, toolsText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <div className="sm:col-span-2">
              <MultiImagePickerField
                label="Wing Banner & Lab Photos (First photo is Cover)"
                images={
                  wingForm.images?.length
                    ? wingForm.images
                    : wingForm.image
                    ? [wingForm.image]
                    : []
                }
                onChange={(imgs) =>
                  setWingForm({ ...wingForm, images: imgs, image: imgs[0] || wingForm.image })
                }
              />
            </div>
            <textarea
              rows={2}
              placeholder="Wing overview"
              value={wingForm.overview}
              onChange={(e) => setWingForm({ ...wingForm, overview: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <textarea
              rows={2}
              placeholder="Available equipment (one per line)"
              value={wingForm.equipmentText}
              onChange={(e) => setWingForm({ ...wingForm, equipmentText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingWing(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-iete-600 text-white text-xs font-bold cursor-pointer"
            >
              Save Wing
            </button>
          </div>
        </form>
      )}

      {editingProject && (
        <form
          onSubmit={saveProject}
          className="bg-white rounded-2xl border-2 border-iete-600 p-6 space-y-4 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">
              {editingProject === 'new' ? `Add Project to ${wing.shortName}` : 'Edit Project'}
            </h3>
            <button type="button" onClick={() => setEditingProject(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Project Title *"
              value={projForm.title}
              onChange={(e) => setProjForm({ ...projForm, title: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <input
              type="text"
              placeholder="Status (e.g. Synthesized on FPGA)"
              value={projForm.status}
              onChange={(e) => setProjForm({ ...projForm, status: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Cohort Year (e.g. 2026)"
              value={projForm.year}
              onChange={(e) => setProjForm({ ...projForm, year: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Team Size (e.g. 4 Students)"
              value={projForm.teamSize}
              onChange={(e) => setProjForm({ ...projForm, teamSize: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Tech Stack (comma separated)"
              value={projForm.stackText}
              onChange={(e) => setProjForm({ ...projForm, stackText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <textarea
              rows={3}
              required
              placeholder="Project summary..."
              value={projForm.summary}
              onChange={(e) => setProjForm({ ...projForm, summary: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <div className="sm:col-span-2">
              <MultiImagePickerField
                label="Project Prototype & Lab Photos"
                images={projForm.images || []}
                onChange={(imgs) => setProjForm({ ...projForm, images: imgs })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingProject(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-iete-600 text-white text-xs font-bold cursor-pointer"
            >
              Save Project
            </button>
          </div>
        </form>
      )}

      {/* Projects in Selected Wing */}
      <div className="grid gap-3">
        {wing?.projects.map((p) => (
          <div
            key={p.id}
            className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <span className="text-[10px] font-mono-tech text-emerald-700 font-bold">
                {p.status} · {p.year} · {p.teamSize}
              </span>
              <h4 className="font-display font-bold text-base text-iete-950">{p.title}</h4>
              <p className="text-xs text-slate-500 line-clamp-1">{p.summary}</p>
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                onClick={() => openEditProject(p)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-iete-600 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                onClick={() => deleteProject(p.id)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DirectoryAdmin() {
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
  });

  const startNew = () => {
    setEditing('new');
    setForm({
      id: `person-${Date.now()}`,
      name: '',
      roleType: 'Alumni',
      title: '',
      batch: "Alumni · ECE '25",
      org: 'CBIT IETE Network',
      wing: 'VLSI & Silicon',
      availability: 'Open to DM',
      topicsText: 'VLSI, Core Placements, Resume Review',
      bio: '',
      linkedin: 'https://www.linkedin.com/',
      instagram: 'https://www.instagram.com/',
      github: 'https://github.com/',
      email: '',
    });
  };

  const startEdit = (p) => {
    setEditing(p.id);
    setForm({ ...p, topicsText: p.topics.join(', ') });
  };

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
    };
    updateSection('directory', (prev) =>
      editing === 'new'
        ? [record, ...prev]
        : prev.map((p) => (p.id === editing ? record : p))
    );
    setEditing(null);
  };

  const deletePerson = (id) => {
    updateSection('directory', (prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-iete-950">
            Chat with a Student &amp; Alumni Directory
          </h2>
          <p className="text-xs text-slate-500">
            Manage core committee and alumni profiles, LinkedIn, Instagram, and contact details.
          </p>
        </div>
        <button
          onClick={startNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 text-white text-xs font-bold cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Student / Alumni
        </button>
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border-2 border-iete-600 p-6 space-y-4 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">
              {editing === 'new' ? 'Add Core / Alumni Profile' : 'Edit Profile'}
            </h3>
            <button type="button" onClick={() => setEditing(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Full Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={form.roleType}
              onChange={(e) => setForm({ ...form, roleType: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option>Core Committee</option>
              <option>Alumni</option>
            </select>
            <input
              type="text"
              required
              placeholder="Role / Designation *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Batch (e.g. Alumni · ECE '24)"
              value={form.batch}
              onChange={(e) => setForm({ ...form, batch: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Organization / Lab"
              value={form.org}
              onChange={(e) => setForm({ ...form, org: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={form.wing}
              onChange={(e) => setForm({ ...form, wing: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option>VLSI &amp; Silicon</option>
              <option>Embedded &amp; IoT</option>
              <option>RF &amp; Telecom</option>
              <option>Higher Studies / MS / GATE</option>
            </select>
            <input
              type="url"
              placeholder="LinkedIn URL"
              value={form.linkedin}
              onChange={(e) => setForm({ ...form, linkedin: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="url"
              placeholder="Instagram URL"
              value={form.instagram}
              onChange={(e) => setForm({ ...form, instagram: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="email"
              placeholder="Email Address"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Availability (e.g. Open to DM)"
              value={form.availability}
              onChange={(e) => setForm({ ...form, availability: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Ask me about topics (comma separated)"
              value={form.topicsText}
              onChange={(e) => setForm({ ...form, topicsText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <textarea
              rows={2}
              required
              placeholder="Short mentor bio..."
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-iete-600 text-white text-xs font-bold cursor-pointer"
            >
              Save Profile
            </button>
          </div>
        </form>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        {siteData.directory.map((person) => (
          <div
            key={person.id}
            className="bg-white rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-3"
          >
            <div>
              <span className="text-[10px] font-mono-tech uppercase text-iete-600 font-bold">
                {person.roleType} · {person.batch}
              </span>
              <h4 className="font-display font-bold text-base text-iete-950">{person.name}</h4>
              <p className="text-xs text-slate-600">{person.title}</p>
              <p className="text-[11px] text-slate-400 mt-1">{person.email}</p>
            </div>
            <div className="flex gap-1.5 shrink-0">
              <button
                onClick={() => startEdit(person)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-iete-600 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                onClick={() => deletePerson(person.id)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MembershipAdmin() {
  const { siteData, updateSection } = useSiteData();
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    id: '',
    name: '',
    duration: '',
    price: 350,
    badge: '',
    description: '',
    perksText: '',
  });

  const startEdit = (plan) => {
    setEditing(plan.id);
    setForm({ ...plan, perksText: plan.perks.join('\n') });
  };

  const handleSave = (e) => {
    e.preventDefault();
    const record = {
      id: form.id,
      name: form.name,
      duration: form.duration,
      price: Number(form.price) || 300,
      badge: form.badge,
      description: form.description,
      perks: form.perksText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    updateSection('membershipPlans', (prev) =>
      prev.map((p) => (p.id === editing ? record : p))
    );
    setEditing(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display font-bold text-2xl text-iete-950">
          Membership Tiers &amp; Enrollments
        </h2>
        <p className="text-xs text-slate-500">
          Update ISF membership pricing and perks. New prices apply to checkouts once you publish.
        </p>
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border-2 border-iete-600 p-6 space-y-3 shadow-md"
        >
          <h3 className="font-display font-bold text-base">Edit Membership Tier</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="number"
              required
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={form.duration}
              onChange={(e) => setForm({ ...form, duration: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={form.badge}
              onChange={(e) => setForm({ ...form, badge: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <textarea
              rows={3}
              value={form.perksText}
              onChange={(e) => setForm({ ...form, perksText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-iete-600 text-white text-xs font-bold cursor-pointer"
            >
              Save Tier
            </button>
          </div>
        </form>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        {siteData.membershipPlans.map((plan) => (
          <div key={plan.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
            <div className="flex justify-between items-start">
              <span className="text-[10px] font-mono-tech text-iete-600 font-bold">
                {plan.badge}
              </span>
              <span className="font-display font-extrabold text-lg">₹{plan.price}</span>
            </div>
            <h4 className="font-display font-bold text-sm">{plan.name}</h4>
            <p className="text-xs text-slate-500">{plan.duration}</p>
            <button
              onClick={() => startEdit(plan)}
              className="w-full mt-2 py-2 rounded-lg border border-slate-200 text-xs font-semibold hover:text-iete-600 cursor-pointer"
            >
              Edit Price &amp; Perks
            </button>
          </div>
        ))}
      </div>

      <p className="text-xs text-slate-500">
        People who bought a membership are listed under <strong>ISF members</strong> (left menu).
      </p>
    </div>
  );
}

export function SiteSettingsAdmin() {
  const { siteData, updateSection } = useSiteData();
  const [about, setAbout] = useState(siteData.aboutConfig);
  const [stats, setStats] = useState(siteData.impactStats);
  const [slides, setSlides] = useState(siteData.heroSlides);
  const [galleryUrls, setGalleryUrls] = useState(
    (siteData.campusGallery || []).map((g) => g.image)
  );
  const [savedNotice, setSavedNotice] = useState(false);

  const saveSettings = (e) => {
    e.preventDefault();
    updateSection('aboutConfig', about);
    updateSection('impactStats', stats);
    updateSection('heroSlides', slides);
    updateSection(
      'campusGallery',
      galleryUrls.map((url, idx) => ({
        id: siteData.campusGallery?.[idx]?.id || `cg-${Date.now()}-${idx}`,
        caption: siteData.campusGallery?.[idx]?.caption || `CBIT IETE Moment ${idx + 1}`,
        category: siteData.campusGallery?.[idx]?.category || 'Campus',
        image: url,
      }))
    );
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <form onSubmit={saveSettings} className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-iete-950">
            Hero Banner, Stats &amp; About Us Editor
          </h2>
          <p className="text-xs text-slate-500">
            Customize homepage headlines, hero photos, chapter stats, and contact info.
          </p>
        </div>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer self-start"
        >
          <Check className="w-4 h-4" />
          {savedNotice ? 'Saved to draft ✓' : 'Save All Site Settings'}
        </button>
      </div>

      {/* Hero Slides */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <h3 className="font-display font-bold text-lg">Homepage Hero Slides</h3>
        {slides.map((sl, idx) => (
          <div key={sl.id} className="p-4 rounded-xl bg-iete-50 border border-slate-200 space-y-3">
            <div className="text-xs font-mono-tech font-bold text-iete-600">
              SLIDE {idx + 1}
            </div>
            <input
              type="text"
              value={sl.title}
              onChange={(e) => {
                const next = [...slides];
                next[idx] = { ...sl, title: e.target.value };
                setSlides(next);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-semibold"
            />
            <textarea
              rows={2}
              value={sl.subtitle}
              onChange={(e) => {
                const next = [...slides];
                next[idx] = { ...sl, subtitle: e.target.value };
                setSlides(next);
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
            <ImagePickerField
              label="Slide Banner Image"
              value={sl.image}
              onChange={(url) => {
                const next = [...slides];
                next[idx] = { ...sl, image: url };
                setSlides(next);
              }}
            />
          </div>
        ))}
      </div>

      {/* Impact Stats */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <h3 className="font-display font-bold text-lg">Homepage Impact Stats Ribbon</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {stats.map((st, idx) => (
            <div key={idx} className="p-3 rounded-xl bg-iete-50 border border-slate-200 space-y-2">
              <input
                type="text"
                value={st.value}
                onChange={(e) => {
                  const next = [...stats];
                  next[idx] = { ...st, value: e.target.value };
                  setStats(next);
                }}
                className="w-full px-2.5 py-1.5 text-sm font-bold bg-white border border-slate-200 rounded"
              />
              <input
                type="text"
                value={st.label}
                onChange={(e) => {
                  const next = [...stats];
                  next[idx] = { ...st, label: e.target.value };
                  setStats(next);
                }}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
              />
              <input
                type="text"
                value={st.sub}
                onChange={(e) => {
                  const next = [...stats];
                  next[idx] = { ...st, sub: e.target.value };
                  setStats(next);
                }}
                className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-slate-200 rounded"
              />
            </div>
          ))}
        </div>
      </div>

      {/* About & Contact Info */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
        <h3 className="font-display font-bold text-lg">About Us &amp; Contact Information</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={about.chapterTitle}
            onChange={(e) => setAbout({ ...about, chapterTitle: e.target.value })}
            placeholder="Chapter Title"
            className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
          />
          <input
            type="email"
            value={about.email}
            onChange={(e) => setAbout({ ...about, email: e.target.value })}
            placeholder="Club Email"
            className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <input
            type="text"
            value={about.mottoSanskrit}
            onChange={(e) => setAbout({ ...about, mottoSanskrit: e.target.value })}
            placeholder="Motto"
            className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <textarea
            rows={2}
            value={about.address}
            onChange={(e) => setAbout({ ...about, address: e.target.value })}
            placeholder="Campus Address"
            className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
          />
        </div>
      </div>

      {/* Main Website Campus Gallery */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div>
          <h3 className="font-display font-bold text-lg">
            Main Website Photo Gallery (Campus Moments)
          </h3>
          <p className="text-xs text-slate-500">
            Upload multiple event, lab, and seminar photos to display on the homepage gallery strip.
          </p>
        </div>
        <MultiImagePickerField
          label="Homepage Campus Photos"
          images={galleryUrls}
          onChange={setGalleryUrls}
        />
      </div>
    </form>
  );
}
