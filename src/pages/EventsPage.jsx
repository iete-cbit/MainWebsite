import React, { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useSiteData, useText } from '../context/SiteDataContext';
import { useAllEvents, useNow } from '../utils/useEvents';
import { removeSamples } from '../utils/sampleEvents';
import EventCalendar from '../components/EventCalendar';
import EventDialog from '../components/EventDialog';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';
import PageHero from '../components/PageHero';
import PageSections from '../components/blocks/PageSections';

export default function EventsPage() {
  const { siteData } = useSiteData();
  const t = useText();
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
    const timer = setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => clearTimeout(timer);
  }, [hash, rawDivision]);

  const parts = {
    top: <PageHero eyebrow={t('events.top.eyebrow')} title={t('events.top.title')} text={t('events.top.text')} />,
    divisions: (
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
                    {t('events.divisions.cardLink')}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    ),
    calendar: (
      <section id="calendar" className="cal-section">
        <div className="cal-wrap">
          <div className="cal-intro">
            <ScrollRevealText as="h2" variant="undissolve" tone="navy" className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950">
              {t('events.calendar.title')}
            </ScrollRevealText>
            {t('events.calendar.text') && <p>{t('events.calendar.text')}</p>}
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
    ),
  };

  return (
    <div className="bg-white">
      <PageSections page="events" parts={parts} />
      {selected && <EventDialog event={selected} now={now} onClose={() => setSelected(null)} />}
    </div>
  );
}
