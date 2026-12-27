import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Clock, MapPin, Star, Ticket, Users, X } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { getDhyuthiFestEvents } from '../utils/dhyuthi';
import EventAlbums from './EventAlbums';
import { EventStatus } from './EventCalendar';
import { getEventStatus } from '../utils/eventSchedule';
import { feedbackAddress } from '../utils/feedback';
import { useStudentProfile } from '../utils/useStudentProfile';
import {
  formatEventDate,
  formatEventDuration,
  formatEventFeeBadge,
  formatEventTime,
} from '../utils/eventDetails';

/** Details of the event picked on the calendar. */
export default function EventDialog({ event, now, onClose }) {
  const { siteData } = useSiteData();
  const { festRegistrations = [] } = useStudentProfile();
  const feedback = festRegistrations.find((r) => r.feedback && !r.feedback.sent && [event.id, event.festLinkedId].includes(r.eventId))?.feedback;
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  const linkedFest = event.festLinkedId
    ? getDhyuthiFestEvents(siteData).find((fe) => fe.id === event.festLinkedId)
    : null;
  const isClosed = event.registrationOpen === false || linkedFest?.registrationOpen === false;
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

        <EventAlbums event={event} />

        <div className="cal-dialog-actions">
          <Link to={`/events/${event.divisionSlug}`} className="cal-link">
            See full details
          </Link>
          {feedback ? (
            <Link to={feedbackAddress(feedback.eventId)} className="ev-cta-btn">
              <Star size={14} aria-hidden="true" /> Give feedback
            </Link>
          ) : status !== 'Completed' && isClosed ? (
            <span
              className="ev-pill"
              style={{
                backgroundColor: '#fef2f2',
                color: '#b91c1c',
                border: '1px solid #fecaca',
                padding: '0.52rem 0.95rem',
                fontSize: '0.78rem',
                fontWeight: 700,
              }}
            >
              Registrations Closed
            </span>
          ) : (
            event.festLinkedId && status !== 'Completed' && (
              <Link to={`/fest-registrations?event=${event.festLinkedId}`} className="ev-cta-btn">
                Register <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )
          )}
        </div>
      </div>
    </dialog>
  );
}
