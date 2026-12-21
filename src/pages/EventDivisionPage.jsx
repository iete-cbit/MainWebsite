import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Calendar, MapPin, CheckCircle2, ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { useStudentProfile } from '../utils/useStudentProfile';
import { api } from '../utils/api';
import PhotoGalleryStrip from '../components/PhotoGalleryStrip';

export default function EventDivisionPage() {
  const { divisionSlug } = useParams();
  const { siteData } = useSiteData();
  const student = useStudentProfile();
  const { eventDivisions } = siteData;
  const division = eventDivisions.find((d) => d.slug === divisionSlug);

  const [rsvpEvent, setRsvpEvent] = useState(null);
  const [rsvpDone, setRsvpDone] = useState(false);
  const [rsvpForm, setRsvpForm] = useState({ name: '', rollNo: '', email: '' });

  useEffect(() => {
    if (!student?.authed) return;
    const p = student.profile || {};
    const acct = student.studentAccount || {};
    setRsvpForm((prev) => ({
      name: prev.name || p.name || '',
      rollNo: prev.rollNo || acct.rollNo || p.rollNo || '',
      email: prev.email || acct.email || p.email || '',
    }));
  }, [student]);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [rsvpError, setRsvpError] = useState('');

  const handleReserve = async (e) => {
    e.preventDefault();
    setRsvpBusy(true);
    setRsvpError('');
    try {
      const target = [rsvpEvent.title, rsvpEvent.date].filter(Boolean).join(' · ');
      await api('/api/submit', { method: 'POST', body: { type: 'seat', target, ...rsvpForm } });
      setRsvpDone(true);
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
          <p className="text-lg text-slate-200 max-w-2xl">{division.tagline}</p>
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
        <div className="lg:col-span-8 space-y-6">
          <p className="text-slate-600 leading-relaxed text-base mb-8">{division.description}</p>

          <div className="space-y-5">
            {division.events.map((evt) => (
              <article
                key={evt.id}
                className="rounded-xl border border-slate-200 p-7 bg-white space-y-4"
              >
                <div className="flex items-center justify-between text-xs font-mono-tech">
                  <span
                    className={
                      evt.status === 'Upcoming' ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                    }
                  >
                    {evt.status}
                  </span>
                  <span className="text-slate-400">{evt.date}</span>
                </div>

                <h2 className="font-display font-bold text-xl text-iete-950">{evt.title}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{evt.summary}</p>
                <PhotoGalleryStrip images={evt.images || []} title={evt.title} />

                <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-iete-600" /> {evt.venue} · {evt.format}
                  </span>

                  {evt.festLinkedId ? (
                    <Link
                      to={`/fest-registrations?event=${evt.festLinkedId}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-iete-600 text-white font-semibold"
                    >
                      Register in Fest Portal <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : evt.status === 'Upcoming' ? (
                    <button
                      onClick={() => {
                        setRsvpEvent(evt);
                        setRsvpDone(false);
                        setRsvpError('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-iete-600 text-white font-semibold cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" /> Reserve Seat
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </div>

        <aside className="lg:col-span-4">
          <div className="rounded-2xl bg-iete-50 border border-slate-200 p-7 space-y-4">
            <h3 className="font-display font-bold text-base text-iete-950">Division Highlights</h3>
            <ul className="space-y-3">
              {division.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2.5 text-sm text-slate-600">
                  <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* RSVP Modal */}
      {rsvpEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRsvpEvent(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 sm:p-7 space-y-4 modal-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Reserve Seat</h3>
              <button onClick={() => setRsvpEvent(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-iete-600 font-semibold">{rsvpEvent.title}</p>

            {rsvpDone ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900">
                Seat request sent for <strong>{rsvpForm.name}</strong> ({rsvpForm.rollNo}). The IETE team will
                contact you at {rsvpForm.email}.
              </div>
            ) : (
              <form onSubmit={handleReserve} className="space-y-3">
                {rsvpError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{rsvpError}</div>
                )}
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={rsvpForm.name}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="CBIT Roll Number"
                  value={rsvpForm.rollNo}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, rollNo: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="email"
                  required
                  placeholder="Email ID"
                  value={rsvpForm.email}
                  onChange={(e) => setRsvpForm({ ...rsvpForm, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={rsvpBusy}
                  className="w-full py-2.5 rounded-lg bg-iete-600 disabled:opacity-70 text-white font-semibold text-sm cursor-pointer"
                >
                  {rsvpBusy ? 'Sending...' : 'Reserve Seat'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
