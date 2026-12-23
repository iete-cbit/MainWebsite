import React, { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useSiteData } from '../context/SiteDataContext';
import { useAllEvents, useNow } from '../utils/useEvents';
import { removeSamples } from '../utils/sampleEvents';
import EventCalendar from '../components/EventCalendar';
import EventDialog from '../components/EventDialog';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';

export default function EventsPage() {
  const { siteData } = useSiteData();
  const { eventDivisions } = siteData;
  const events = useAllEvents();
  const now = useNow();
  const [selected, setSelected] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { hash } = useLocation();

  const rawDivision = searchParams.get('division') || 'all';
  const validDivision =
    rawDivision === 'all' || eventDivisions.some((d) => d.slug === rawDivision)
      ? rawDivision
      : 'all';

  const handleDivisionChange = (slug) => {
    const next = new URLSearchParams(searchParams);
    if (!slug || slug === 'all') next.delete('division');
    else next.set('division', slug);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (hash !== '#calendar' && rawDivision === 'all') return;
    const el = document.getElementById('calendar');
    if (!el) return;
    const t = setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => clearTimeout(t);
  }, [hash, rawDivision]);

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

      {/* Month calendar */}
      <section id="calendar" className="cal-section">
        <div className="cal-wrap">
          <div className="cal-intro">
            <ScrollRevealText as="h2" variant="undissolve" tone="navy" className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950">
              Event Calendar
            </ScrollRevealText>
            <p>Select an event to see its time, venue and how to join.</p>
          </div>

          <EventCalendar
            events={events}
            now={now}
            onSelect={setSelected}
            divisions={eventDivisions}
            initialDivision={validDivision}
            onDivisionChange={handleDivisionChange}
          />

          {events.some((e) => e.sample) && (
            <p className="cal-sample-note">
              Sample events are showing. They are saved only in this browser and never appear on the live website.
              <button type="button" onClick={removeSamples}>Remove them</button>
            </p>
          )}
        </div>
      </section>

      {selected && <EventDialog event={selected} now={now} onClose={() => setSelected(null)} />}
    </div>
  );
}
