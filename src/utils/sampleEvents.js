/**
 * TEMPORARY: made-up events for previewing the calendar.
 *
 * They are kept only in this browser's local storage and are never sent to the server.
 * They exist only under `npm run dev`; the built website never contains them.
 * To drop them for good, delete this file and its uses in useEvents.js and AdminCatalogEditors.jsx.
 */
import { addDays, todayIST } from './eventSchedule';

const KEY = 'cbit_iete_sample_events';
const NONE = { events: [] };

/** Dates are set around today, so there is always something completed, ongoing and upcoming. */
const buildSamples = import.meta.env.DEV
  ? (today) =>
      [
        {
          divisionSlug: 'competitions',
          title: 'Circuit Debugging Contest',
          calendarNote: 'Find and fix the faults on a live breadboard',
          summary: 'Teams race to find and fix hidden faults on a breadboard using a multimeter and an oscilloscope.',
          from: -19, days: 1, startTime: '10:00', endTime: '13:00',
          venue: 'ECE Electronics Lab', standardFee: 0, teamSize: 'Teams of 2',
        },
        {
          divisionSlug: 'workshops',
          title: 'Verilog Basics',
          calendarNote: 'Write and simulate your first digital design',
          summary: 'A beginner session on writing, simulating and testing small digital designs in Verilog.',
          from: -12, days: 1, startTime: '10:00', endTime: '16:00',
          venue: 'ECE Simulation Lab', standardFee: 50, capacity: '60 Seats',
        },
        {
          divisionSlug: 'conferences',
          title: 'Careers in 5G',
          calendarNote: 'An engineer on what telecom teams look for',
          summary: 'A telecom engineer talks about day-to-day work, useful skills and how to prepare for core roles.',
          from: -6, days: 1, startTime: '14:00', endTime: '16:00',
          venue: 'ECE Seminar Hall', standardFee: 0, capacity: 'Open to All',
        },
        {
          divisionSlug: 'workshops',
          title: 'PCB Design Bootcamp',
          calendarNote: 'Design, etch and solder your own board in two days',
          summary: 'Two days in the lab: draw a schematic in KiCad, lay out the board, then etch and solder it.',
          from: -1, days: 2,
          venue: 'ECE Hardware Lab', standardFee: 150, capacity: '40 Seats',
        },
        {
          divisionSlug: 'hackathons',
          title: 'IoT Makeathon',
          calendarNote: 'Build a working IoT prototype with your team',
          summary: 'Pick a campus problem and build a working connected prototype with your team in two days.',
          from: 5, days: 2, startTime: '09:00', endTime: '17:00',
          venue: 'CBIT Open Air Block', standardFee: 100, teamSize: 'Teams of 2–4',
        },
        {
          divisionSlug: 'competitions',
          title: 'Paper Presentation',
          calendarNote: 'Present your research idea to a faculty panel',
          summary: 'Present a technical paper or project idea to a panel of faculty members and take their questions.',
          from: 15, days: 1, startTime: '10:00', endTime: '15:00',
          venue: 'ECE Seminar Hall', standardFee: 0, teamSize: 'Individual or pairs',
        },
      ].map(({ from, days, ...evt }, i) => ({
        ...evt,
        id: `sample-${i + 1}`,
        sample: true,
        status: 'Upcoming',
        startDate: addDays(today, from),
        endDate: days > 1 ? addDays(today, from + days - 1) : '',
        duration: days > 1 ? `${days} Days` : '',
        mode: 'Offline (On Campus)',
      }))
  : null;

const listeners = new Set();
let state = null; // { seededOn, edited, events }

function write(next) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the samples simply last until the page is reloaded.
  }
  listeners.forEach((fn) => fn());
}

const fresh = () => ({ seededOn: todayIST(), edited: false, events: buildSamples(todayIST()) });

export function getSamples() {
  if (!import.meta.env.DEV) return NONE;
  if (!state) {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY));
    } catch {
      // Unreadable: start again below.
    }
    // Untouched samples from an earlier day move along with today.
    const usable = Array.isArray(saved?.events) && (saved.edited || saved.seededOn === todayIST());
    state = usable ? saved : fresh();
    if (!usable) {
      try {
        localStorage.setItem(KEY, JSON.stringify(state));
      } catch {
        // See write().
      }
    }
  }
  return state;
}

export function subscribeSamples(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function saveSample(evt) {
  write({ ...getSamples(), edited: true, events: getSamples().events.map((e) => (e.id === evt.id ? evt : e)) });
}

export function deleteSample(id) {
  write({ ...getSamples(), edited: true, events: getSamples().events.filter((e) => e.id !== id) });
}

export const removeSamples = () => write({ ...getSamples(), edited: true, events: [] });
export const resetSamples = () => write(fresh());
