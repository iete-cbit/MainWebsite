import React from 'react';
import { Images, Star, Users } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { durationFrom, formatEventDate, formatTime12h } from '../../utils/eventDetails';
import { registrationChanges, registrationState } from '../../utils/events';
import { eventRange, getEventStatus } from '../../utils/eventSchedule';
import { Badge, Button, Field, OpenHead } from './AdminUI';
import { EventQrButton } from './QrCodes';
import { StatusSelect } from './Status';

/** What the forms and lists of calendar events and fest events have in common. */

export const STATUS_TONE = { Upcoming: 'info', Ongoing: 'ok' };

const OPEN_OR_CLOSED = [['open', 'Registrations open', 'ok'], ['closed', 'Registrations closed', 'bad']];
const OVER = ['over', 'Closed: last day passed', 'bad'];

/** Opens or stops the registrations of an event, wherever it is shown. */
export function useRegistrationSwitch(showToast) {
  const { siteData, updateSections } = useSiteData();
  return (event, open) => {
    const title = event.title || event.name;
    const wasOver = registrationState(event) === 'over';
    updateSections(registrationChanges(siteData, event.id, open), `Registrations ${open ? 'opened' : 'stopped'} for "${title}"`);
    showToast?.(
      open
        ? `Registrations are open for "${title}".${wasOver ? ' The last day to register had passed, so it was taken off.' : ''}`
        : `Registrations stopped for "${title}".`
    );
  };
}

/** Whether students can register now, as a choice in the line of an event. */
export function RegistrationSelect({ event, onSwitch }) {
  const state = registrationState(event);
  return (
    <StatusSelect
      what="Registrations"
      name={event.title}
      value={state}
      choices={state === 'over' ? [...OPEN_OR_CLOSED, OVER] : OPEN_OR_CLOSED}
      onPick={(to) => onSwitch(event, to === 'open')}
    />
  );
}

/** The same choice inside a form. */
export function RegistrationFields({ form, setForm }) {
  const over = registrationState(form) === 'over';
  return (
    <>
      <Field
        label="Registrations"
        options={[['open', 'Open'], ['closed', 'Closed']]}
        value={form.registrationOpen === false ? 'closed' : 'open'}
        onChange={(to) => setForm({ ...form, registrationOpen: to !== 'closed' })}
      />
      <Field
        label="Last day to register (optional)"
        type="date"
        note={over ? 'This day has passed, so registrations are closed.' : 'Registrations close by themselves after this day.'}
        value={form.registrationDeadline}
        onChange={(registrationDeadline) => setForm({ ...form, registrationDeadline })}
      />
    </>
  );
}

/** Everything else about an event, behind "Open". */
export function EventPanel({ event, count, feedbackId, onRegistrations, onDelete, setPlace }) {
  return (
    <div className="adm-panel adm-person">
      <OpenHead name={event.title} onDelete={onDelete} />
      <div className="adm-person-do">
        <Button size="sm" variant="primary" icon={Users} onClick={onRegistrations}>Registrations{count === undefined ? '' : ` (${count})`}</Button>
        <EventQrButton event={event} />
        <Button size="sm" icon={Star} onClick={() => setPlace({ tab: 'feedback', item: feedbackId })}>Feedback</Button>
        <Button size="sm" icon={Images} onClick={() => setPlace({ tab: 'albums', event: event.id })}>Photos</Button>
      </div>
    </div>
  );
}

/** "16:00" when someone who typed 04:00 surely meant the afternoon, or ''. */
function afternoonOf({ startTime, endTime }) {
  const m = /^(\d{2}):(\d{2})$/.exec(endTime || '');
  if (!m || !startTime || Number(m[1]) >= 8) return '';
  const later = `${Number(m[1]) + 12}:${m[2]}`;
  return later > startTime && startTime > endTime ? later : '';
}

/**
 * When and where. How long it takes and the status come from the dates and times, so only an event
 * whose dates do not say it asks for the duration.
 * onCalendar: the event is on the Events pages, and needs a date
 */
export function ScheduleFields({ form, setForm, now, onCalendar }) {
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const duration = durationFrom(form);
  const status = getEventStatus(form, now);
  const afternoon = afternoonOf(form);
  const optional = onCalendar ? '' : ' (optional)';
  return (
    <>
      <Field label={`Start date${optional}`} type="date" required={onCalendar && !form.eventDateText} {...set('startDate')} />
      <Field label="End date (if more than one day)" type="date" min={form.startDate || undefined} {...set('endDate')} />
      {!form.startDate && form.eventDateText && (
        <Field label="Current date text (pick a start date above to replace it)" wide {...set('eventDateText')} />
      )}
      {onCalendar && !eventRange(form) && form.eventDateText && (
        <Field label="Status (until a date is set)" wide options={['Upcoming', 'Completed']} {...set('status')} />
      )}
      <Field label="Start time (optional)" type="time" {...set('startTime')} />
      <Field label="End time (optional)" type="time" {...set('endTime')} />
      {afternoon && (
        <p className="adm-wide adm-event-status adm-warn">
          <span>It ends at {formatTime12h(form.endTime)}, in the night. Did you mean {formatTime12h(afternoon)}?</span>
          <Button size="sm" data-changes onClick={() => setForm({ ...form, endTime: afternoon })}>Change to {formatTime12h(afternoon)}</Button>
        </p>
      )}
      {!form.startTime && form.time && <Field label="Current time text (pick a start time above to replace it)" wide {...set('time')} />}
      {onCalendar && !duration && <Field label="How long (optional)" placeholder="e.g. 3 Hours, Full Day" {...set('duration')} />}
      <Field label={`Venue${onCalendar ? ' or platform' : optional}`} wide={!onCalendar || Boolean(duration)} required={onCalendar} placeholder="e.g. CBIT Seminar Hall" {...set('venue')} />
      {eventRange(form) && (
        <p className="adm-wide adm-event-status">
          <Badge tone={STATUS_TONE[status]}>{status}</Badge>
          <span>
            Shown as <strong>{[formatEventDate(form), duration].filter(Boolean).join(' · ')}</strong>. The status changes by itself
            with these dates and times. Without times, an event counts as ongoing for the whole day.
          </span>
        </p>
      )}
    </>
  );
}
