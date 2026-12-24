import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  Ticket,
  Calendar,
  MapPin,
  Users,
  Trophy,
  CheckCircle2,
  Plus,
  Trash2,
  Download,
  CreditCard,
  ArrowRight,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile, notifyStudentAuthChange } from '../utils/useStudentProfile';
import { api } from '../utils/api';
import { startCheckout } from '../utils/razorpay';
import { computeFestPlanPricing } from '../utils/pricing';
import { saveNextSteps } from '../utils/nextStepsStorage';
import {
  getDhyuthiFestEvents,
  normalizeFormConfig,
  validateAndCleanCustomAnswers,
} from '../utils/dhyuthi';
import PhotoGalleryStrip from '../components/PhotoGalleryStrip';
import ScrollRevealText from '../components/ScrollRevealText';

export default function FestRegistrationsPage({ onOpenSimulator }) {
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const { membershipPlans = [] } = siteData;
  const festEvents = getDhyuthiFestEvents(siteData);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialSlug = searchParams.get('event');
  const [selectedEventId, setSelectedEventId] = useState(
    () => (festEvents.find((f) => f.id === initialSlug) || festEvents[0])?.id || ''
  );
  useEffect(() => {
    if (initialSlug && festEvents.some((f) => f.id === initialSlug)) {
      setSelectedEventId(initialSlug);
    }
  }, [initialSlug, festEvents.length]);
  const selectedEvent = festEvents.find((f) => f.id === selectedEventId) || festEvents[0];

  const [teamName, setTeamName] = useState('');
  const [college, setCollege] = useState('CBIT, Hyderabad');
  const [selectedTrack, setSelectedTrack] = useState(selectedEvent?.tracks?.[0] || '');
  const [leader, setLeader] = useState({ name: '', rollNo: '', email: '', phone: '' });
  const [members, setMembers] = useState(['']);
  const [customAnswers, setCustomAnswers] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [openingNext, setOpeningNext] = useState(false);

  const existingFestReg =
    student?.authed && selectedEvent && Array.isArray(student.festRegistrations)
      ? student.festRegistrations.find((r) => r?.eventId === selectedEvent.id) || null
      : null;

  const openExistingNextSteps = async () => {
    if (!existingFestReg) return;
    setOpeningNext(true);
    try {
      const res = await api(
        `/api/member?action=next-steps&kind=fest&id=${encodeURIComponent(existingFestReg.id)}`
      );
      if (res?.nextSteps) {
        saveNextSteps(res.nextSteps);
        navigate('/next-steps', { state: { nextSteps: res.nextSteps } });
        return;
      }
    } catch {
      // Fallback to Student Portal
    } finally {
      setOpeningNext(false);
    }
    navigate('/login');
  };

  const [tickets, setTickets] = useState(() => {
    try {
      const saved = localStorage.getItem('cbit_iete_fest_tickets');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    setSelectedTrack(selectedEvent?.tracks?.[0] || '');
    setCustomAnswers({});
    setError('');
  }, [selectedEvent?.id]);

  useEffect(() => {
    localStorage.setItem('cbit_iete_fest_tickets', JSON.stringify(tickets));
  }, [tickets]);

  // Auto-fill leader & member details from saved Student Portal profile
  useEffect(() => {
    if (!student?.authed) return;
    const p = student.profile || {};
    const acct = student.studentAccount || {};
    const roll = acct.rollNo || p.rollNo || '';
    const email = acct.email || p.email || '';
    setLeader((prev) => ({
      name: prev.name || p.name || '',
      rollNo: prev.rollNo || roll,
      email: prev.email || email,
      phone: prev.phone || p.phone || '',
    }));
    if (p.college) {
      setCollege((prev) => (prev === 'CBIT, Hyderabad' || !prev ? p.college : prev));
    }
  }, [student]);

  if (!selectedEvent) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center">
        <h1 className="font-display font-bold text-2xl mb-2">No Fest Events Configured</h1>
        <p className="text-sm text-slate-600">
          Add a fest event from the Admin Panel to open registrations.
        </p>
      </div>
    );
  }

  const hasActiveMember = Boolean(student?.authed && student?.hasActiveMembership && student?.activeMembership);
  const activePlanId = hasActiveMember ? String(student.activeMembership.planId || '') : '';
  const activePlanName = hasActiveMember ? String(student.activeMembership.planName || 'IETE-ISF Membership') : '';
  const pricing = computeFestPlanPricing(selectedEvent, hasActiveMember ? activePlanId : '');
  const payableAmount = pricing.finalFee;
  const planFeeSummary = membershipPlans
    .map((p) => {
      const pp = computeFestPlanPricing(selectedEvent, p.id);
      if (!pp.hasDiscount) return null;
      return `${p.year || p.name}: ${pp.finalFee === 0 ? 'Free' : `₹${pp.finalFee}`}`;
    })
    .filter(Boolean);
  const feeSummaryText =
    planFeeSummary.length > 0
      ? `${planFeeSummary.join(' · ')} · Non-Member: ₹${selectedEvent.standardFee}`
      : `Member: ${Number(selectedEvent.isfFee) > 0 ? `₹${selectedEvent.isfFee}` : 'Free'} · Standard: ₹${selectedEvent.standardFee}`;

  const addMember = () => {
    if (members.length + 1 < selectedEvent.maxTeam) {
      setMembers([...members, '']);
    }
  };

  const removeMember = (idx) => {
    setMembers(members.filter((_, i) => i !== idx));
  };

  const fc = normalizeFormConfig(selectedEvent);
  const customFields = Array.isArray(selectedEvent.customFields) ? selectedEvent.customFields : [];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!leader.name.trim() || !leader.rollNo.trim() || !leader.email.trim() || !leader.phone.trim()) {
      setError('Please complete all required team leader fields.');
      return;
    }
    if (fc.showTeamName && fc.requireTeamName && !teamName.trim()) {
      setError('Please enter your team name.');
      return;
    }
    if (fc.showCollege && fc.requireCollege && !college.trim()) {
      setError('Please enter your college name.');
      return;
    }
    if (fc.showTrack && selectedEvent.tracks.length > 0 && fc.requireTrack && !selectedTrack) {
      setError('Please choose a track.');
      return;
    }
    const { error: customErr } = validateAndCleanCustomAnswers(selectedEvent, customAnswers);
    if (customErr) {
      setError(customErr);
      return;
    }

    setBusy(true);
    try {
      const record = await startCheckout(
        {
          kind: 'fest',
          eventId: selectedEvent.id,
          teamName: fc.showTeamName ? teamName : '',
          college: fc.showCollege ? college : '',
          track: fc.showTrack && selectedEvent.tracks.length > 0 ? selectedTrack : '',
          leader,
          teammates: fc.showTeammates ? members.filter((m) => m.trim()) : [],
          customAnswers,
        },
        { onOpenSimulator }
      );
      setTickets([
        {
          ticketCode: record.id,
          eventId: record.eventId,
          eventName: record.eventName,
          date: record.eventDate,
          venue: record.venue,
          teamName: record.teamName,
          leader: record.leader,
          track: record.track,
          amountPaid: record.amount,
          paymentId: record.paymentId,
          test: record.paymentMode === 'simulator',
          registeredAt: new Date(record.createdAt).toLocaleString('en-IN'),
        },
        ...tickets,
      ]);
      setTeamName('');
      setMembers(['']);
      setCustomAnswers({});
      const nextSteps = record.nextSteps || {
        kind: 'fest',
        referenceId: record.id,
        paymentId: record.paymentId,
        amount: record.amount,
        isTest: record.paymentMode === 'simulator',
        studentName: record.leader?.name || '',
        rollNo: record.leader?.rollNo || '',
        badge: 'DHYUTHI Registration Confirmed',
        title: `You're registered for ${record.eventName || selectedEvent.name}!`,
        subtitle: [record.eventDate, record.venue].filter(Boolean).join(' · '),
        slot: '',
        instructions: '',
        whatsappGroups: [],
        backTo: '/fest-registrations',
        backLabel: 'Back to Fest Registrations',
      };
      saveNextSteps(nextSteps);
      notifyStudentAuthChange();
      navigate('/next-steps', { state: { nextSteps } });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    if (tickets.length === 0) return;
    const headers = ['TicketCode', 'Event', 'Team', 'Leader', 'RollNo', 'Email', 'Track', 'Fee'];
    const rows = tickets.map((t) => [
      t.ticketCode,
      `"${t.eventName}"`,
      `"${t.teamName}"`,
      `"${t.leader.name}"`,
      t.leader.rollNo,
      t.leader.email,
      `"${t.track}"`,
      t.amountPaid,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cbit-iete-fest-registrations.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-iete-50 min-h-screen">
      <section className="bg-iete-950 text-white py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-3">
            DHYUTHI · Direct Fest Registrations
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight mb-4">
            DHYUTHI Fest Registrations
          </h1>
          <p className="text-slate-300 max-w-2xl text-base sm:text-lg leading-relaxed">
            Pick any DHYUTHI event below to read its details and register your team directly.
          </p>
          <div className="mt-5">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-iete-300 transition-colors"
            >
              Already registered? Sign in for your slot, WhatsApp group &amp; entry QR <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Clean Horizontal Event Tabs */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap gap-2">
          {festEvents.map((evt) => (
            <button
              key={evt.id}
              type="button"
              onClick={() => setSelectedEventId(evt.id)}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                evt.id === selectedEvent.id
                  ? 'bg-iete-600 text-white'
                  : 'bg-iete-50 text-slate-600 hover:text-iete-950'
              }`}
            >
              {evt.name.split('—')[0].trim()}
              {evt.registrationOpen === false ? ' (Closed)' : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Main Two-Column Airy Layout */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid lg:grid-cols-12 gap-10 items-start">
        {/* Left: Clean Event Details */}
        {(() => {
          const festNameLabel = String(selectedEvent.festName ?? '').trim();
          const prizePoolLabel = String(selectedEvent.prizePool ?? '').trim();
          const dateTimeLabel = [selectedEvent.date, selectedEvent.time]
            .map((v) => String(v ?? '').trim())
            .filter(Boolean)
            .join(' · ');
          const venueLabel = String(selectedEvent.venue ?? '').trim();
          const teamSizeLabel = String(selectedEvent.teamSize ?? '').trim();
          const rulesList = (selectedEvent.rules || [])
            .map((r) => String(r ?? '').trim())
            .filter(Boolean);
          return (
            <div className="lg:col-span-6 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-8 space-y-6">
                {(festNameLabel || prizePoolLabel) && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {festNameLabel ? (
                      <span className="text-xs font-mono-tech text-iete-600 font-semibold">
                        {festNameLabel}
                      </span>
                    ) : (
                      <span />
                    )}
                    {prizePoolLabel && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-iete-700">
                        <Trophy className="w-4 h-4" /> {prizePoolLabel}
                      </span>
                    )}
                  </div>
                )}

                <ScrollRevealText as="h2" variant="undissolve" tone="navy" className="font-display font-extrabold text-2xl text-iete-950">
                  {String(selectedEvent.name)}
                </ScrollRevealText>

                {String(selectedEvent.description ?? '').trim() && (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {selectedEvent.description}
                  </p>
                )}

                <PhotoGalleryStrip
                  images={selectedEvent.images || []}
                  title={selectedEvent.name}
                />

                <div className="grid sm:grid-cols-2 gap-4 text-xs text-slate-600 py-4 border-y border-slate-100">
                  {dateTimeLabel && (
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-iete-600" />
                      <span>{dateTimeLabel}</span>
                    </div>
                  )}
                  {venueLabel && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-iete-600" />
                      <span>{venueLabel}</span>
                    </div>
                  )}
                  {teamSizeLabel && (
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-slate-500" />
                      <span>Team: {teamSizeLabel}</span>
                    </div>
                  )}
                  {feeSummaryText && (
                    <div className="flex items-center gap-2 font-semibold text-emerald-700">
                      <Ticket className="w-4 h-4 shrink-0" />
                      <span>{feeSummaryText}</span>
                    </div>
                  )}
                </div>

                {rulesList.length > 0 && (
                  <div>
                    <ScrollRevealText as="h3" variant="unblur-fade" tone="slate" className="text-xs font-mono-tech uppercase tracking-wider text-slate-500 font-bold mb-3">
                      Rules & Guidelines
                    </ScrollRevealText>
                    <ul className="space-y-2.5">
                      {rulesList.map((r) => (
                        <li key={r} className="flex items-start gap-2.5 text-sm text-slate-600">
                          <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

          {tickets.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-iete-950">
                  Your Fest Passes ({tickets.length})
                </h3>
                <div className="flex items-center gap-3">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-iete-600 hover:underline"
                  >
                    Open QR &amp; Slot Portal <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    onClick={exportCsv}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-iete-600 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                </div>
              </div>
              <div className="space-y-3">
                {tickets.map((t) => (
                  <div
                    key={t.ticketCode}
                    className="rounded-xl bg-iete-950 text-white p-4 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-mono-tech text-emerald-400 font-bold">{t.ticketCode}</div>
                      <div className="font-semibold text-sm mt-0.5">{t.eventName}</div>
                      <div className="text-slate-400">
                        {[t.teamName, t.track].map((v) => String(v ?? '').trim()).filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {String(t.date ?? '').trim() && (
                      <div className="font-mono-tech text-slate-300">{t.date}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
            </div>
          );
        })()}

        {/* Right: Clean Spacious Form */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-8 space-y-6">
          <div>
            <ScrollRevealText as="h2" variant="undissolve" tone="navy" className="font-display font-bold text-xl text-iete-950">
              Team Registration
            </ScrollRevealText>
            <p className="text-xs text-slate-500 mt-1">{selectedEvent.name}</p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {existingFestReg ? (
            <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h3 className="font-display font-bold text-lg text-emerald-950">
                You&apos;re already registered!
              </h3>
              <p className="text-xs text-emerald-800 leading-relaxed">
                Pass ID: <strong>{existingFestReg.id}</strong>. Open your registration page to join the
                WhatsApp group(s) and check important instructions.
              </p>
              <button
                type="button"
                disabled={openingNext}
                onClick={openExistingNextSteps}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {openingNext ? 'Opening...' : 'View Group Links & Info'} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : selectedEvent.registrationOpen === false ? (
            <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-center space-y-2">
              <h3 className="font-display font-bold text-lg text-red-900">
                Registrations Closed
              </h3>
              <p className="text-xs text-red-700 leading-relaxed">
                Applications for <strong>{selectedEvent.name}</strong> are currently stopped.
                Please check back later or contact the CBIT IETE desk.
              </p>
            </div>
          ) : student.loading ? (
            <div className="p-6 rounded-xl bg-iete-50 border border-slate-200 text-center text-xs text-slate-600">
              Checking your sign-in status...
            </div>
          ) : !student.authed ? (
            <div className="p-6 rounded-xl bg-iete-50 border border-slate-200 text-center space-y-4">
              <h3 className="font-display font-bold text-lg text-iete-950">
                Sign in to Register
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Please sign in with your student account first to fill out the registration form,
                apply any IETE member discount automatically, and receive your entry QR pass.
              </p>
              <Link
                to={`/login?next=${encodeURIComponent(`/fest-registrations?event=${selectedEvent.id}`)}`}
                className="w-full py-3 rounded-xl bg-iete-600 hover:bg-iete-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
              >
                Sign in to Continue <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {hasActiveMember ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="w-4 h-4" />
                    {pricing.hasDiscount ? `Member discount applied (${pricing.label})` : 'Active member detected'}
                  </span>
                  <span className="text-sm font-extrabold text-emerald-900">
                    {payableAmount === 0 ? 'Free' : `₹${payableAmount}`}
                  </span>
                </div>
                <p className="text-xs text-emerald-700">
                  {activePlanName}
                  {pricing.hasDiscount ? ` · Standard fee ₹${pricing.standardFee}, saved ₹${pricing.discountAmount}` : ''}
                </p>
              </div>
            ) : student?.authed && student?.membershipState === 'pending_hq' ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3">
                <div className="text-xs text-amber-900">
                  Membership pending approval — standard fee applies.
                </div>
                <span className="text-sm font-extrabold text-amber-950 shrink-0">
                  ₹{selectedEvent.standardFee}
                </span>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-iete-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-iete-950">
                    Registration Fee: ₹{selectedEvent.standardFee}
                  </div>
                  {!student?.authed ? (
                    <Link
                      to={`/login?next=${encodeURIComponent(`/fest-registrations?event=${selectedEvent.id}`)}`}
                      className="text-xs font-semibold text-iete-600 hover:underline"
                    >
                      IETE member? Sign in for your discount →
                    </Link>
                  ) : student?.isCbitStudent ? (
                    <Link to="/membership" className="text-xs font-semibold text-iete-600 hover:underline">
                      Take membership for member discounts →
                    </Link>
                  ) : null}
                </div>
                <span className="text-sm font-extrabold text-iete-950">
                  ₹{selectedEvent.standardFee}
                </span>
              </div>
            )}

            {(fc.showTeamName || fc.showCollege) && (
              <div className={`grid ${fc.showTeamName && fc.showCollege ? 'sm:grid-cols-2' : ''} gap-4`}>
                {fc.showTeamName && (
                  <input
                    type="text"
                    required={fc.requireTeamName}
                    placeholder={fc.requireTeamName ? 'Team Name *' : 'Team Name (Optional)'}
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                  />
                )}
                {fc.showCollege && (
                  <input
                    type="text"
                    required={fc.requireCollege}
                    placeholder={fc.requireCollege ? 'College Name *' : 'College Name (Optional)'}
                    value={college}
                    onChange={(e) => setCollege(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                  />
                )}
              </div>
            )}

            {fc.showTrack && selectedEvent.tracks.length > 0 && (
              <select
                required={fc.requireTrack}
                value={selectedTrack}
                onChange={(e) => setSelectedTrack(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {selectedEvent.tracks.map((tr) => (
                  <option key={tr} value={tr}>
                    Track: {tr}
                  </option>
                ))}
              </select>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <input
                type="text"
                required
                placeholder="Team Leader Name *"
                value={leader.name}
                onChange={(e) => setLeader({ ...leader, name: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Roll Number *"
                value={leader.rollNo}
                onChange={(e) => setLeader({ ...leader, rollNo: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="email"
                required
                placeholder="Email Address *"
                value={leader.email}
                onChange={(e) => setLeader({ ...leader, email: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="tel"
                required
                placeholder="Mobile Number *"
                value={leader.phone}
                onChange={(e) => setLeader({ ...leader, phone: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            {customFields.length > 0 && (
              <div className="space-y-3.5 pt-2 border-t border-slate-100">
                {customFields.map((field) => {
                  const val = customAnswers[field.id] ?? '';
                  const setVal = (next) =>
                    setCustomAnswers((prev) => ({ ...prev, [field.id]: next }));
                  if (field.type === 'checkbox') {
                    return (
                      <label
                        key={field.id}
                        className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          required={field.required}
                          checked={Boolean(val)}
                          onChange={(e) => setVal(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          {field.label}
                          {field.required ? ' *' : ''}
                        </span>
                      </label>
                    );
                  }
                  return (
                    <div key={field.id}>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {field.label}
                        {field.required ? ' *' : ''}
                      </label>
                      {field.type === 'textarea' ? (
                        <textarea
                          rows={3}
                          required={field.required}
                          placeholder={field.placeholder || ''}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                        />
                      ) : field.type === 'select' ? (
                        <select
                          required={field.required}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="">Select {field.label}...</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={field.type}
                          required={field.required}
                          placeholder={field.placeholder || ''}
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {fc.showTeammates && selectedEvent.maxTeam > 1 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    Teammates (Max {selectedEvent.maxTeam - 1})
                  </span>
                  {members.length + 1 < selectedEvent.maxTeam && (
                    <button
                      type="button"
                      onClick={addMember}
                      className="inline-flex items-center gap-1 text-iete-600 font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Teammate
                    </button>
                  )}
                </div>
                {members.map((m, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      placeholder={`Teammate ${idx + 2} Name & Roll No.`}
                      value={m}
                      onChange={(e) => {
                        const copy = [...members];
                        copy[idx] = e.target.value;
                        setMembers(copy);
                      }}
                      className="flex-1 px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    {members.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMember(idx)}
                        className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3.5 rounded-xl bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy ? (
                'Registering...'
              ) : payableAmount === 0 ? (
                <>
                  <Ticket className="w-4 h-4" /> Generate Fest Pass (Free)
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4" /> Pay ₹{payableAmount} &amp; Register
                </>
              )}
            </button>
          </form>
          )}
        </div>
      </div>
    </div>
  );
}
