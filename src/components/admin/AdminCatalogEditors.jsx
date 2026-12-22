import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { computeFestPlanPricing } from '../../utils/pricing';
import MultiImagePickerField from './MultiImagePickerField';
import { Badge, Button, EditDelete, EditorForm, Field, PageHeader, Tabs } from './AdminUI';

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

  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  return (
    <>
      <PageHeader title="Events" text="Hackathons, workshops, conferences and competitions shown on the Events pages.">
        <Button variant="primary" icon={Plus} onClick={startNew}>Add event</Button>
      </PageHeader>
      <Tabs
        label="Event type"
        value={division?.slug}
        onChange={(slug) => {
          setSelectedSlug(slug);
          setEditing(null);
        }}
        items={siteData.eventDivisions.map((d) => ({ id: d.slug, label: d.shortName || d.name, count: d.events.length }))}
      />

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? `New event in ${division.shortName}` : 'Edit event'}
          saveLabel="Save event"
          onSubmit={handleSave}
          onCancel={() => setEditing(null)}
        >
          <Field label="Event title" wide required {...set('title')} />
          <Field label="Status" options={['Upcoming', 'Completed']} {...set('status')} />
          <Field label="Date and duration" required placeholder="e.g. 22 Mar 2027 · 2 Days" {...set('date')} />
          <Field label="Venue" required placeholder="e.g. CBIT ECE Seminar Hall" {...set('venue')} />
          <Field label="Format" required placeholder="e.g. 80 Seats · KiCad + Soldering" {...set('format')} />
          <Field
            label="Registration"
            wide
            options={[
              ['', 'Reserve Seat form (no fest registration)'],
              ...siteData.festEvents.map((fe) => [fe.id, `Fest registration: ${fe.name}`]),
            ]}
            {...set('festLinkedId')}
          />
          <Field label="Summary" wide required rows={3} {...set('summary')} />
          <div className="adm-wide">
            <MultiImagePickerField
              label="Posters and photos"
              images={form.images || []}
              onChange={(imgs) => setForm({ ...form, images: imgs })}
            />
          </div>
        </EditorForm>
      )}

      <div className="adm-list">
        {division?.events.length === 0 && <p className="adm-empty">No events here yet.</p>}
        {division?.events.map((evt) => (
          <div key={evt.id} className="adm-item">
            <div className="adm-item-body">
              <div>
                <h3>{evt.title}</h3>
                <div>{evt.date} · {evt.venue}</div>
                <div>{evt.format}</div>
              </div>
              <Badge tone={evt.status === 'Upcoming' ? 'ok' : undefined}>{evt.status}</Badge>
            </div>
            <EditDelete name={evt.title} onEdit={() => startEdit(evt)} onDelete={() => handleDelete(evt.id)} />
          </div>
        ))}
      </div>
    </>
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
    planDiscounts: {},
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
      planDiscounts: {},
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
      planDiscounts: evt.planDiscounts || {},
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
      planDiscounts: form.planDiscounts || {},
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

  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  return (
    <>
      <PageHeader title="Fest arena" text="Events students register for directly. Their sign-ups are under Fest registrations.">
        <Button variant="primary" icon={Plus} onClick={startNew}>Add fest event</Button>
      </PageHeader>

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? 'New fest event' : 'Edit fest event'}
          saveLabel="Save fest event"
          onSubmit={handleSave}
          onCancel={() => setEditing(null)}
        >
          <Field label="Event name" wide required {...set('name')} />
          <Field label="Badge" required placeholder="e.g. FLAGSHIP EXPO" {...set('badge')} />
          <Field label="Fest name" required placeholder="e.g. Sudhee · CBIT" {...set('festName')} />
          <Field label="Date" required placeholder="e.g. 24 Feb 2027" {...set('date')} />
          <Field label="Time" required placeholder="e.g. 10:00 AM – 04:00 PM" {...set('time')} />
          <Field label="Venue" required {...set('venue')} />
          <Field label="Prize pool" required placeholder="e.g. ₹15,000" {...set('prizePool')} />
          <div className="adm-fields adm-fields--3 adm-wide">
            <Field label="Smallest team" type="number" min={1} {...set('minTeam')} />
            <Field label="Largest team" type="number" min={1} {...set('maxTeam')} />
            <Field label="Team size shown" placeholder="e.g. 2 – 4 Members" {...set('teamSize')} />
          </div>
          <Field label="Default member fee (₹)" type="number" min={0} {...set('isfFee')} />
          <Field label="Non-member fee (₹)" type="number" min={0} {...set('standardFee')} />
          <div className="adm-wide">
            <h4 className="adm-section-title" style={{ marginBottom: '0.6rem' }}>
              Member discounts by membership plan
            </h4>
            <div className="adm-list" style={{ gap: '0.6rem' }}>
              {(siteData.membershipPlans || []).map((plan) => {
                const rule = form.planDiscounts?.[plan.id] || { mode: 'free', value: 100 };
                const preview = computeFestPlanPricing(
                  { standardFee: Number(form.standardFee) || 0, isfFee: Number(form.isfFee) || 0, planDiscounts: { [plan.id]: rule } },
                  plan.id
                );
                const updateRule = (patch) =>
                  setForm({
                    ...form,
                    planDiscounts: {
                      ...(form.planDiscounts || {}),
                      [plan.id]: { ...rule, ...patch },
                    },
                  });
                return (
                  <div
                    key={plan.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(160px, 1.3fr) minmax(130px, 1fr) minmax(90px, 0.7fr) auto',
                      gap: '0.6rem',
                      alignItems: 'center',
                      padding: '0.65rem 0.85rem',
                      border: '1px solid #e2e8f0',
                      borderRadius: '0.6rem',
                      backgroundColor: '#f8fafc',
                    }}
                  >
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                      {plan.name}
                      <div style={{ fontSize: '0.7rem', fontWeight: 500, color: '#64748b' }}>
                        {[plan.year, `₹${plan.price}`].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <select
                      value={rule.mode || 'none'}
                      onChange={(e) => {
                        const nextMode = e.target.value;
                        updateRule({
                          mode: nextMode,
                          value: nextMode === 'percent' ? 50 : nextMode === 'amount' ? 50 : nextMode === 'free' ? 100 : 0,
                        });
                      }}
                      style={{ padding: '0.45rem 0.6rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8rem' }}
                    >
                      <option value="free">Free (100% off)</option>
                      <option value="percent">% discount</option>
                      <option value="amount">₹ discount</option>
                      <option value="none">No discount</option>
                    </select>
                    {rule.mode === 'percent' || rule.mode === 'amount' ? (
                      <input
                        type="number"
                        min={0}
                        max={rule.mode === 'percent' ? 100 : undefined}
                        value={rule.value ?? 0}
                        onChange={(e) => updateRule({ value: Number(e.target.value) || 0 })}
                        placeholder={rule.mode === 'percent' ? '%' : '₹'}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8rem' }}
                      />
                    ) : (
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>—</span>
                    )}
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: preview.finalFee === 0 ? '#047857' : '#0f172a', whiteSpace: 'nowrap' }}>
                      {preview.finalFee === 0 ? 'Pays Free' : `Pays ₹${preview.finalFee}`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <Field label="Problem tracks (separate with commas)" wide required {...set('tracksText')} />
          <Field label="Rules (one per line)" wide required rows={3} {...set('rulesText')} />
          <h4 className="adm-section-title adm-wide">Only registered students see these, after signing in</h4>
          <Field label="Default slot or batch" placeholder="e.g. Slot A · 10:00 AM, Lab 204" {...set('defaultSlot')} />
          <Field label="WhatsApp group link" type="url" placeholder="https://chat.whatsapp.com/..." {...set('whatsappLink')} />
          <Field
            label="Instructions"
            wide
            rows={2}
            placeholder="e.g. Bring a laptop and report at the ECE desk."
            {...set('instructions')}
          />
          <div className="adm-wide">
            <MultiImagePickerField
              label="Posters and photos"
              images={form.images || []}
              onChange={(imgs) => setForm({ ...form, images: imgs })}
            />
          </div>
        </EditorForm>
      )}

      <div className="adm-list">
        {siteData.festEvents.length === 0 && <p className="adm-empty">No fest events yet.</p>}
        {siteData.festEvents.map((fe) => (
          <div key={fe.id} className="adm-item">
            <div className="adm-item-body">
              <div>
                <h3>{fe.name}</h3>
                <div>{fe.date} · {fe.venue}</div>
                <div>
                  {(siteData.membershipPlans || [])
                    .map((p) => {
                      const pp = computeFestPlanPricing(fe, p.id);
                      return `${p.year || p.badge || p.name}: ${pp.finalFee === 0 ? 'Free' : `₹${pp.finalFee}`}`;
                    })
                    .join(' · ') || `ISF ₹${fe.isfFee}`}
                  {' · '}Non-member ₹{fe.standardFee} · Prize {fe.prizePool}
                  {fe.whatsappLink && ' · WhatsApp linked'}
                  {fe.defaultSlot && ` · ${fe.defaultSlot}`}
                </div>
              </div>
              <Badge tone="info">{fe.badge}</Badge>
            </div>
            <EditDelete name={fe.name} onEdit={() => startEdit(fe)} onDelete={() => deleteFestEvent(fe.id)} />
          </div>
        ))}
      </div>
    </>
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

  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  return (
    <>
      <PageHeader title="Merch store" text="Products shown in the Merch store. Orders are under Merch orders.">
        <Button variant="primary" icon={Plus} onClick={startNew}>Add product</Button>
      </PageHeader>

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? 'New product' : 'Edit product'}
          saveLabel="Save product"
          onSubmit={handleSave}
          onCancel={() => setEditing(null)}
        >
          <Field label="Product title" wide required {...set('title')} />
          <Field
            label="Category"
            options={['Hoodies & Sweatshirts', 'T-Shirts & Polos', 'Accessories & Kits']}
            {...set('category')}
          />
          <Field label="Badge" placeholder="e.g. Limited Drop" {...set('badge')} />
          <Field label="Selling price (₹)" type="number" required {...set('price')} />
          <Field label="Original MRP (₹)" type="number" required {...set('mrp')} />
          <Field label="Colors (separate with commas)" {...set('colorsText')} />
          <Field label="Sizes (separate with commas)" placeholder="S, M, L, XL" {...set('sizesText')} />
          <Field label="Highlights (one per line)" wide rows={3} {...set('highlightsText')} />
          <div className="adm-wide">
            <MultiImagePickerField
              label="Product photos (the first is the cover)"
              images={form.images || []}
              onChange={(imgs) => setForm({ ...form, images: imgs, image: imgs[0] || form.image })}
            />
          </div>
        </EditorForm>
      )}

      <div className="adm-list">
        {siteData.merchProducts.length === 0 && <p className="adm-empty">No products yet.</p>}
        {siteData.merchProducts.map((prod) => (
          <div key={prod.id} className="adm-item">
            <div className="adm-item-body">
              <img src={prod.image} alt="" />
              <div>
                <h3>{prod.title}</h3>
                <div>{prod.category}</div>
              </div>
              <div className="adm-item-price">₹{prod.price}<s>₹{prod.mrp}</s></div>
            </div>
            <EditDelete name={prod.title} onEdit={() => startEdit(prod)} onDelete={() => deleteProduct(prod.id)} />
          </div>
        ))}
      </div>
    </>
  );
}
