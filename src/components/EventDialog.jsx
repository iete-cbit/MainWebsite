import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Clock, MapPin, Ticket, Users, X } from 'lucide-react';
import { EventStatus } from './EventCalendar';
import { getEventStatus } from '../utils/eventSchedule';
import {
  formatEventDate,
  formatEventDuration,
  formatEventFeeBadge,
  formatEventTime,
} from '../utils/eventDetails';

/** Details of the event picked on the calendar. */
export default function EventDialog({ event, now, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  const status = getEventStatus(event, now);
  const facts = [
    [Calendar, 'Date', formatEventDate(event)],
    formatEventTime(event)
      ? [Clock, 'Time', formatEventTime(event)]
      : [Clock, 'Duration', formatEventDuration(event)],
    [MapPin, 'Venue', event.venue],
    [Ticket, 'Fee', formatEventFeeBadge(event)],
    [Users, 'Participation', [event.teamSize, event.capacity].filter(Boolean).join(' · ')],
  ].filter(([, , value]) => String(value ?? '').trim());

  return (
    <dialog
      ref={ref}
      className="cal-dialog"
      aria-labelledby="cal-dialog-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <div className="cal-dialog-body">
        <div className="cal-dialog-top">
          <EventStatus status={status} />
          <span>{event.divisionName}</span>
          <button type="button" onClick={() => ref.current.close()} aria-label="Close">
            <X aria-hidden="true" />
          </button>
        </div>

        <h3 id="cal-dialog-title">{event.title}</h3>
        {(event.summary || event.calendarNote) && <p>{event.summary || event.calendarNote}</p>}

        {facts.length > 0 && (
          <dl>
            {facts.map(([Icon, label, value]) => (
              <div key={label}>
                <Icon aria-hidden="true" />
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="cal-dialog-actions">
          <Link to={`/events/${event.divisionSlug}`} className="cal-link">
            See full details
          </Link>
          {event.festLinkedId && status !== 'Completed' && (
            <Link to={`/fest-registrations?event=${event.festLinkedId}`} className="ev-cta-btn">
              Register <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </dialog>
  );
}
