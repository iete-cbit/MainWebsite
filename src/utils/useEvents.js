import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useSiteData } from '../context/SiteDataContext';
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

/** Event divisions with their events, plus this browser's sample events during development. */
export function useEventDivisions() {
  const { eventDivisions } = useSiteData().siteData;
  const samples = useSyncExternalStore(subscribeSamples, getSamples).events;
  return useMemo(
    () =>
      samples.length === 0
        ? eventDivisions
        : eventDivisions.map((d) => ({
            ...d,
            events: [...d.events, ...samples.filter((e) => e.divisionSlug === d.slug)],
          })),
    [eventDivisions, samples]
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
