import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Clock, MapPin } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { formatEventDate, formatEventDuration, formatEventFeeBadge } from '../utils/eventDetails';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';

export default function EventsPage() {
  const { siteData } = useSiteData();
  const { eventDivisions } = siteData;
  const [statusFilter, setStatusFilter] = useState('All');

  const allEvents = eventDivisions
    .flatMap((d) =>
      d.events.map((e) => ({
        ...e,
        divisionName: d.shortName,
        divisionSlug: d.slug,
      }))
    )
    .filter((e) => statusFilter === 'All' || e.status === statusFilter);

  return (
    <div className="bg-white">
      <section className="bg-iete-950 text-white py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-mono-tech uppercase tracking-[0.2em] text-iete-300 font-semibold mb-3">
            Events &amp; Divisions
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight mb-4">
            Hackathons, Workshops &amp; Conferences
          </h1>
          <p className="text-slate-300 max-w-2xl text-base sm:text-lg leading-relaxed">
            Browse our four technical event divisions or jump straight into upcoming campus sessions.
          </p>
        </div>
      </section>

      {/* 4 Clean Division Cards */}
      <section className="py-20 bg-iete-50 border-b border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {eventDivisions.map((div) => (
              <Link
                key={div.slug}
                to={`/events/${div.slug}`}
                className="group bg-white rounded-xl border border-slate-200/80 overflow-hidden hover:shadow-lg transition-all flex flex-col"
              >
                <ScrollRevealImage className="h-40 bg-iete-950 overflow-hidden">
                  <img
                    src={div.heroImage}
                    alt={div.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </ScrollRevealImage>
                <div className="p-6 flex-1 flex flex-col">
                  <h2 className="font-display font-bold text-lg text-iete-950 group-hover:text-iete-600 mb-2">
                    {div.shortName}
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed flex-1 mb-4">
                    {div.tagline}
                  </p>
                  <span className="text-xs font-semibold text-iete-600 group-hover:text-iete-600">
                    Open Division →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Clean Editorial Event List */}
      <section className="py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-10">
            <ScrollRevealText as="h2" variant="undissolve" tone="navy" className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950">
              Event Calendar
            </ScrollRevealText>
            <div className="inline-flex bg-iete-50 p-1 rounded-lg border border-slate-200">
              {['All', 'Upcoming', 'Completed'].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setStatusFilter(tab)}
                  className={`px-4 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-iete-950 text-white'
                      : 'text-slate-600 hover:text-iete-950'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {allEvents.map((evt) => {
              const dateLabel = String(formatEventDate(evt) || evt.date || '').trim();
              const durationLabel = String(formatEventDuration(evt) || '').trim();
              const venueLabel = String(evt.venue ?? '').trim();
              const feeBadge = String(formatEventFeeBadge(evt) || '').trim();
              const divName = String(evt.divisionName ?? '').trim();
              const evtStatus = String(evt.status ?? '').trim();
              const hasMeta = Boolean(dateLabel || durationLabel || venueLabel || feeBadge);
              return (
                <div
                  key={evt.id}
                  className="py-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 max-w-2xl">
                    {(divName || evtStatus) && (
                      <div className="flex items-center gap-3 text-xs font-mono-tech">
                        {divName && (
                          <Link
                            to={`/events/${evt.divisionSlug}`}
                            className="text-iete-600 font-semibold hover:underline"
                          >
                            {divName}
                          </Link>
                        )}
                        {divName && evtStatus && <span className="text-slate-300">·</span>}
                        {evtStatus && (
                          <span
                            className={
                              evtStatus === 'Upcoming' ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                            }
                          >
                            {evtStatus}
                          </span>
                        )}
                      </div>
                    )}
                    <h3 className="font-display font-bold text-lg text-iete-950">{evt.title}</h3>
                    {hasMeta && (
                      <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                        {dateLabel && (
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-iete-600" /> {dateLabel}
                          </span>
                        )}
                        {durationLabel && (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-iete-600" /> {durationLabel}
                          </span>
                        )}
                        {venueLabel && (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-iete-600" /> {venueLabel}
                          </span>
                        )}
                        {feeBadge && (
                          <span className="font-semibold text-emerald-700">{feeBadge}</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    {evt.festLinkedId ? (
                      <Link
                        to={`/fest-registrations?event=${evt.festLinkedId}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-iete-600 text-white text-xs font-semibold"
                      >
                        Register <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    ) : (
                      <Link
                        to={`/events/${evt.divisionSlug}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-iete-600 hover:underline"
                      >
                        Details <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
