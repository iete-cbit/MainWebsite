import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Images, Pencil, Plus, Star, Trash2, Users, XCircle } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import {
  computeFestPlanPricing,
  resolvePlanDiscountRule,
  buildNormalizedPlanDiscounts,
} from '../../utils/pricing';
import {
  buildCompactDate,
  buildCompactFormat,
  formatEventDate,
  formatEventDuration,
  formatEventFeeBadge,
  normalizeEventForEditor,
} from '../../utils/eventDetails';
import { getDhyuthiFestEvents } from '../../utils/dhyuthi';
import { eventRange, getEventStatus } from '../../utils/eventSchedule';
import { useAllEvents, useNow } from '../../utils/useEvents';
import { deleteSample, removeSamples, resetSamples, saveSample } from '../../utils/sampleEvents';
import EventCalendar from '../EventCalendar';
import MultiImagePickerField from './MultiImagePickerField';
import ImagePickerField from './ImagePickerField';
import GroupLinksEditor from './GroupLinksEditor';
import NextStepsForm from './NextStepsForm';
import { RegistrationsAdmin, useRecords, isPaid } from './AdminRecords';
import { groupLinksForEditor, normalizeGroupLinks } from '../../utils/groupLinks';
import { toSlug } from '../../utils/siteLayout';
import { Actions, Badge, Button, EditDelete, EditorForm, Field, MoveButtons, PageHeader, Tabs, moved, useOpenAtStart } from './AdminUI';
import { EventQrButton } from './QrCodes';

/**
 * Reusable dynamic discount editor wired live to `siteData.membershipPlans`.
 * Whenever membership plans are added, renamed, or deleted, this updates automatically.
 */
export function PlanDiscountsEditor({
  plans = [],
  standardFee = 0,
  isfFee,
  planDiscounts = {},
  onChange,
  defaultMode = 'free',
  allowLegacyIsfFee = true,
  label = 'Member discounts by membership plan',
}) {
  const std = Math.max(0, Number(standardFee) || 0);
  const itemLike = {
    standardFee: std,
    isfFee: allowLegacyIsfFee && isfFee !== '' ? isfFee : undefined,
    planDiscounts,
  };
  const ruleOpts = { defaultMode, allowLegacyIsfFee };

  const getRule = (planId) => resolvePlanDiscountRule(itemLike, planId, ruleOpts);

  const updateRule = (planId, patch) => {
    const current = getRule(planId);
    onChange({
      ...planDiscounts,
      [planId]: { ...current, ...patch },
    });
  };

  const applyAll = (mode, value) => {
    const next = { ...planDiscounts };
    plans.forEach((plan) => {
      if (plan?.id) next[plan.id] = { mode, value };
    });
    onChange(next);
  };

  const copyFirstToAll = () => {
    if (!plans.length) return;
    const first = getRule(plans[0].id);
    applyAll(first.mode, first.value);
  };

  return (
    <div className="adm-wide adm-discounts">
      <div className="adm-discounts-head">
        <h4 className="adm-section-title">
          {label} ({plans.length})
        </h4>
        {plans.length > 1 && (
          <div className="adm-discounts-actions">
            <Button size="sm" data-changes onClick={() => applyAll('free', 100)}>All Free</Button>
            <Button size="sm" data-changes onClick={() => applyAll('none', 0)}>No Discount</Button>
            <Button size="sm" data-changes onClick={copyFirstToAll}>Copy 1st to All</Button>
          </div>
        )}
      </div>

      {plans.length === 0 ? (
        <div className="adm-discounts-empty">
          No membership plans configured yet. Add plans under <strong>Membership</strong> to allocate per-plan discounts here.
        </div>
      ) : (
        <div className="adm-discounts-list">
          {plans.map((plan) => {
            const rule = getRule(plan.id);
            const preview = computeFestPlanPricing(
              {
                standardFee: std,
                isfFee: allowLegacyIsfFee && isfFee !== '' ? isfFee : undefined,
                planDiscounts: { [plan.id]: rule },
              },
              plan.id
            );
            return (
              <div key={plan.id} className="adm-discount-row">
                <div>
                  <div className="adm-discount-plan">{plan.name}</div>
                  <div className="adm-discount-meta">
                    {[plan.year, plan.price != null ? `₹${plan.price}` : ''].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <select
                  className="adm-input"
                  aria-label={`Discount type for ${plan.name}`}
                  value={rule.mode || 'none'}
                  onChange={(e) => {
                    const nextMode = e.target.value;
                    updateRule(plan.id, {
                      mode: nextMode,
                      value: nextMode === 'percent' ? 50 : nextMode === 'amount' ? 50 : nextMode === 'free' ? 100 : 0,
                    });
                  }}
                >
                  <option value="free">Free (100% off)</option>
                  <option value="percent">% discount</option>
                  <option value="amount">₹ discount</option>
                  <option value="none">No discount</option>
                </select>
                {rule.mode === 'percent' || rule.mode === 'amount' ? (
                  <input
                    className="adm-input"
                    type="number"
                    min={0}
                    max={rule.mode === 'percent' ? 100 : undefined}
                    aria-label={`Discount value for ${plan.name}`}
                    value={rule.value ?? 0}
                    onChange={(e) => updateRule(plan.id, { value: Number(e.target.value) || 0 })}
                    placeholder={rule.mode === 'percent' ? '%' : '₹'}
                  />
                ) : (
                  <span className="adm-discount-dash">—</span>
                )}
                <div className={`adm-discount-pay${preview.finalFee === 0 ? ' is-free' : ''}`}>
                  {std === 0 ? 'Free' : preview.finalFee === 0 ? 'Pays Free' : `Pays ₹${preview.finalFee}`}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const EMPTY_EVENT = normalizeEventForEditor({
  status: 'Upcoming',
  mode: 'Offline (On Campus)',
});

const STATUS_TONE = { Upcoming: 'info', Ongoing: 'ok' };

/** Tells the admin what the dates typed so far will do on the calendar. */
function StatusPreview({ form, now }) {
  if (!eventRange(form)) return null;
  const status = getEventStatus(form, now);
  return (
    <p className="adm-wide adm-event-status">
      <Badge tone={STATUS_TONE[status]}>{status}</Badge>
      <span>
        On the calendar: <strong>{formatEventDate(form)}</strong>. The status changes by itself from these dates
        and times. Without times, an event counts as ongoing for the whole day.
      </span>
    </p>
  );
}

export function EventsAdmin({ showToast, place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const allEvents = useAllEvents();
  const now = useNow();
  const festStore = useRecords('fest');
  const [view, setView] = useState('calendar'); // 'calendar' or a division's slug
  const [regEventId, setRegEventId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_EVENT);
  const [savedDay, setSavedDay] = useState('');
  const [editingDiv, setEditingDiv] = useState(null); // null | 'new' | division.slug
  const [divError, setDivError] = useState('');
  const [divForm, setDivForm] = useState({
    slug: '',
    code: '',
    name: '',
    shortName: '',
    tagline: '',
    description: '',
    highlightsText: '',
    heroImage: '/images/campus-auditorium-seminar.jpg',
  });

  const regCounts = useMemo(() => {
    const counts = {};
    for (const r of festStore.records) {
      if (!isPaid(r) || !r.eventId) continue;
      counts[r.eventId] = (counts[r.eventId] || 0) + 1;
    }
    return counts;
  }, [festStore.records]);

  const toggleEventRegistration = (evt) => {
    if (!evt || evt.sample) return;
    const nextOpen = evt.registrationOpen === false;
    updateSection('eventDivisions', (prev) =>
      prev.map((div) =>
        div.slug !== evt.divisionSlug
          ? div
          : {
              ...div,
              events: div.events.map((item) =>
                item.id === evt.id ? { ...item, registrationOpen: nextOpen } : item
              ),
            }
      )
    );
    showToast?.(
      nextOpen
        ? `Registrations reopened for "${evt.title}".`
        : `Registrations stopped for "${evt.title}".`
    );
  };

  useOpenAtStart(place, setPlace, ({ item, view: slug }) => {
    const found = allEvents.find((e) => e.id === item);
    if (slug) setView(slug);
    if (found) startEdit(found);
    else startNew();
  });

  const activeRegEvent = regEventId ? allEvents.find((e) => e.id === regEventId) : null;
  if (activeRegEvent) {
    return (
      <RegistrationsAdmin
        showToast={showToast}
        lockedEvent={{
          id: activeRegEvent.festLinkedId || activeRegEvent.id,
          name: activeRegEvent.title,
          slug: activeRegEvent.id,
          hasPayments: Boolean(activeRegEvent.festLinkedId) || Number(activeRegEvent.standardFee || 0) > 0,
          registrationOpen: activeRegEvent.registrationOpen !== false,
          onToggleOpen: () => toggleEventRegistration(activeRegEvent),
          onBack: () => {
            setRegEventId(null);
            festStore.reload();
          },
        }}
      />
    );
  }

  const divisions = siteData.eventDivisions;
  const division = divisions.find((d) => d.slug === view);
  const listed = allEvents.filter((evt) => evt.divisionSlug === view);
  const sampleCount = allEvents.filter((evt) => evt.sample).length;

  const openNewDivision = () => {
    setEditing(null);
    setDivError('');
    setEditingDiv('new');
    setDivForm({
      slug: '',
      code: `DIV ${String(divisions.length + 1).padStart(2, '0')}`,
      name: '',
      shortName: '',
      tagline: '',
      description: '',
      highlightsText: '',
      heroImage: '/images/campus-auditorium-seminar.jpg',
    });
  };

  const openEditDivision = (div) => {
    setEditing(null);
    setDivError('');
    setEditingDiv(div.slug);
    setDivForm({
      slug: div.slug,
      code: div.code || '',
      name: div.name || '',
      shortName: div.shortName || '',
      tagline: div.tagline || '',
      description: div.description || '',
      highlightsText: Array.isArray(div.highlights) ? div.highlights.join('\n') : '',
      heroImage: div.heroImage || '/images/campus-auditorium-seminar.jpg',
    });
  };

  const handleSaveDivision = (e) => {
    e.preventDefault();
    const name = divForm.name.trim();
    const shortName = divForm.shortName.trim() || name;
    const tagline = divForm.tagline.trim();
    if (!name) {
      setDivError('Please enter a division name.');
      return;
    }
    if (!tagline) {
      setDivError('Please enter a short tagline.');
      return;
    }
    const isNew = editingDiv === 'new';
    const nextSlug = isNew ? toSlug(divForm.slug || shortName || name) : editingDiv;
    if (!nextSlug || nextSlug === 'calendar') {
      setDivError('Please enter a page address made of letters and numbers.');
      return;
    }
    if (isNew && divisions.some((d) => d.slug === nextSlug)) {
      setDivError(`The page address "${nextSlug}" is already used. Please choose another.`);
      return;
    }

    const highlights = String(divForm.highlightsText || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    updateSection('eventDivisions', (prev) => {
      const current = Array.isArray(prev) ? prev : [];
      if (isNew) {
        return [
          ...current,
          {
            slug: nextSlug,
            code: divForm.code.trim() || `DIV ${String(current.length + 1).padStart(2, '0')}`,
            name,
            shortName,
            tagline,
            heroImage: divForm.heroImage || '/images/campus-auditorium-seminar.jpg',
            description: divForm.description.trim(),
            highlights,
            events: [],
          },
        ];
      }
      return current.map((d) =>
        d.slug !== editingDiv
          ? d
          : {
              ...d,
              code: divForm.code.trim(),
              name,
              shortName,
              tagline,
              heroImage: divForm.heroImage || d.heroImage,
              description: divForm.description.trim(),
              highlights,
            }
      );
    });

    setEditingDiv(null);
    setDivError('');
    setView(nextSlug);
  };

  const handleDeleteDivision = (div) => {
    if (divisions.length <= 1) {
      window.alert('At least one event type must remain.');
      return;
    }
    const count = Array.isArray(div.events) ? div.events.length : 0;
    const msg = count
      ? `Delete "${div.shortName || div.name}" and its ${count} event${count === 1 ? '' : 's'}?`
      : `Delete "${div.shortName || div.name}"?`;
    if (!window.confirm(msg)) return;
    updateSection('eventDivisions', (prev) =>
      (Array.isArray(prev) ? prev : []).filter((d) => d.slug !== div.slug)
    );
    setEditingDiv(null);
    setView('calendar');
  };

  const moveDivision = (div, step) =>
    updateSection('eventDivisions', (prev) => moved(prev, prev.findIndex((d) => d.slug === div.slug), step), 'Order of event types');

  const setDiv = (key) => ({
    value: divForm[key],
    onChange: (v) => {
      if (divError) setDivError('');
      setDivForm({ ...divForm, [key]: v });
    },
  });

  const startNew = (day = '') => {
    setEditing('new');
    setForm({
      ...EMPTY_EVENT,
      id: `evt-${Date.now()}`,
      divisionSlug: division?.slug || divisions[0]?.slug || '',
      startDate: day,
    });
  };

  const startEdit = (evt) => {
    setEditing(evt.id);
    setForm({
      ...normalizeEventForEditor(evt),
      groupLinks: groupLinksForEditor(evt.groupLinks, evt.whatsappLink, `Join ${evt.title || 'Event'} WhatsApp Group`),
      divisionSlug: evt.divisionSlug,
      sample: evt.sample,
    });
  };

  const handleSave = (e) => {
    e.preventDefault();
    const dateLine = buildCompactDate(form);
    const formatLine = buildCompactFormat(form);
    const agenda = String(form.agendaText || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const hasStdFee = form.standardFee !== '' && form.standardFee !== null && form.standardFee !== undefined;
    const stdFeeNum = hasStdFee ? Math.max(0, Number(form.standardFee) || 0) : '';
    const mergedDiscounts = {
      ...(form.planDiscounts || {}),
      ...buildNormalizedPlanDiscounts(siteData.membershipPlans || [], {
        standardFee: stdFeeNum === '' ? 0 : stdFeeNum,
        isfFee: form.isfFee,
        planDiscounts: form.planDiscounts,
      }),
    };

    const cleanLinks = normalizeGroupLinks(form.groupLinks, '', `Join ${form.title.trim() || 'Event'} WhatsApp Group`);
    const record = {
      id: form.id,
      title: form.title.trim(),
      status: form.status, // only used while the event has no date; otherwise the dates decide
      date: dateLine,
      startDate: form.startDate || '',
      endDate: form.endDate || '',
      eventDateText: form.startDate ? '' : (form.eventDateText || '').trim(),
      duration: (form.duration || '').trim(),
      startTime: form.startTime || '',
      endTime: form.endTime || '',
      mode: (form.mode || 'Offline (On Campus)').trim() || 'Offline (On Campus)',
      venue: (form.venue || '').trim(),
      fee: (form.fee || '').trim(),
      standardFee: stdFeeNum,
      planDiscounts: form.festLinkedId?.trim() ? form.planDiscounts || {} : mergedDiscounts,
      capacity: (form.capacity || '').trim(),
      teamSize: (form.teamSize || '').trim(),
      registrationDeadline: form.registrationDeadline || '',
      eligibility: (form.eligibility || '').trim(),
      speaker: (form.speaker || '').trim(),
      certificate: (form.certificate || '').trim(),
      prerequisites: (form.prerequisites || '').trim(),
      thingsToBring: (form.thingsToBring || '').trim(),
      agenda,
      contactInfo: (form.contactInfo || '').trim(),
      format: formatLine,
      summary: (form.summary || '').trim(),
      calendarNote: (form.calendarNote || '').trim(),
      fullDescription: (form.fullDescription || '').trim(),
      festLinkedId: form.festLinkedId?.trim() || undefined,
      whatsappLink: cleanLinks[0]?.url || '',
      groupLinks: cleanLinks,
      instructions: (form.instructions || '').trim(),
      registrationOpen: form.registrationOpen !== false,
      images: form.images || [],
    };

    if (form.sample) {
      saveSample({ ...record, sample: true, divisionSlug: form.divisionSlug });
    } else {
      updateSection('eventDivisions', (prev) =>
        prev.map((div) => {
          const known = div.events.some((item) => item.id === record.id);
          if (div.slug !== form.divisionSlug) {
            // Moved to another event type: take it out of the old one.
            return known ? { ...div, events: div.events.filter((item) => item.id !== record.id) } : div;
          }
          return {
            ...div,
            events: known
              ? div.events.map((item) => (item.id === record.id ? record : item))
              : [record, ...div.events],
          };
        })
      );
    }
    if (division) setView(form.divisionSlug);
    setSavedDay(eventRange(record)?.start || '');
    setEditing(null);
  };

  const handleDelete = (evt) => {
    if (!window.confirm(`Delete "${evt.title}"? It will be removed from the calendar and the Events pages.`)) return;
    if (evt.sample) {
      deleteSample(evt.id);
    } else {
      updateSection('eventDivisions', (prev) =>
        prev.map((div) => ({ ...div, events: div.events.filter((item) => item.id !== evt.id) }))
      );
    }
    if (editing === evt.id) setEditing(null);
  };

  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  const formOpen = editing || editingDiv;

  return (
    <>
      {!formOpen && (
        <>
          <PageHeader title="Events" text="Everything in the calendar and on the Events pages.">
            <Button icon={Plus} onClick={openNewDivision}>Add event type</Button>
            <Button variant="primary" icon={Plus} onClick={() => startNew()}>Add event</Button>
          </PageHeader>
          <Tabs
            label="Event type"
            value={view}
            onChange={setView}
            items={[
              { id: 'calendar', label: 'Calendar' },
              ...divisions.map((d) => ({
                id: d.slug,
                label: d.shortName || d.name,
                count: allEvents.filter((evt) => evt.divisionSlug === d.slug).length,
              })),
            ]}
          />
        </>
      )}

      {editingDiv && (
        <EditorForm
          key={`div-${editingDiv}`}
          title={editingDiv === 'new' ? 'New event type' : `Edit ${divForm.shortName || divForm.name}`}
          saveLabel={editingDiv === 'new' ? 'Add event type' : 'Save'}
          onSubmit={handleSaveDivision}
          onCancel={() => {
            setEditingDiv(null);
            setDivError('');
          }}
        >
          {divError && (
            <div className="adm-wide p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {divError}
            </div>
          )}
          <Field label="Name" required placeholder="e.g. Ideathons & Innovation Sprints" {...setDiv('name')} />
          <Field label="Short name (menu and tabs)" required placeholder="e.g. Ideathons" {...setDiv('shortName')} />
          {editingDiv === 'new' ? (
            <Field
              label="Page address (made from the name if left empty)"
              placeholder="e.g. ideathons"
              {...setDiv('slug')}
            />
          ) : (
            <Field label="Page address" value={`/events/${editingDiv}`} disabled onChange={() => {}} />
          )}
          <Field label="Small label (optional)" placeholder="e.g. DIV 05" {...setDiv('code')} />
          <Field
            label="Tagline (shown on cards)"
            wide
            required
            placeholder="e.g. Rapid pitching, design thinking & prototype sprints."
            {...setDiv('tagline')}
          />
          <Field
            label="Description (optional, shown on its page)"
            wide
            rows={3}
            placeholder="What kind of events are these?"
            {...setDiv('description')}
          />
          <Field
            label="Highlights (optional, one per line)"
            wide
            rows={3}
            placeholder={"Mentored by industry alumni\nOpen to all branches"}
            {...setDiv('highlightsText')}
          />
          <div className="adm-wide">
            <ImagePickerField
              label="Cover photo"
              value={divForm.heroImage}
              onChange={(url) => setDivForm({ ...divForm, heroImage: url })}
            />
          </div>
        </EditorForm>
      )}

      {editing && (
        <EditorForm
          key={form.id}
          title={editing === 'new' ? 'New event' : form.sample ? 'Edit sample event' : 'Edit event'}
          saveLabel="Save event"
          onSubmit={handleSave}
          onCancel={() => setEditing(null)}
          onDelete={editing === 'new' ? undefined : () => handleDelete(form)}
        >
          {editing !== 'new' && !form.sample && (
            <div className="adm-wide"><EventQrButton event={form} label="QR code for posters" /></div>
          )}
          {/* 1. Basic Info */}
          <h4 className="adm-section-title adm-wide">Basic Info</h4>
          <Field label="Event title" wide required placeholder="e.g. Hands-On PCB Design Bootcamp" {...set('title')} />
          <Field
            label="Event type"
            options={divisions.map((d) => [d.slug, d.shortName || d.name])}
            {...set('divisionSlug')}
          />
          <Field
            label="Event mode"
            options={[
              ...new Set([
                'Offline (On Campus)',
                'Online',
                'Hybrid',
                ...allEvents.map((e) => e.mode),
              ].filter(Boolean)),
            ]}
            allowCustom
            customLabel="Choose another…"
            customPlaceholder="e.g. Self-paced, Partner Campus"
            {...set('mode')}
          />
          <Field
            label="Short summary"
            wide
            required
            rows={2}
            placeholder="A brief 1–2 line overview shown on the event card."
            {...set('summary')}
          />
          <Field
            label="One line for the calendar (optional, up to 60 characters)"
            wide
            maxLength={60}
            placeholder="e.g. Design and solder your own board. Left empty, the summary is used."
            {...set('calendarNote')}
          />
          <Field
            label="Full description (optional)"
            wide
            rows={3}
            placeholder="Detailed overview, learning outcomes, or highlights."
            {...set('fullDescription')}
          />
          <div className="adm-wide">
            <MultiImagePickerField
              label="Posters and photos"
              images={form.images || []}
              onChange={(imgs) => setForm({ ...form, images: imgs })}
            />
          </div>

          {/* 2. Date, Time & Venue */}
          <h4 className="adm-section-title adm-wide">Schedule &amp; Venue</h4>
          <Field label="Start date" type="date" required={!form.eventDateText} {...set('startDate')} />
          <Field label="End date (if more than one day)" type="date" min={form.startDate || undefined} {...set('endDate')} />
          {!form.startDate && form.eventDateText && (
            <Field
              label="Current date text (pick Start date above to update)"
              wide
              {...set('eventDateText')}
            />
          )}
          {!eventRange(form) && form.eventDateText && (
            <Field label="Status (until a date is set)" wide options={['Upcoming', 'Completed']} {...set('status')} />
          )}
          <Field label="Duration" required placeholder="e.g. 2 Days, 3 Hours, Full Day" {...set('duration')} />
          <Field label="Venue / Platform" required placeholder="e.g. CBIT Seminar Hall" {...set('venue')} />
          <Field label="Start time (optional)" type="time" {...set('startTime')} />
          <Field label="End time (optional)" type="time" {...set('endTime')} />
          <StatusPreview form={form} now={now} />

          {/* 3. Participation & Registration */}
          <h4 className="adm-section-title adm-wide">Participation &amp; Registration</h4>
          <Field
            label="Non-member fee (₹)"
            type="number"
            min={0}
            placeholder="0 for Free"
            {...set('standardFee')}
          />
          <Field
            label="Fee label (optional)"
            placeholder="e.g. Free for ISF Members"
            {...set('fee')}
          />
          <Field label="Seats / Capacity" placeholder="e.g. 80 Seats, Open to All" {...set('capacity')} />
          <Field label="Team size" placeholder="e.g. Individual, Teams of 2–4" {...set('teamSize')} />
          <Field label="Registration deadline" type="date" {...set('registrationDeadline')} />
          <Field
            label="Registrations status"
            options={[
              ['open', 'Accepting registrations'],
              ['closed', 'Stopped (closed)'],
            ]}
            value={form.registrationOpen === false ? 'closed' : 'open'}
            onChange={(val) => setForm({ ...form, registrationOpen: val !== 'closed' })}
          />
          <Field
            label="Who can attend"
            placeholder="e.g. All B.E. students (Any branch or year)"
            {...set('eligibility')}
          />
          <Field
            label="Registration flow"
            wide
            options={[
              ['', 'Reserve Seat form (no fest registration)'],
              ...getDhyuthiFestEvents(siteData).map((fe) => [fe.id, `DHYUTHI registration: ${fe.name}`]),
            ]}
            {...set('festLinkedId')}
          />
          {!form.festLinkedId ? (
            <PlanDiscountsEditor
              plans={siteData.membershipPlans || []}
              standardFee={form.standardFee}
              isfFee={form.isfFee}
              planDiscounts={form.planDiscounts || {}}
              onChange={(next) => setForm({ ...form, planDiscounts: next })}
            />
          ) : (
            <div className="adm-wide adm-discounts-empty">
              This event uses checkout &amp; member discounts from its linked <strong>DHYUTHI event</strong>. Edit discounts there to change what members pay.
            </div>
          )}

          {/* 4. Additional Details for Attendees */}
          <h4 className="adm-section-title adm-wide">What Attendees Need to Know</h4>
          <Field
            label="Speaker / Host / Mentor"
            placeholder="e.g. Dr. K. Ramesh · Qualcomm"
            {...set('speaker')}
          />
          <Field
            label="Certificates & perks"
            placeholder="e.g. Participation certificate & kits provided"
            {...set('certificate')}
          />
          <Field
            label="Prerequisites / Skill level"
            placeholder="e.g. Beginner friendly — no prior experience"
            {...set('prerequisites')}
          />
          <Field
            label="Things to bring"
            placeholder="e.g. Laptop with KiCad, college ID card"
            {...set('thingsToBring')}
          />
          <Field
            label="Agenda / Topics covered (one per line)"
            wide
            rows={3}
            placeholder={"10:00 AM — Introduction & schematic basics\n12:00 PM — Live PCB layout session"}
            {...set('agendaText')}
          />
          <Field
            label="Coordinator contact (optional)"
            wide
            placeholder="e.g. Ananya · 98765 43210"
            {...set('contactInfo')}
          />

          <h4 className="adm-section-title adm-wide">After registration (only shown on the Next Steps page)</h4>
          <GroupLinksEditor
            links={form.groupLinks || []}
            onChange={(next) => setForm({ ...form, groupLinks: next })}
            labelPlaceholder={`e.g. Join ${form.title || 'event'} WhatsApp group`}
          />
          <Field
            label="Important instructions for registered students (optional)"
            wide
            rows={2}
            placeholder="e.g. Join the group before Friday, carry college ID & laptop."
            {...set('instructions')}
          />
        </EditorForm>
      )}

      {!formOpen && import.meta.env.DEV && (
        <div className="adm-event-samples">
          <p>
            {sampleCount > 0
              ? `${sampleCount} sample events are showing. They are saved only in this browser and never appear on the live website.`
              : 'Sample events are hidden.'}
          </p>
          <Button size="sm" onClick={resetSamples}>{sampleCount > 0 ? 'Reset samples' : 'Show samples'}</Button>
          {sampleCount > 0 && <Button size="sm" onClick={removeSamples}>Remove samples</Button>}
        </div>
      )}

      {!formOpen && !division && (
        <>
          <p className="adm-event-hint">Click a date to add an event, or click an event to edit it.</p>
          <EventCalendar events={allEvents} now={now} onSelect={startEdit} onAddDay={startNew} showDay={savedDay} />
        </>
      )}

      {!formOpen && division && (
        <div className="adm-list">
          <div className="adm-item is-lead">
            <div className="adm-item-body">
              <div>
                <h3>{division.name}</h3>
                <div>{division.tagline}</div>
                <div>Page: /events/{division.slug}</div>
              </div>
            </div>
            <Actions>
              <Button size="sm" icon={Pencil} onClick={() => openEditDivision(division)}>Edit</Button>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                disabled={divisions.length <= 1}
                onClick={() => handleDeleteDivision(division)}
              >
                Delete
              </Button>
              <Button size="sm" icon={ArrowLeft} disabled={divisions.indexOf(division) === 0} onClick={() => moveDivision(division, -1)}>Earlier</Button>
              <Button size="sm" icon={ArrowRight} disabled={divisions.indexOf(division) === divisions.length - 1} onClick={() => moveDivision(division, 1)}>Later</Button>
            </Actions>
          </div>
          {listed.length === 0 && <p className="adm-empty">No events here yet.</p>}
          {listed.map((evt) => {
            const status = getEventStatus(evt, now);
            const dLabel = formatEventDate(evt);
            const durLabel = formatEventDuration(evt);
            const targetRegId = evt.festLinkedId || evt.id;
            const regCount = regCounts[targetRegId] || 0;
            const regOpen = evt.registrationOpen !== false;
            return (
              <div key={evt.id} className="adm-item">
                <div className="adm-item-body">
                  <div>
                    <h3>{evt.title}</h3>
                    <div className="adm-event-sub">
                      {dLabel && <span>{dLabel}</span>}
                      {durLabel && <span>· {durLabel}</span>}
                      {evt.venue && <span>· {evt.venue}</span>}
                    </div>
                    <div className="adm-event-sub">
                      {[evt.mode, formatEventFeeBadge(evt), evt.capacity, evt.teamSize].filter(Boolean).join(' · ') || evt.format}
                    </div>
                    {!evt.sample && (
                      <div className="adm-event-reg-bar">
                        <Button
                          size="sm"
                          variant="primary"
                          icon={Users}
                          onClick={() => setRegEventId(evt.id)}
                        >
                          View registrations ({regCount})
                        </Button>
                        <Button
                          size="sm"
                          variant={regOpen ? 'danger' : 'success'}
                          icon={regOpen ? XCircle : CheckCircle2}
                          onClick={() => toggleEventRegistration(evt)}
                        >
                          {regOpen ? 'Stop registrations' : 'Accept registrations'}
                        </Button>
                        <EventQrButton event={evt} />
                        <Button size="sm" icon={Star} onClick={() => setPlace({ tab: 'feedback', item: evt.festLinkedId || evt.id })}>
                          Feedback
                        </Button>
                        <Button size="sm" icon={Images} onClick={() => setPlace({ tab: 'albums', event: evt.id })}>
                          Photos
                        </Button>
                      </div>
                    )}
                  </div>
                  <span className="adm-event-badges">
                    {evt.sample && <Badge>Sample</Badge>}
                    {!regOpen && <Badge tone="bad">Closed</Badge>}
                    <Badge tone={STATUS_TONE[status]}>{status}</Badge>
                  </span>
                </div>
                <EditDelete name={evt.title} onEdit={() => startEdit(evt)} onDelete={() => handleDelete(evt)} />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

const VAULT_SECTIONS = {
  merchProducts: {
    title: 'Vault: Merch',
    text: 'Clothing and kits in the IETE Vault. Only Executive Board members can buy. Orders are under Vault orders.',
    categories: ['Hoodies & Sweatshirts', 'T-Shirts & Polos', 'Accessories & Kits'],
    idPrefix: 'merch',
    image: '/images/merch-hoodie-black.jpg',
    colors: 'Carbon Black, Royal Cobalt',
    sizes: 'S, M, L, XL, XXL',
    highlights: 'Heavyweight combed cotton fleece\nOfficial CBIT IETE emblem',
    badge: 'New Club Drop',
    price: 999,
    mrp: 1399,
  },
  vaultIds: {
    title: 'Vault: IDs',
    text: 'ID cards, lanyards and holders for the Executive Board. Orders carry the member\'s name, roll number and post for printing. Orders are under Vault orders.',
    categories: ['ID Cards', 'Lanyards & Holders'],
    idPrefix: 'id',
    image: '/images/vault-id-card.svg',
    colors: 'Standard',
    sizes: 'One Size',
    highlights: 'Printed with your name, roll number and EB post',
    badge: 'Executive Board',
    price: 150,
    mrp: 150,
  },
};

const AVAILABILITY_OPTIONS = [
  ['in_stock', 'Available'],
  ['out_of_stock', 'Out of stock'],
  ['hidden', 'Hidden'],
];

const AVAILABILITY_META = {
  in_stock: { label: 'Available', tone: 'ok' },
  out_of_stock: { label: 'Out of stock', tone: 'wait' },
  hidden: { label: 'Hidden', tone: undefined },
};

const normalizeAvailability = (val) =>
  AVAILABILITY_META[val] ? val : 'in_stock';

export function MerchAdmin({ section, place, setPlace }) {
  const cfg = VAULT_SECTIONS[section];
  const { siteData, updateSection } = useSiteData();
  const products = siteData[section] || [];
  const [view, setView] = useState('products');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    id: '',
    title: '',
    category: 'Hoodies & Sweatshirts',
    availability: 'in_stock',
    price: 999,
    mrp: 1399,
    rating: 4.8,
    reviews: 25,
    badge: 'New Drop',
    pickup: `FREE Campus Pickup · ${siteData.siteDetails.desk}`,
    colorsText: 'Obsidian Charcoal, Royal Blue',
    sizesText: 'S, M, L, XL',
    image: '/images/merch-hoodie-black.jpg',
    images: ['/images/merch-hoodie-black.jpg'],
    highlightsText: '',
    whatsappLink: '',
    groupLinks: [],
    instructions: '',
    planDiscounts: {},
  });
  const startNew = () => {
    setEditing('new');
    setForm({
      id: `${cfg.idPrefix}-${Date.now()}`,
      title: '',
      category: cfg.categories[0],
      availability: 'in_stock',
      price: cfg.price,
      mrp: cfg.mrp,
      rating: 4.8,
      reviews: 12,
      badge: cfg.badge,
      pickup: `FREE Campus Pickup · ${siteData.siteDetails.desk}`,
      colorsText: cfg.colors,
      sizesText: cfg.sizes,
      image: cfg.image,
      images: [cfg.image],
      highlightsText: cfg.highlights,
      whatsappLink: '',
      groupLinks: [],
      instructions: '',
      planDiscounts: {},
    });
  };

  const startEdit = (prod) => {
    setEditing(prod.id);
    setForm({
      ...prod,
      availability: normalizeAvailability(prod.availability),
      colorsText: (prod.colors || []).join(', '),
      sizesText: (prod.sizes || []).join(', '),
      images: prod.images?.length ? prod.images : prod.image ? [prod.image] : [],
      highlightsText: (prod.highlights || []).join('\n'),
      whatsappLink: prod.whatsappLink || '',
      groupLinks: groupLinksForEditor(prod.groupLinks, prod.whatsappLink, `Join ${prod.title || 'Order'} WhatsApp Group`),
      instructions: prod.instructions || '',
      planDiscounts: prod.planDiscounts || {},
    });
  };

  useOpenAtStart(place, setPlace, ({ item }) => {
    const found = products.find((x) => x.id === item);
    if (found) startEdit(found);
    else startNew();
  });

  const setProductAvailability = (id, availability) => {
    const next = normalizeAvailability(availability);
    updateSection(section, (prev = []) =>
      prev.map((p) => (p.id === id ? { ...p, availability: next } : p))
    );
  };

  const handleSave = (e) => {
    e.preventDefault();
    const gallery =
      form.images?.length > 0 ? form.images : [form.image || cfg.image];
    const sellPrice = Math.max(1, Number(form.price) || 0);
    const mergedDiscounts = {
      ...(form.planDiscounts || {}),
      ...buildNormalizedPlanDiscounts(
        siteData.membershipPlans || [],
        { price: sellPrice, planDiscounts: form.planDiscounts },
        { defaultMode: 'none', allowLegacyIsfFee: false }
      ),
    };
    const record = {
      id: form.id,
      title: form.title,
      category: (form.category || cfg.categories[0] || 'General').trim(),
      availability: normalizeAvailability(form.availability),
      price: sellPrice,
      mrp: Math.max(sellPrice, Number(form.mrp) || 0),
      planDiscounts: mergedDiscounts,
      rating: Number(form.rating) || 4.8,
      reviews: Number(form.reviews) || 10,
      badge: form.badge,
      pickup: form.pickup,
      image: gallery[0],
      images: gallery,
      colors: (() => {
        const list = form.colorsText.split(',').map((c) => c.trim()).filter(Boolean);
        return list.length ? list : ['Standard'];
      })(),
      sizes: (() => {
        const list = form.sizesText.split(',').map((x) => x.trim()).filter(Boolean);
        return list.length ? list : ['One Size'];
      })(),
      highlights: form.highlightsText
        .split('\n')
        .map((h) => h.trim())
        .filter(Boolean),
      whatsappLink: normalizeGroupLinks(form.groupLinks, '', `Join ${form.title || 'Order'} WhatsApp Group`)[0]?.url || '',
      groupLinks: normalizeGroupLinks(form.groupLinks, '', `Join ${form.title || 'Order'} WhatsApp Group`),
      instructions: (form.instructions || '').trim(),
    };
    updateSection(section, (prev = []) =>
      editing === 'new'
        ? [record, ...prev]
        : prev.map((p) => (p.id === editing ? record : p))
    );
    setEditing(null);
  };

  const deleteProduct = (prod) => {
    if (!window.confirm(`Delete "${prod.title}"? Earlier orders are not affected.`)) return;
    updateSection(section, (prev = []) => prev.filter((p) => p.id !== prod.id), `Deleted "${prod.title}"`);
  };

  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  return (
    <>
      {!editing && (
        <>
          <PageHeader title={cfg.title} text={cfg.text}>
            {view === 'products' && <Button variant="primary" icon={Plus} onClick={startNew}>Add product</Button>}
          </PageHeader>
          <Tabs
            label="Part of the Vault"
            value={view}
            onChange={setView}
            items={[
              { id: 'products', label: 'Products', count: products.length },
              { id: 'after', label: 'After an order' },
            ]}
          />
        </>
      )}

      {view === 'after' && (
        <NextStepsForm
          prefix="vault"
          title="After an order"
          note="Shown on the confirmation page after any Vault order (merch and IDs). A product can also have its own links."
          linkName="Join IETE Vault Updates Group"
          placeholder="e.g. Pickup timing 1–4 PM at ECE Block desk."
        />
      )}

      {editing && (
        <EditorForm
          key={editing}
          title={editing === 'new' ? 'New product' : 'Edit product'}
          saveLabel="Save product"
          onSubmit={handleSave}
          onCancel={() => setEditing(null)}
        >
          <Field label="Product title" wide required {...set('title')} />
          <div className="adm-wide">
            <MultiImagePickerField
              label="Product photos (the first is the cover)"
              images={form.images || []}
              onChange={(imgs) => setForm({ ...form, images: imgs, image: imgs[0] || form.image })}
            />
          </div>
          <Field
            label="Category"
            required
            options={[
              ...new Set([
                ...cfg.categories,
                ...products.map((p) => p.category),
              ].filter(Boolean)),
            ]}
            allowCustom
            customLabel="Choose another…"
            customPlaceholder="e.g. Stickers & Decals, Caps, Keychains"
            {...set('category')}
          />
          <Field label="Badge" placeholder="e.g. Limited Drop" {...set('badge')} />
          <Field label="Availability" options={AVAILABILITY_OPTIONS} {...set('availability')} />
          <Field label="Selling price (₹)" type="number" min={1} required {...set('price')} />
          <Field label="Price before discount (₹, optional)" type="number" min={1} {...set('mrp')} />
          <PlanDiscountsEditor
            plans={siteData.membershipPlans || []}
            standardFee={form.price}
            planDiscounts={form.planDiscounts || {}}
            defaultMode="none"
            allowLegacyIsfFee={false}
            onChange={(next) => setForm({ ...form, planDiscounts: next })}
          />
          <Field label="Colors (separate with commas)" {...set('colorsText')} />
          <Field label="Sizes (separate with commas)" placeholder="S, M, L, XL" {...set('sizesText')} />
          <Field label="Pickup line on the product (optional)" wide {...set('pickup')} />
          <Field label="Highlights (one per line)" wide rows={3} {...set('highlightsText')} />
          <h4 className="adm-section-title adm-wide">After payment (optional links for this product)</h4>
          <GroupLinksEditor
            links={form.groupLinks || []}
            onChange={(next) => setForm({ ...form, groupLinks: next })}
            labelPlaceholder="e.g. Join Hoodie Drop WhatsApp Group"
          />
          <Field
            label="Important instructions (optional)"
            wide
            rows={2}
            placeholder="e.g. Batch printing takes 5 days — updates in WhatsApp group."
            {...set('instructions')}
          />
        </EditorForm>
      )}

      {!editing && view === 'products' && <div className="adm-list">
        {products.length === 0 && <p className="adm-empty">No products yet.</p>}
        {products.map((prod, i) => {
          const status = normalizeAvailability(prod.availability);
          const meta = AVAILABILITY_META[status];
          return (
            <div key={prod.id} className="adm-item">
              <div className="adm-item-body">
                <MoveButtons
                  name={prod.title}
                  index={i}
                  count={products.length}
                  onMove={(step) => updateSection(section, (prev = []) => moved(prev, prev.findIndex((p) => p.id === prod.id), step), 'Order of products')}
                />
                <img src={prod.image} alt="" style={status === 'hidden' ? { opacity: 0.45 } : undefined} />
                <div>
                  <h3>{prod.title}</h3>
                  <div>
                    {prod.category}
                    {(siteData.membershipPlans || [])
                      .map((p) => {
                        const r = prod.planDiscounts?.[p.id];
                        if (!r || r.mode === 'none') return null;
                        const lbl =
                          r.mode === 'free'
                            ? 'Free'
                            : r.mode === 'percent'
                            ? `${r.value}% off`
                            : `₹${r.value} off`;
                        return `${p.year || p.badge || p.name}: ${lbl}`;
                      })
                      .filter(Boolean)
                      .map((s) => ` · ${s}`)
                      .join('')}
                  </div>
                  <div className="mt-1">
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </div>
                </div>
                <div className="adm-item-price">
                  ₹{prod.price}
                  {prod.mrp > prod.price && <s>₹{prod.mrp}</s>}
                </div>
              </div>
              <div className="adm-actions">
                <Button size="sm" icon={Pencil} onClick={() => startEdit(prod)} aria-label={`Edit ${prod.title}`}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Trash2}
                  onClick={() => deleteProduct(prod)}
                  aria-label={`Delete ${prod.title}`}
                >
                  Delete
                </Button>
                <select
                  className="adm-input"
                  aria-label={`Availability for ${prod.title}`}
                  value={status}
                  onChange={(e) => setProductAvailability(prod.id, e.target.value)}
                  style={{ height: '2rem', padding: '0 0.5rem', fontSize: '0.75rem' }}
                >
                  {AVAILABILITY_OPTIONS.map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>}
    </>
  );
}
