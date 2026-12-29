import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useSiteData } from '../context/SiteDataContext';
import { divisionsNow } from './events';
import { getSamples, subscribeSamples } from './sampleEvents';

/** The current time, refreshed so an event's status changes while the page is open. */
export function useNow(everyMs = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/**
 * Event divisions with their events, each with the fee and registration of the fest event it is linked
 * to, plus this browser's sample events during development.
 */
export function useEventDivisions() {
  const { siteData } = useSiteData();
  const { eventDivisions, dhyuthiEvents } = siteData;
  const divisions = useMemo(() => divisionsNow({ eventDivisions, dhyuthiEvents }), [eventDivisions, dhyuthiEvents]);
  const samples = useSyncExternalStore(subscribeSamples, getSamples).events;
  return useMemo(
    () =>
      samples.length === 0
        ? divisions
        : divisions.map((d) => ({
            ...d,
            events: [...d.events, ...samples.filter((e) => e.divisionSlug === d.slug)],
          })),
    [divisions, samples]
  );
}

/** Every event in one list, each knowing its division. */
export function useAllEvents() {
  const divisions = useEventDivisions();
  return useMemo(
    () =>
      divisions.flatMap((d) =>
        d.events.map((e) => ({ ...e, divisionSlug: d.slug, divisionName: d.shortName || d.name }))
      ),
    [divisions]
  );
}
