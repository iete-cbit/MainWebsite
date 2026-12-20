import React, { useState } from 'react';
import { Plus, Pencil, Trash2, Check, X } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import ImagePickerField from './ImagePickerField';
import MultiImagePickerField from './MultiImagePickerField';

const EMPTY_EVENT = {
  id: '',
  title: '',
  status: 'Upcoming',
  date: '',
  venue: '',
  format: '',
  summary: '',
  festLinkedId: '',
  images: [],
};

export function EventsAdmin() {
  const { siteData, updateSection } = useSiteData();
  const [selectedSlug, setSelectedSlug] = useState(siteData.eventDivisions[0]?.slug || '');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_EVENT);

  const division =
    siteData.eventDivisions.find((d) => d.slug === selectedSlug) || siteData.eventDivisions[0];

  const startNew = () => {
    setEditing('new');
    setForm({ ...EMPTY_EVENT, id: `evt-${Date.now()}` });
  };

  const startEdit = (evt) => {
    setEditing(evt.id);
    setForm({ ...EMPTY_EVENT, ...evt });
  };

  const handleSave = (e) => {
    e.preventDefault();
    updateSection('eventDivisions', (prev) =>
      prev.map((div) => {
        if (div.slug !== division.slug) return div;
        const clean = {
          ...form,
          festLinkedId: form.festLinkedId?.trim() || undefined,
        };
        if (editing === 'new') {
          return { ...div, events: [clean, ...div.events] };
        }
        return {
          ...div,
          events: div.events.map((item) => (item.id === editing ? clean : item)),
        };
      })
    );
    setEditing(null);
  };

  const handleDelete = (evtId) => {
    updateSection('eventDivisions', (prev) =>
      prev.map((div) =>
        div.slug !== division.slug
          ? div
          : { ...div, events: div.events.filter((item) => item.id !== evtId) }
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-iete-950">
            Events &amp; Divisions Manager
          </h2>
          <p className="text-xs text-slate-500">
            Add or update events under Hackathons, Workshops, Conferences, or Competitions.
          </p>
        </div>
        <button
          onClick={startNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 text-white text-xs font-bold cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Event to {division?.shortName}
        </button>
      </div>

      {/* Division Switcher */}
      <div className="flex flex-wrap gap-2">
        {siteData.eventDivisions.map((d) => (
          <button
            key={d.slug}
            onClick={() => {
              setSelectedSlug(d.slug);
              setEditing(null);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              d.slug === division?.slug
                ? 'bg-iete-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {d.name} ({d.events.length})
          </button>
        ))}
      </div>

      {/* Add / Edit Form */}
      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border-2 border-iete-600 p-6 space-y-4 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base text-iete-950">
              {editing === 'new' ? `New Event in ${division.shortName}` : 'Edit Event'}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Event Title *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="Upcoming">Upcoming</option>
              <option value="Completed">Completed</option>
            </select>
            <input
              type="text"
              required
              placeholder="Date & Duration (e.g. 22 Mar 2027 · 2 Days)"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Venue (e.g. CBIT ECE Seminar Hall)"
              value={form.venue}
              onChange={(e) => setForm({ ...form, venue: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Format (e.g. 80 Seats · KiCad + Soldering)"
              value={form.format}
              onChange={(e) => setForm({ ...form, format: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={form.festLinkedId}
              onChange={(e) => setForm({ ...form, festLinkedId: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white sm:col-span-2"
            >
              <option value="">No Fest Registration Link (Direct Seat RSVP)</option>
              {siteData.festEvents.map((fe) => (
                <option key={fe.id} value={fe.id}>
                  Link to Fest Registration: {fe.name}
                </option>
              ))}
            </select>
            <textarea
              rows={3}
              required
              placeholder="Event summary & takeaways..."
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <div className="sm:col-span-2">
              <MultiImagePickerField
                label="Event Posters & Recap Photos"
                images={form.images || []}
                onChange={(imgs) => setForm({ ...form, images: imgs })}
              />
            </div>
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
              className="px-5 py-2 rounded-lg bg-iete-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" /> Save Event
            </button>
          </div>
        </form>
      )}

      {/* Existing Events List */}
      <div className="grid gap-3">
        {division?.events.map((evt) => (
          <div
            key={evt.id}
            className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`text-[10px] font-mono-tech uppercase px-2 py-0.5 rounded-full font-bold ${
                    evt.status === 'Upcoming'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {evt.status}
                </span>
                <span className="text-xs font-mono-tech text-slate-500">{evt.date}</span>
              </div>
              <h4 className="font-display font-bold text-base text-iete-950">{evt.title}</h4>
              <p className="text-xs text-slate-500">
                {evt.venue} · {evt.format}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => startEdit(evt)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-iete-600 cursor-pointer"
                title="Edit"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleDelete(evt.id)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 cursor-pointer"
                title="Delete"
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

export function FestAdmin() {
  const { siteData, updateSection } = useSiteData();
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    id: '',
    badge: 'FEST EVENT',
    name: '',
    festName: 'Sudhee · CBIT ECE IETE Fest',
    date: '',
    time: '',
    venue: '',
    teamSize: '1 – 3 Members',
    minTeam: 1,
    maxTeam: 3,
    isfFee: 0,
    standardFee: 100,
    prizePool: '',
    tracksText: '',
    rulesText: '',
    defaultSlot: '',
    whatsappLink: '',
    instructions: '',
    images: [],
  });
  const startNew = () => {
    setEditing('new');
    setForm({
      id: `fest-${Date.now()}`,
      badge: 'FEST ARENA',
      name: '',
      festName: 'Sudhee · CBIT ECE IETE Fest',
      date: '26 Feb 2027',
      time: '10:00 AM – 04:00 PM',
      venue: 'CBIT ECE Block',
      teamSize: '2 – 4 Members',
      minTeam: 2,
      maxTeam: 4,
      isfFee: 0,
      standardFee: 150,
      prizePool: '₹10,000',
      tracksText: 'Embedded & IoT, VLSI Design',
      rulesText: 'Carry valid college ID card.\nReport 15 mins before event start.',
      defaultSlot: '',
      whatsappLink: '',
      instructions: '',
      images: [],
    });
  };

  const startEdit = (evt) => {
    setEditing(evt.id);
    setForm({
      ...evt,
      tracksText: evt.tracks.join(', '),
      rulesText: evt.rules.join('\n'),
      defaultSlot: evt.defaultSlot || '',
      whatsappLink: evt.whatsappLink || '',
      instructions: evt.instructions || '',
      images: evt.images || [],
    });
  };

  const handleSave = (e) => {
    e.preventDefault();
    const record = {
      id: form.id,
      badge: form.badge,
      name: form.name,
      festName: form.festName,
      date: form.date,
      time: form.time,
      venue: form.venue,
      teamSize: form.teamSize,
      minTeam: Number(form.minTeam) || 1,
      maxTeam: Number(form.maxTeam) || 4,
      isfFee: Number(form.isfFee) || 0,
      standardFee: Number(form.standardFee) || 0,
      prizePool: form.prizePool,
      defaultSlot: (form.defaultSlot || '').trim(),
      whatsappLink: (form.whatsappLink || '').trim(),
      instructions: (form.instructions || '').trim(),
      images: form.images || [],
      tracks: form.tracksText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      rules: form.rulesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    updateSection('festEvents', (prev) =>
      editing === 'new'
        ? [record, ...prev]
        : prev.map((item) => (item.id === editing ? record : item))
    );
    setEditing(null);
  };

  const deleteFestEvent = (id) => {
    updateSection('festEvents', (prev) => prev.filter((f) => f.id !== id));
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-iete-950">
            Fest Events &amp; Direct Registrations
          </h2>
          <p className="text-xs text-slate-500">
            Configure direct fest registration events and inspect submitted student teams.
          </p>
        </div>
        <button
          onClick={startNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 text-white text-xs font-bold cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Fest Event
        </button>
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border-2 border-iete-600 p-6 space-y-4 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">
              {editing === 'new' ? 'Create Fest Registration Event' : 'Edit Fest Event'}
            </h3>
            <button type="button" onClick={() => setEditing(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Event Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <input
              type="text"
              required
              placeholder="Badge (e.g. FLAGSHIP EXPO)"
              value={form.badge}
              onChange={(e) => setForm({ ...form, badge: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Fest Name (e.g. Sudhee · CBIT)"
              value={form.festName}
              onChange={(e) => setForm({ ...form, festName: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Date (e.g. 24 Feb 2027)"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Time (e.g. 10:00 AM – 04:00 PM)"
              value={form.time}
              onChange={(e) => setForm({ ...form, time: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Venue"
              value={form.venue}
              onChange={(e) => setForm({ ...form, venue: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Prize Pool (e.g. ₹15,000)"
              value={form.prizePool}
              onChange={(e) => setForm({ ...form, prizePool: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                placeholder="Min"
                value={form.minTeam}
                onChange={(e) => setForm({ ...form, minTeam: e.target.value })}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                min={1}
                placeholder="Max"
                value={form.maxTeam}
                onChange={(e) => setForm({ ...form, maxTeam: e.target.value })}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Label (2-4)"
                value={form.teamSize}
                onChange={(e) => setForm({ ...form, teamSize: e.target.value })}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={0}
                placeholder="ISF Fee (₹)"
                value={form.isfFee}
                onChange={(e) => setForm({ ...form, isfFee: e.target.value })}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                min={0}
                placeholder="Non-ISF Fee (₹)"
                value={form.standardFee}
                onChange={(e) => setForm({ ...form, standardFee: e.target.value })}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <input
              type="text"
              required
              placeholder="Problem Tracks (comma separated)"
              value={form.tracksText}
              onChange={(e) => setForm({ ...form, tracksText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <textarea
              rows={3}
              required
              placeholder="Rules (one per line)"
              value={form.rulesText}
              onChange={(e) => setForm({ ...form, rulesText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <div className="sm:col-span-2 pt-2 border-t border-slate-100">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Student Portal Details (shown only to registered students after login)
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Default Slot / Batch (e.g. Slot A · 10:00 AM, Lab 204)"
                  value={form.defaultSlot}
                  onChange={(e) => setForm({ ...form, defaultSlot: e.target.value })}
                  className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="url"
                  placeholder="WhatsApp Group Link (https://chat.whatsapp.com/...)"
                  value={form.whatsappLink}
                  onChange={(e) => setForm({ ...form, whatsappLink: e.target.value })}
                  className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <textarea
                  rows={2}
                  placeholder="Specialized instructions for registered students (e.g. bring laptop, reporting desk, software to install)"
                  value={form.instructions}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <MultiImagePickerField
                label="Fest Event Posters & Highlights"
                images={form.images || []}
                onChange={(imgs) => setForm({ ...form, images: imgs })}
              />
            </div>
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
              Save Fest Event
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-3">
        {siteData.festEvents.map((fe) => (
          <div
            key={fe.id}
            className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <span className="text-[10px] font-mono-tech uppercase text-iete-600 font-bold">
                {fe.badge} · {fe.date}
              </span>
              <h4 className="font-display font-bold text-base text-iete-950">{fe.name}</h4>
              <p className="text-xs text-slate-500">
                {fe.venue} · ISF: ₹{fe.isfFee} / Non-ISF: ₹{fe.standardFee} · Prize: {fe.prizePool}
                {fe.whatsappLink && ' · WhatsApp linked'}
                {fe.defaultSlot && ` · Slot: ${fe.defaultSlot}`}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => startEdit(fe)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-iete-600 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                onClick={() => deleteFestEvent(fe.id)}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <p className="text-xs text-slate-500">
        Team sign-ups for these events are in <strong>Fest registrations</strong> (left menu).
      </p>
    </div>
  );
}

export function MerchAdmin() {
  const { siteData, updateSection } = useSiteData();
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    id: '',
    title: '',
    category: 'Hoodies & Sweatshirts',
    price: 999,
    mrp: 1399,
    rating: 4.8,
    reviews: 25,
    badge: 'New Drop',
    pickup: 'FREE Campus Pickup · ECE Block',
    colorsText: 'Obsidian Charcoal, Royal Blue',
    sizesText: 'S, M, L, XL',
    image: '/images/merch-hoodie-black.jpg',
    images: ['/images/merch-hoodie-black.jpg'],
    highlightsText: '',
  });

  const startNew = () => {
    setEditing('new');
    setForm({
      id: `merch-${Date.now()}`,
      title: '',
      category: 'Hoodies & Sweatshirts',
      price: 999,
      mrp: 1399,
      rating: 4.8,
      reviews: 12,
      badge: 'New Club Drop',
      pickup: 'FREE Campus Pickup · ECE Block',
      colorsText: 'Carbon Black, Royal Cobalt',
      sizesText: 'S, M, L, XL, XXL',
      image: '/images/merch-hoodie-black.jpg',
      images: ['/images/merch-hoodie-black.jpg'],
      highlightsText: 'Heavyweight combed cotton fleece\nOfficial CBIT IETE emblem',
    });
  };

  const startEdit = (prod) => {
    setEditing(prod.id);
    setForm({
      ...prod,
      colorsText: prod.colors.join(', '),
      sizesText: prod.sizes.join(', '),
      images: prod.images?.length ? prod.images : prod.image ? [prod.image] : [],
      highlightsText: prod.highlights.join('\n'),
    });
  };

  const handleSave = (e) => {
    e.preventDefault();
    const gallery =
      form.images?.length > 0 ? form.images : [form.image || '/images/merch-hoodie-black.jpg'];
    const record = {
      id: form.id,
      title: form.title,
      category: form.category,
      price: Number(form.price) || 499,
      mrp: Number(form.mrp) || 699,
      rating: Number(form.rating) || 4.8,
      reviews: Number(form.reviews) || 10,
      badge: form.badge,
      pickup: form.pickup,
      image: gallery[0],
      images: gallery,
      colors: form.colorsText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      sizes: form.sizesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      highlights: form.highlightsText
        .split('\n')
        .map((h) => h.trim())
        .filter(Boolean),
    };
    updateSection('merchProducts', (prev) =>
      editing === 'new'
        ? [record, ...prev]
        : prev.map((p) => (p.id === editing ? record : p))
    );
    setEditing(null);
  };

  const deleteProduct = (id) => {
    updateSection('merchProducts', (prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-iete-950">
            Merch Store Catalog Manager
          </h2>
          <p className="text-xs text-slate-500">
            Add hoodies, tees, or maker gear for the Merch store. Publish to make changes live.
          </p>
        </div>
        <button
          onClick={startNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 text-white text-xs font-bold cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> Add Merch Product
        </button>
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border-2 border-iete-600 p-6 space-y-4 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">
              {editing === 'new' ? 'Add New Merch Product' : 'Edit Merch Product'}
            </h3>
            <button type="button" onClick={() => setEditing(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Product Title *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
            />
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option>Hoodies &amp; Sweatshirts</option>
              <option>T-Shirts &amp; Polos</option>
              <option>Accessories &amp; Kits</option>
            </select>
            <input
              type="text"
              placeholder="Badge (e.g. Limited Drop)"
              value={form.badge}
              onChange={(e) => setForm({ ...form, badge: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="number"
              required
              placeholder="Selling Price (₹)"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="number"
              required
              placeholder="Original MRP (₹)"
              value={form.mrp}
              onChange={(e) => setForm({ ...form, mrp: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Colors (comma separated)"
              value={form.colorsText}
              onChange={(e) => setForm({ ...form, colorsText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Sizes (comma separated: S, M, L, XL)"
              value={form.sizesText}
              onChange={(e) => setForm({ ...form, sizesText: e.target.value })}
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="sm:col-span-2">
              <MultiImagePickerField
                label="Product Gallery Photos (First image is Cover)"
                images={form.images || []}
                onChange={(imgs) => setForm({ ...form, images: imgs, image: imgs[0] || form.image })}
              />
            </div>
            <textarea
              rows={3}
              placeholder="Bullet highlights (one per line)"
              value={form.highlightsText}
              onChange={(e) => setForm({ ...form, highlightsText: e.target.value })}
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
              Save Product
            </button>
          </div>
        </form>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {siteData.merchProducts.map((prod) => (
          <div
            key={prod.id}
            className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-3">
              <img
                src={prod.image}
                alt={prod.title}
                className="w-16 h-16 rounded-lg object-cover bg-slate-100 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[10px] font-mono-tech text-iete-600 font-bold">
                  {prod.category}
                </div>
                <h4 className="font-display font-bold text-sm text-iete-950 line-clamp-2">
                  {prod.title}
                </h4>
                <div className="text-xs font-bold text-slate-800 mt-0.5">
                  ₹{prod.price}{' '}
                  <span className="text-slate-400 line-through font-normal">₹{prod.mrp}</span>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => startEdit(prod)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:text-iete-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                onClick={() => deleteProduct(prod.id)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
