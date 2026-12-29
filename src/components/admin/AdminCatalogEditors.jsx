import React, { useMemo, useState } from 'react';
import { Check, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import {
  computeFestPlanPricing,
  resolvePlanDiscountRule,
  buildNormalizedPlanDiscounts,
} from '../../utils/pricing';
import {
  durationFrom,
  formatEventDate,
  formatEventDuration,
  formatEventFeeBadge,
  normalizeEventForEditor,
} from '../../utils/eventDetails';
import { festEventsNow, festTwinOf, isRegistrationOpen, teamSizeText } from '../../utils/events';
import { eventRange, getEventStatus } from '../../utils/eventSchedule';
import { useAllEvents, useNow } from '../../utils/useEvents';
import { deleteSample, removeSamples, resetSamples, saveSample } from '../../utils/sampleEvents';
import EventCalendar from '../EventCalendar';
import MultiImagePickerField from './MultiImagePickerField';
import ImagePickerField from './ImagePickerField';
import GroupLinksEditor from './GroupLinksEditor';
import NextSteps, { AfterLine } from './NextStepsForm';
import { RegistrationsAdmin, useRecords, isPaid } from './AdminRecords';
import { groupLinksForEditor, normalizeGroupLinks } from '../../utils/groupLinks';
import { toSlug } from '../../utils/siteLayout';
import { makeText, sharedWords } from '../../utils/siteText';
import { Actions, Badge, Button, EditorForm, Field, PageHeader, PickList, PickRow, Tabs, TypedElsewhere, moved, useOpenAtStart } from './AdminUI';
import { Arranged, WEBSITE_ORDER } from './ListTools';
import { eventFields, productFields } from './listFields';
import { DragHandle, OrderList } from './DragOrder';
import { EventPanel, RegistrationFields, RegistrationSelect, STATUS_TONE, ScheduleFields, useRegistrationSwitch } from './EventParts';
import { EventQrButton } from './QrCodes';
import { StatusSelect } from './Status';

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

export function EventsAdmin({ showToast, place, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const allEvents = useAllEvents();
  const now = useNow();
  const festName = sharedWords(siteData).fest;
  const festStore = useRecords('fest');
  const [view, setView] = useState('calendar'); // 'calendar' or a division's slug
  const [ordering, setOrdering] = useState(false); // the order of the event types is open
  const [regEventId, setRegEventId] = useState(null);
  const [openId, setOpenId] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_EVENT);
  const [savedDay, setSavedDay] = useState('');
  const [editingDiv, setEditingDiv] = useState(null); // null | 'new' | division.slug
  const [divError, setDivError] = useState('');
  const [divForm, setDivForm] = useState({
    slug: '',
    name: '',
    shortName: '',
    tagline: '',
    description: '',
    highlightsText: '',
    heroImage: '/images/campus-auditorium-seminar.jpg',
  });
  const switchRegistration = useRegistrationSwitch(showToast);

  const regCounts = useMemo(() => {
    const counts = {};
    for (const r of festStore.records) {
      if (!isPaid(r) || !r.eventId) continue;
      counts[r.eventId] = (counts[r.eventId] || 0) + 1;
    }
    return counts;
  }, [festStore.records]);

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
          registrationOpen: isRegistrationOpen(activeRegEvent, now),
          onToggleOpen: () => switchRegistration(activeRegEvent, !isRegistrationOpen(activeRegEvent, now)),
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

  const moveDivision = (slug, step) =>
    updateSection('eventDivisions', (prev) => moved(prev, prev.findIndex((d) => d.slug === slug), step), 'Order of event types');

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

  // The lists show an event with the details of its fest event. The form has what is saved here.
  const startEdit = ({ id, divisionSlug, sample }) => {
    const evt = sample ? allEvents.find((x) => x.id === id) : divisions.find((d) => d.slug === divisionSlug).events.find((x) => x.id === id);
    setEditing(id);
    setForm({
      ...normalizeEventForEditor(evt),
      groupLinks: groupLinksForEditor(evt.groupLinks, '', `Join ${evt.title || 'Event'} WhatsApp Group`),
      divisionSlug,
      sample,
      festLinkedId: festTwinOf(siteData, evt) ? evt.festLinkedId : '',
    });
  };

  const handleSave = (e) => {
    e.preventDefault();
    const agenda = String(form.agendaText || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const hasStdFee = form.standardFee !== '' && form.standardFee !== null && form.standardFee !== undefined;
    const stdFeeNum = hasStdFee ? Math.max(0, Number(form.standardFee) || 0) : '';
    const mergedDiscounts = {
      ...(form.planDiscounts || {}),
      ...buildNormalizedPlanDiscounts(
        siteData.membershipPlans || [],
        { standardFee: stdFeeNum === '' ? 0 : stdFeeNum, isfFee: form.isfFee, planDiscounts: form.planDiscounts },
        { defaultMode: memberDefault }
      ),
    };

    const title = (fest ? fest.title : form.title).trim();
    const record = {
      id: form.id,
      title,
      status: form.status, // only used while the event has no date; otherwise the dates decide
      startDate: form.startDate || '',
      endDate: form.endDate || '',
      eventDateText: form.startDate ? '' : (form.eventDateText || '').trim(),
      duration: durationFrom(form) ? '' : (form.duration || '').trim(),
      startTime: form.startTime || '',
      endTime: form.endTime || '',
      mode: (form.mode || 'Offline (On Campus)').trim() || 'Offline (On Campus)',
      venue: (form.venue || '').trim(),
      fee: hasStdFee ? '' : (form.fee || '').trim(),
      standardFee: stdFeeNum,
      planDiscounts: mergedDiscounts,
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
      summary: (form.summary || '').trim(),
      calendarNote: (form.calendarNote || '').trim(),
      fullDescription: (form.fullDescription || '').trim(),
      festLinkedId: form.festLinkedId?.trim() || undefined,
      groupLinks: normalizeGroupLinks(form.groupLinks, '', `Join ${title || 'Event'} WhatsApp Group`),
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
  // The same event in the fest: it has the name and everything about registering
  const fest = festEventsNow(siteData).find((f) => f.id === form.festLinkedId);
  const festChoices = festEventsNow(siteData).filter((f) => !f.twinId || f.twinId === form.id);
  const memberDefault = editing === 'new' ? 'free' : 'none';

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
          {fest ? (
            <TypedElsewhere label="Event title" button={`Change in ${festName} fest`} onOpen={() => setPlace({ tab: 'dhyuthi', item: fest.id }, true)}>
              {fest.title}
            </TypedElsewhere>
          ) : (
            <Field label="Event title" wide required placeholder="e.g. Hands-On PCB Design Bootcamp" {...set('title')} />
          )}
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
          <ScheduleFields form={form} setForm={setForm} now={now} onCalendar />

          {/* 3. Participation & Registration */}
          <h4 className="adm-section-title adm-wide">Participation &amp; Registration</h4>
          {festChoices.length > 0 && (
            <Field
              label={`Is this also an event of the ${festName} fest?`}
              wide
              options={[['', 'No, students register here'], ...festChoices.map((f) => [f.id, `Yes: ${f.title}`])]}
              {...set('festLinkedId')}
            />
          )}
          <Field label="Seats / Capacity" placeholder="e.g. 80 Seats, Open to All" {...set('capacity')} />
          <Field
            label="Who can attend"
            placeholder="e.g. All B.E. students (Any branch or year)"
            {...set('eligibility')}
          />
          {fest ? (
            <>
              <Field label="Last day to register (optional)" type="date" wide {...set('registrationDeadline')} />
              <TypedElsewhere label="Fee, team size and registrations" button={`Change in ${festName} fest`} onOpen={() => setPlace({ tab: 'dhyuthi', item: fest.id }, true)}>
                {[formatEventFeeBadge({ standardFee: Number(fest.standardFee) || 0 }), teamSizeText(fest), fest.registrationOpen === false ? 'Registrations closed' : 'Registrations open'].join(' · ')}.
                Member discounts, links and instructions are there too.
              </TypedElsewhere>
            </>
          ) : (
            <>
              <RegistrationFields form={form} setForm={setForm} />
              <Field label="Fee (₹)" type="number" min={0} placeholder="0 for Free" {...set('standardFee')} />
              <Field label="Team size" placeholder="e.g. Individual, Teams of 2–4" {...set('teamSize')} />
              {form.fee && form.standardFee === '' && (
                <Field label="Current fee text (enter the fee above to replace it)" wide {...set('fee')} />
              )}
              <PlanDiscountsEditor
                plans={siteData.membershipPlans || []}
                standardFee={form.standardFee}
                isfFee={form.isfFee}
                planDiscounts={form.planDiscounts || {}}
                defaultMode={memberDefault}
                onChange={(next) => setForm({ ...form, planDiscounts: next })}
              />
            </>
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

          {!fest && (
            <>
              <h4 className="adm-section-title adm-wide">After registration (only registered students see this)</h4>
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
                placeholder="e.g. Join the group before Friday, carry college ID & laptop."
                {...set('instructions')}
              />
            </>
          )}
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
              <Button size="sm" icon={ordering ? Check : GripVertical} disabled={divisions.length < 2} aria-expanded={ordering} onClick={() => setOrdering(!ordering)}>{ordering ? 'Done' : 'Change order'}</Button>
            </Actions>
          </div>
          {ordering && <div className="adm-item"><OrderList items={divisions.map((d) => ({ id: d.slug, name: d.name }))} onMove={moveDivision} /></div>}
          {listed.length === 0 && <p className="adm-empty">No events here yet.</p>}
        </div>
      )}

      {!formOpen && division && listed.length > 0 && (
        <Arranged key={view} rows={listed} fields={eventFields({ now, countOf: (e) => regCounts[e.festLinkedId || e.id] || 0 })} placeholder="Search by name, venue, speaker or kind">
          {(rows) => (
            <PickList edits>
              {rows.map((evt) => {
                const status = getEventStatus(evt, now);
                const isOpen = openId === evt.id;
                return (
                  <PickRow
                    key={evt.id}
                    name={evt.title}
                    title={(
                      <>
                        <div className="adm-cell-line"><strong>{evt.title}</strong></div>
                        <div className="adm-muted">{[formatEventDate(evt), formatEventDuration(evt), evt.venue].filter(Boolean).join(' · ')}</div>
                      </>
                    )}
                    info={(
                      <>
                        <div className="adm-cell-line">
                          <Badge tone={STATUS_TONE[status]}>{status}</Badge>
                          {!evt.sample && <span className="adm-muted">{regCounts[evt.festLinkedId || evt.id] || 0} registered</span>}
                        </div>
                        <div className="adm-muted">{[evt.mode, formatEventFeeBadge(evt), evt.capacity, evt.teamSize].filter(Boolean).join(' · ') || evt.format}</div>
                      </>
                    )}
                    status={evt.sample
                      ? <Badge>Sample</Badge>
                      : <RegistrationSelect event={evt} onSwitch={switchRegistration} />}
                    action={<Button size="sm" icon={Pencil} onClick={() => startEdit(evt)} aria-label={`Edit ${evt.title}`}>Edit</Button>}
                    button={evt.sample && <Button size="sm" variant="danger" icon={Trash2} onClick={() => handleDelete(evt)} aria-label={`Delete ${evt.title}`}>Delete</Button>}
                    open={isOpen}
                    onOpen={() => setOpenId(isOpen ? '' : evt.id)}
                  >
                    <EventPanel
                      event={evt}
                      count={regCounts[evt.festLinkedId || evt.id] || 0}
                      feedbackId={evt.festLinkedId || evt.id}
                      onRegistrations={() => setRegEventId(evt.id)}
                      onDelete={() => handleDelete(evt)}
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
    price: 150,
    mrp: 150,
  },
};

const AVAILABILITY = [['in_stock', 'Available', 'ok'], ['out_of_stock', 'Out of stock', 'wait'], ['hidden', 'Hidden', undefined]];

const normalizeAvailability = (val) =>
  AVAILABILITY.some(([id]) => id === val) ? val : 'in_stock';
const PRODUCT_FIELDS = productFields({ statuses: AVAILABILITY, statusOf: (p) => normalizeAvailability(p.availability) });

export function MerchAdmin({ section, place, setPlace }) {
  const cfg = VAULT_SECTIONS[section];
  const { siteData, updateSection } = useSiteData();
  const products = siteData[section] || [];
  const view = place.view === 'after' ? 'after' : 'products';
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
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
      pickup: '',
      colorsText: cfg.colors,
      sizesText: cfg.sizes,
      image: cfg.image,
      images: [cfg.image],
      highlightsText: cfg.highlights,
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
      pickup: (form.pickup || '').trim(),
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
    };
    // Its links and instructions are typed in the "After an order" tab, and stay as they are
    updateSection(section, (prev = []) =>
      editing === 'new'
        ? [record, ...prev]
        : prev.map((p) => (p.id === editing ? { ...p, ...record } : p))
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
      {!editing && !(view === 'after' && place.item) && (
        <>
          <PageHeader title={cfg.title} text={cfg.text}>
            {view === 'products' && <Button variant="primary" icon={Plus} onClick={startNew}>Add product</Button>}
          </PageHeader>
          <Tabs
            label="Part of the Vault"
            value={view}
            onChange={(id) => setPlace({ tab: place.tab, view: id }, true)}
            items={[
              { id: 'products', label: 'Products', count: products.length },
              { id: 'after', label: 'After an order' },
            ]}
          />
        </>
      )}

      {view === 'after' && <NextSteps kind="vault" section={section} place={place} setPlace={setPlace} />}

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
          <Field label="Availability" options={AVAILABILITY.map(([id, label]) => [id, label])} {...set('availability')} />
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
          <Field
            label="Its own pickup line (optional)"
            wide
            placeholder={`Left empty: ${makeText(siteData)('vault.shop.pickup')}`}
            note="{desk} becomes the desk from Site details, also in the highlights."
            {...set('pickup')}
          />
          <Field label="Highlights (one per line)" wide rows={3} {...set('highlightsText')} />
          <AfterLine
            kind="vault"
            item={products.find((p) => p.id === editing) || {}}
            isNew={editing === 'new'}
            onOpen={() => setPlace({ tab: place.tab, view: 'after', item: editing }, true) && setEditing(null)}
          />
        </EditorForm>
      )}

      {!editing && view === 'products' && products.length === 0 && <div className="adm-list"><p className="adm-empty">No products yet.</p></div>}
      {!editing && view === 'products' && products.length > 0 && (
        <Arranged key={section} rows={products} fields={PRODUCT_FIELDS} placeholder="Search by name, category, color or size" {...WEBSITE_ORDER}>
          {(rows, tools) => (
            <PickList edits className="is-wordy">
              {rows.map((prod, i) => {
                const status = normalizeAvailability(prod.availability);
                const discounts = (siteData.membershipPlans || [])
                  .map((p) => {
                    const r = prod.planDiscounts?.[p.id];
                    if (!r || r.mode === 'none') return null;
                    return `${p.year || p.name}: ${r.mode === 'free' ? 'Free' : r.mode === 'percent' ? `${r.value}% off` : `₹${r.value} off`}`;
                  })
                  .filter(Boolean);
                return (
                  <PickRow
                    key={prod.id}
                    drags
                    name={prod.title}
                    className={status === 'hidden' ? 'is-off' : undefined}
                    title={(
                      <div className="adm-cell-lead">
                        <DragHandle
                          name={prod.title}
                          index={i}
                          count={products.length}
                          off={tools.isArranged}
                          onMove={(step) => updateSection(section, (prev = []) => moved(prev, prev.findIndex((p) => p.id === prod.id), step), 'Order of products')}
                        />
                        <img src={prod.image} alt="" />
                        <div><strong>{prod.title}</strong></div>
                      </div>
                    )}
                    info={(
                      <>
                        <div className="adm-cell-line"><strong>₹{prod.price}</strong>{prod.mrp > prod.price && <s className="adm-muted">₹{prod.mrp}</s>}</div>
                        <div className="adm-muted">{[prod.category, ...discounts].join(' · ')}</div>
                      </>
                    )}
                    status={<StatusSelect what="Availability" name={prod.title} value={status} choices={AVAILABILITY} onPick={(next) => setProductAvailability(prod.id, next)} />}
                    action={<Button size="sm" icon={Pencil} onClick={() => startEdit(prod)} aria-label={`Edit ${prod.title}`}>Edit</Button>}
                    button={<Button size="sm" variant="danger" icon={Trash2} onClick={() => deleteProduct(prod)} aria-label={`Delete ${prod.title}`}>Delete</Button>}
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
