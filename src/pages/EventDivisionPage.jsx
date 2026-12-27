import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Ticket,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  X,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Award,
  Backpack,
  BookOpen,
  Phone,
  GraduationCap,
  CreditCard,
  Star,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile, notifyStudentAuthChange } from '../utils/useStudentProfile';
import { api } from '../utils/api';
import { startCheckout } from '../utils/razorpay';
import { saveNextSteps } from '../utils/nextStepsStorage';
import {
  formatEventDate,
  formatEventDuration,
  formatEventTime,
  formatDeadline,
  formatEventFeeBadge,
  hasStructuredPricing,
  hasExtraEventDetails,
} from '../utils/eventDetails';
import { computeFestPlanPricing } from '../utils/pricing';
import { getDhyuthiFestEvents } from '../utils/dhyuthi';
import { getEventStatus } from '../utils/eventSchedule';
import { feedbackAddress } from '../utils/feedback';
import { useEventDivisions, useNow } from '../utils/useEvents';
import EventAlbums from '../components/EventAlbums';
import PhotoGalleryStrip from '../components/PhotoGalleryStrip';
import ScrollRevealText from '../components/ScrollRevealText';

export default function EventDivisionPage({ onOpenSimulator }) {
  const { divisionSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const { membershipPlans = [] } = siteData;
  const eventDivisions = useEventDivisions();
  const now = useNow();
  const division = eventDivisions.find((d) => d.slug === divisionSlug);
  const festMap = new Map(getDhyuthiFestEvents(siteData).map((fe) => [fe.id, fe]));
  const hasActiveMember = Boolean(student?.authed && student?.hasActiveMembership && student?.activeMembership);
  const activePlanId = hasActiveMember ? String(student.activeMembership.planId || '') : '';
  const activePlanName = hasActiveMember ? String(student.activeMembership.planName || 'IETE-ISF Membership') : '';

  const [expandedIds, setExpandedIds] = useState({});
  const [rsvpEvent, setRsvpEvent] = useState(null);
  const [rsvpForm, setRsvpForm] = useState({
    name: '',
    rollNo: '',
    email: '',
    phone: '',
    college: 'CBIT, Hyderabad',
  });

  useEffect(() => {
    if (!student?.authed) return;
    const p = student.profile || {};
    const acct = student.studentAccount || {};
    setRsvpForm((prev) => ({
      name: prev.name || p.name || '',
      rollNo: prev.rollNo || acct.rollNo || p.rollNo || '',
      email: prev.email || acct.email || p.email || '',
      phone: prev.phone || p.phone || '',
      college: prev.college === 'CBIT, Hyderabad' && p.college ? p.college : prev.college || 'CBIT, Hyderabad',
    }));
  }, [student]);

  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [rsvpError, setRsvpError] = useState('');
  const [openingId, setOpeningId] = useState('');

  const registeredByEventId = new Map();
  if (student?.authed && Array.isArray(student.festRegistrations)) {
    for (const reg of student.festRegistrations) {
      if (reg?.eventId) registeredByEventId.set(reg.eventId, reg);
    }
  }

  // If redirected back from /login?next=/events/<slug>?register=<eventId>, auto-open the form
  const registerParam = searchParams.get('register');
  useEffect(() => {
    if (!registerParam || !division || student.loading || !student.authed) return;
    const target = (division.events || []).find((e) => e.id === registerParam);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('register');
    setSearchParams(nextParams, { replace: true });
    if (!target || target.registrationOpen === false) return;
    if (registeredByEventId.has(target.id)) return;
    setRsvpEvent(target);
    setRsvpError('');
  }, [registerParam, division, student.loading, student.authed]);

  // From a QR code or shared link: show that event first, with all its details
  const eventParam = searchParams.get('event');
  const hasEvent = Boolean(eventParam && division?.events.some((e) => e.id === eventParam));
  useEffect(() => {
    if (!hasEvent) return undefined;
    setExpandedIds((prev) => ({ ...prev, [eventParam]: true }));
    const show = () => document.getElementById(`event-${eventParam}`)?.scrollIntoView({ block: 'start', behavior: 'instant' });
    const timer = setTimeout(show, 80);
    return () => clearTimeout(timer);
  }, [hasEvent, eventParam]);

  const openNextSteps = async (reg) => {
    setOpeningId(reg.id);
    try {
      const res = await api(
        `/api/member?action=next-steps&kind=fest&id=${encodeURIComponent(reg.id)}`
      );
      if (res?.nextSteps) {
        saveNextSteps(res.nextSteps);
        navigate('/next-steps', { state: { nextSteps: res.nextSteps } });
        return;
      }
    } catch {
      // Fallback to Student Portal if server lookup fails
    } finally {
      setOpeningId('');
    }
    navigate('/login');
  };

  const toggleExpand = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getEventPricing = (evt) => {
    if (!evt) return { standardFee: 0, discountAmount: 0, finalFee: 0, hasDiscount: false, label: '' };
    const linked = evt.festLinkedId ? festMap.get(evt.festLinkedId) : null;
    const source = linked || {
      standardFee: Number(evt.standardFee) || 0,
      isfFee: evt.isfFee,
      planDiscounts: evt.planDiscounts || {},
    };
    return computeFestPlanPricing(source, hasActiveMember ? activePlanId : '');
  };

  const handleStartRegistration = (evt) => {
    if (student.loading) return;
    if (!student.authed) {
      const dest = evt.festLinkedId
        ? `/fest-registrations?event=${encodeURIComponent(evt.festLinkedId)}`
        : `/events/${division.slug}?register=${encodeURIComponent(evt.id)}`;
      navigate(`/login?next=${encodeURIComponent(dest)}`);
      return;
    }
    if (evt.festLinkedId) {
      navigate(`/fest-registrations?event=${encodeURIComponent(evt.festLinkedId)}`);
      return;
    }
    setRsvpEvent(evt);
    setRsvpError('');
  };

  const handleReserve = async (e) => {
    e.preventDefault();
    if (!rsvpEvent) return;
    if (!student?.authed) {
      navigate(`/login?next=${encodeURIComponent(`/events/${division.slug}?register=${rsvpEvent.id}`)}`);
      return;
    }
    if (!rsvpForm.name.trim() || !rsvpForm.rollNo.trim() || !rsvpForm.email.trim() || !rsvpForm.phone.trim()) {
      setRsvpError('Please fill in all required registration fields.');
      return;
    }
    setRsvpBusy(true);
    setRsvpError('');
    try {
      const record = await startCheckout(
        {
          kind: 'fest',
          eventId: rsvpEvent.id,
          divisionSlug: division?.slug || '',
          college: rsvpForm.college.trim(),
          leader: {
            name: rsvpForm.name.trim(),
            rollNo: rsvpForm.rollNo.trim(),
            email: rsvpForm.email.trim(),
            phone: rsvpForm.phone.trim(),
          },
        },
        { onOpenSimulator }
      );
      const nextSteps = record.nextSteps || {
        kind: 'seat',
        referenceId: record.id || '',
        paymentId: record.paymentId || '',
        amount: Number(record.amount || 0),
        isTest: record.paymentMode === 'simulator',
        studentName: rsvpForm.name.trim(),
        rollNo: rsvpForm.rollNo.trim(),
        badge: 'Event Registration Confirmed',
        title: `You're registered for ${rsvpEvent.title}!`,
        subtitle: [formatEventDate(rsvpEvent) || rsvpEvent.date, rsvpEvent.venue].filter(Boolean).join(' · '),
        slot: '',
        instructions: '',
        whatsappGroups: [],
        backTo: division?.slug ? `/events/${division.slug}` : '/events',
        backLabel: 'Back to Events',
      };
      saveNextSteps(nextSteps);
      notifyStudentAuthChange();
      setRsvpEvent(null);
      navigate('/next-steps', { state: { nextSteps } });
    } catch (err) {
      setRsvpError(err.message);
    } finally {
      setRsvpBusy(false);
    }
  };

  if (!division) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center">
        <h1 className="font-display font-bold text-3xl mb-4">Division Not Found</h1>
        <Link
          to="/events"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-iete-600 text-white text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Events
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-white">
      <section className="relative bg-iete-950 text-white overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={division.heroImage}
            alt={division.name}
            className="w-full h-full object-cover opacity-25"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-iete-950 via-iete-950/90 to-iete-950/60" />
        </div>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <div className="text-xs font-mono-tech text-slate-300 mb-3 flex items-center gap-2">
            <Link to="/events" className="hover:text-white">Events</Link>
            <span>/</span>
            <span className="text-iete-300">{division.shortName}</span>
          </div>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight mb-4">
            {division.name}
          </h1>
          {String(division.tagline ?? '').trim() && (
            <p className="text-lg text-slate-200 max-w-2xl">{division.tagline}</p>
          )}
        </div>
      </section>

      <div className="bg-iete-50 border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center gap-2 overflow-x-auto">
          {eventDivisions.map((d) => (
            <Link
              key={d.slug}
              to={`/events/${d.slug}`}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors ${
                d.slug === division.slug
                  ? 'bg-iete-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-iete-950'
              }`}
            >
              {d.shortName}
            </Link>
          ))}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid lg:grid-cols-12 gap-12">
        {(() => {
          const divisionHighlights = (division.highlights || [])
            .map((h) => String(h ?? '').trim())
            .filter(Boolean);
          return (
            <>
              <div className={`${divisionHighlights.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-6`}>
                {String(division.description ?? '').trim() && (
                  <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="text-slate-600 leading-relaxed text-base mb-8">
                    {String(division.description)}
                  </ScrollRevealText>
                )}

                <div className="space-y-5">
                  {division.events.map((evt) => {
                    const txt = (v) => String(v ?? '').trim();
                    const dateLabel = txt(formatEventDate(evt));
                    const durationLabel = txt(formatEventDuration(evt));
                    const timeLabel = txt(formatEventTime(evt));
                    const deadlineLabel = txt(formatDeadline(evt));
                    const venueLabel = txt(evt.venue);
                    const capacityLabel = txt(evt.capacity);
                    const teamSizeLabel = txt(evt.teamSize);
                    const formatLabel = txt(evt.format);
                    const participationLabel =
                      [capacityLabel, teamSizeLabel].filter(Boolean).join(' · ') || formatLabel;
                    const eligibilityLabel = txt(evt.eligibility);
                    const speakerLabel = txt(evt.speaker);
                    const certificateLabel = txt(evt.certificate);
                    const prerequisitesLabel = txt(evt.prerequisites);
                    const thingsToBringLabel = txt(evt.thingsToBring);
                    const contactLabel = txt(evt.contactInfo);
                    const fullDesc = txt(evt.fullDescription);
                    const agendaItems = Array.isArray(evt.agenda)
                      ? evt.agenda.map(txt).filter(Boolean)
                      : [];
                    const evtStatus = getEventStatus(evt, now);
                    const evtSummary = txt(evt.summary);

                    const linkedFest = evt.festLinkedId ? festMap.get(evt.festLinkedId) : null;
                    const pricingSource = linkedFest || (hasStructuredPricing(evt) ? evt : null);
                    const memberPricing =
                      pricingSource && hasActiveMember && activePlanId
                        ? computeFestPlanPricing(pricingSource, activePlanId)
                        : null;
                    const planRates =
                      pricingSource && Number(pricingSource.standardFee) > 0
                        ? membershipPlans
                            .map((p) => {
                              const pp = computeFestPlanPricing(pricingSource, p.id);
                              if (!pp.hasDiscount) return null;
                              return `${p.year || p.badge || p.name}: ${pp.finalFee === 0 ? 'Free' : `₹${pp.finalFee}`}`;
                            })
                            .filter(Boolean)
                        : [];
                    const feeBadge = txt(
                      memberPricing
                        ? memberPricing.finalFee === 0
                          ? memberPricing.hasDiscount
                            ? 'Free for you'
                            : 'Free'
                          : memberPricing.hasDiscount
                          ? `Your fee: ₹${memberPricing.finalFee}`
                          : `₹${memberPricing.finalFee}`
                        : formatEventFeeBadge(evt) || (linkedFest ? formatEventFeeBadge(linkedFest) : '')
                    );
                    const feeIsFree = /^free\b/i.test(feeBadge);
                    const hasMore = hasExtraEventDetails(evt);
                    const isExpanded = Boolean(expandedIds[evt.id]);
                    const modeShort = txt(evt.mode).replace(/\s*\(.*\)\s*$/, '');
                    const hasPills = Boolean(evtStatus || modeShort || feeBadge);
                    const hasMetaGrid = Boolean(
                      dateLabel ||
                        durationLabel ||
                        timeLabel ||
                        venueLabel ||
                        participationLabel ||
                        eligibilityLabel ||
                        deadlineLabel ||
                        planRates.length > 0
                    );
                    const hasInfoGrid = Boolean(
                      speakerLabel || certificateLabel || prerequisitesLabel || thingsToBringLabel
                    );

                    return (
                      <article key={evt.id} id={`event-${evt.id}`} className={`ev-card${evt.id === eventParam ? ' is-picked' : ''}`}>
                        {/* Top status & badges row */}
                        {hasPills && (
                          <div className="ev-card-top">
                            <div className="ev-pills">
                              {evtStatus && (
                                <span
                                  className={`ev-pill ev-pill-${evtStatus.toLowerCase()}`}
                                >
                                  {evtStatus}
                                </span>
                              )}
                              {modeShort && <span className="ev-pill ev-pill-mode">{modeShort}</span>}
                              {feeBadge && (
                                <span className={`ev-pill ev-pill-fee${feeIsFree ? ' is-free' : ''}`}>
                                  {feeBadge}
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        <div>
                          <h2 className="ev-title">{evt.title}</h2>
                          {evtSummary && (
                            <p className="ev-summary" style={{ marginTop: '0.45rem' }}>{evtSummary}</p>
                          )}
                        </div>

                        <PhotoGalleryStrip images={evt.images || []} title={evt.title} />
                        <EventAlbums event={evt} />

                        {/* Clean Key Details Grid */}
                        {hasMetaGrid && (
                          <div className="ev-meta-grid">
                            {dateLabel && (
                              <div className="ev-meta-item">
                                <Calendar size={15} className="ev-meta-icon" />
                                <div>
                                  <div className="ev-meta-lbl">Date</div>
                                  <div className="ev-meta-val">{dateLabel}</div>
                                </div>
                              </div>
                            )}
                            {(durationLabel || timeLabel) && (
                              <div className="ev-meta-item">
                                <Clock size={15} className="ev-meta-icon" />
                                <div>
                                  <div className="ev-meta-lbl">
                                    {durationLabel && timeLabel ? 'Duration & Time' : durationLabel ? 'Duration' : 'Time'}
                                  </div>
                                  <div className="ev-meta-val">
                                    {[durationLabel, timeLabel].filter(Boolean).join(' · ')}
                                  </div>
                                </div>
                              </div>
                            )}
                            {venueLabel && (
                              <div className="ev-meta-item">
                                <MapPin size={15} className="ev-meta-icon" />
                                <div>
                                  <div className="ev-meta-lbl">Venue</div>
                                  <div className="ev-meta-val">{venueLabel}</div>
                                </div>
                              </div>
                            )}
                            {participationLabel && (
                              <div className="ev-meta-item">
                                <Users size={15} className="ev-meta-icon" />
                                <div>
                                  <div className="ev-meta-lbl">Participation</div>
                                  <div className="ev-meta-val">{participationLabel}</div>
                                </div>
                              </div>
                            )}
                            {eligibilityLabel && (
                              <div className="ev-meta-item">
                                <GraduationCap size={15} className="ev-meta-icon" />
                                <div>
                                  <div className="ev-meta-lbl">Who Can Attend</div>
                                  <div className="ev-meta-val">{eligibilityLabel}</div>
                                </div>
                              </div>
                            )}
                            {deadlineLabel && (
                              <div className="ev-meta-item">
                                <Ticket size={15} className="ev-meta-icon" />
                                <div>
                                  <div className="ev-meta-lbl">Register By</div>
                                  <div className="ev-meta-val">{deadlineLabel}</div>
                                </div>
                              </div>
                            )}
                            {planRates.length > 0 && (
                              <div className="ev-meta-item" style={{ gridColumn: '1 / -1' }}>
                                <Ticket size={15} className="ev-meta-icon" />
                                <div>
                                  <div className="ev-meta-lbl">Member Discounts</div>
                                  <div className="ev-meta-val">
                                    {planRates.join(' · ')} · Non-Member: ₹{pricingSource.standardFee}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Expandable Full Details */}
                        {hasMore && isExpanded && (
                          <div className="ev-details">
                            {fullDesc && <p className="ev-desc">{fullDesc}</p>}

                            {hasInfoGrid && (
                              <div className="ev-info-grid">
                                {speakerLabel && (
                                  <div className="ev-info-box">
                                    <div className="ev-info-lbl"><UserCheck size={12} /> Speaker / Host</div>
                                    <p className="ev-info-val">{speakerLabel}</p>
                                  </div>
                                )}
                                {certificateLabel && (
                                  <div className="ev-info-box">
                                    <div className="ev-info-lbl"><Award size={12} /> Certificates &amp; Perks</div>
                                    <p className="ev-info-val">{certificateLabel}</p>
                                  </div>
                                )}
                                {prerequisitesLabel && (
                                  <div className="ev-info-box">
                                    <div className="ev-info-lbl"><BookOpen size={12} /> Prerequisites</div>
                                    <p className="ev-info-val">{prerequisitesLabel}</p>
                                  </div>
                                )}
                                {thingsToBringLabel && (
                                  <div className="ev-info-box">
                                    <div className="ev-info-lbl"><Backpack size={12} /> Things to Bring</div>
                                    <p className="ev-info-val">{thingsToBringLabel}</p>
                                  </div>
                                )}
                              </div>
                            )}

                            {agendaItems.length > 0 && (
                              <div className="ev-info-box">
                                <div className="ev-info-lbl" style={{ marginBottom: '0.5rem' }}>
                                  <Clock size={12} /> Agenda / Topics Covered
                                </div>
                                <ul className="ev-agenda">
                                  {agendaItems.map((line, i) => (
                                    <li key={i}>
                                      <span className="ev-agenda-num">{i + 1}</span>
                                      <span>{line}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {contactLabel && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', color: '#475569' }}>
                                <Phone size={14} color="var(--color-iete-600)" />
                                <span><strong>Coordinator:</strong> {contactLabel}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Footer */}
                        <div className="ev-card-foot">
                          {hasMore ? (
                            <button
                              type="button"
                              onClick={() => toggleExpand(evt.id)}
                              className="ev-toggle-btn"
                              aria-expanded={isExpanded}
                            >
                              {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                              {isExpanded ? 'Hide Details' : 'View Full Details'}
                            </button>
                          ) : (
                            <span />
                          )}

                          {(() => {
                            const existingReg =
                              registeredByEventId.get(evt.id) ||
                              (evt.festLinkedId ? registeredByEventId.get(evt.festLinkedId) : null);
                            if (existingReg?.feedback && !existingReg.feedback.sent) {
                              return (
                                <Link to={feedbackAddress(existingReg.feedback.eventId)} className="ev-cta-btn">
                                  <Star size={14} /> Give feedback <ArrowRight size={14} />
                                </Link>
                              );
                            }
                            if (existingReg) {
                              return (
                                <button
                                  type="button"
                                  disabled={openingId === existingReg.id}
                                  onClick={() => openNextSteps(existingReg)}
                                  className="ev-cta-btn"
                                  style={{ backgroundColor: '#16a34a' }}
                                >
                                  <CheckCircle2 size={14} />
                                  {openingId === existingReg.id ? 'Opening...' : 'View Group & Info'}
                                  <ArrowRight size={14} />
                                </button>
                              );
                            }
                            if (evtStatus === 'Completed') return null;
                            if (evt.registrationOpen === false || linkedFest?.registrationOpen === false) {
                              return (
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
                              );
                            }
                            if (evt.festLinkedId) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleStartRegistration(evt)}
                                  className="ev-cta-btn"
                                >
                                  Register in Fest Portal <ArrowRight size={14} />
                                </button>
                              );
                            }
                            if ((evtStatus === 'Upcoming' || evtStatus === 'Ongoing') && !evt.sample) {
                              const evtPricing = getEventPricing(evt);
                              const btnFee =
                                evtPricing.finalFee > 0 ? ` · ₹${evtPricing.finalFee}` : '';
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleStartRegistration(evt)}
                                  className="ev-cta-btn"
                                >
                                  <Calendar size={14} /> Reserve Seat{btnFee}
                                </button>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>

              {divisionHighlights.length > 0 && (
                <aside className="lg:col-span-4">
                  <div className="rounded-2xl bg-iete-50 border border-slate-200 p-7 space-y-4">
                    <ScrollRevealText as="h3" variant="undissolve" tone="navy" className="font-display font-bold text-base text-iete-950">
                      Division Highlights
                    </ScrollRevealText>
                    <ul className="space-y-3">
                      {divisionHighlights.map((h) => (
                        <li key={h} className="flex items-start gap-2.5 text-sm text-slate-600">
                          <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </aside>
              )}
            </>
          );
        })()}
      </div>

      {/* Event Registration & Checkout Modal */}
      {rsvpEvent && (() => {
        const modalPricing = getEventPricing(rsvpEvent);
        const payable = modalPricing.finalFee;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !rsvpBusy && setRsvpEvent(null)}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 sm:p-7 space-y-4 modal-pop"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg">Event Registration</h3>
                <button type="button" onClick={() => !rsvpBusy && setRsvpEvent(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-iete-600 font-semibold">{rsvpEvent.title}</p>

              {hasActiveMember && modalPricing.standardFee > 0 ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-emerald-800">
                      {modalPricing.hasDiscount
                        ? `Member discount applied (${modalPricing.label})`
                        : 'Active member detected'}
                    </div>
                    <div className="text-emerald-700 mt-0.5">{activePlanName}</div>
                  </div>
                  <span className="text-sm font-extrabold text-emerald-900 shrink-0">
                    {payable === 0 ? 'Free' : `₹${payable}`}
                  </span>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-iete-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-iete-950">Registration Fee</span>
                  <span className="text-sm font-extrabold text-iete-950">
                    {payable === 0 ? 'Free' : `₹${payable}`}
                  </span>
                </div>
              )}

              <form onSubmit={handleReserve} className="space-y-3">
                {rsvpError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {rsvpError}
                  </div>
                )}
                <input
                  type="text"
                  required
                  placeholder="Full Name *"
                  value={rsvpForm.name}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Roll Number *"
                  value={rsvpForm.rollNo}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, rollNo: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="email"
                  required
                  placeholder="Email Address *"
                  value={rsvpForm.email}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="tel"
                  required
                  placeholder="Mobile Number *"
                  value={rsvpForm.phone}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, phone: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="College Name *"
                  value={rsvpForm.college}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, college: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={rsvpBusy}
                  className="w-full py-3 rounded-lg bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {rsvpBusy ? (
                    'Processing...'
                  ) : payable > 0 ? (
                    <>
                      <CreditCard className="w-4 h-4" /> Pay ₹{payable} &amp; Register
                    </>
                  ) : (
                    <>
                      <Ticket className="w-4 h-4" /> Complete Registration (Free)
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
