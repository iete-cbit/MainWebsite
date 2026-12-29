/**
 * Pages that show something live, such as the interview room, ask once and get their answer as soon as
 * there is something new, or after a while. So everyone sees a change at once, without asking all the
 * time, and also in a tab in the background, where browsers slow down timers.
 */
import crypto from 'node:crypto';

const HOLD_MS = 20 * 1000;
// Changes made by another copy of the server, or by the clock, are noticed this fast
const LOOK_EVERY_MS = 2500;

const sleepers = new Set();
const versions = { room: 0, rows: 0, forms: 0 };
export const versionOf = (what) => versions[what];

/**
 * Say that something changed: 'room' is who is in the interview room, 'rows' also the list of interviews,
 * and 'forms' also what the candidates wrote.
 */
export function touch(what = 'room') {
  versions.room += 1;
  if (what !== 'room') versions.rows += 1;
  if (what === 'forms') versions.forms += 1;
  for (const wake of [...sleepers]) wake();
}

/**
 * Keeps `read()` for `ms`, or until the next touch, so a hundred open pages cost no more than one.
 */
export function remember(what, ms, read) {
  let kept = null;
  return () => {
    if (!kept || kept.version !== versions[what] || Date.now() - kept.at > ms) {
      const mine = { version: versions[what], at: Date.now(), value: read() };
      kept = mine;
      mine.value.catch(() => {
        if (kept === mine) kept = null;
      });
    }
    return kept.value;
  };
}

const markOf = (view) => crypto.createHash('sha1').update(JSON.stringify(view)).digest('base64url').slice(0, 16);

/** Answers with `look()` once it differs from what the page has seen (`seen` is the mark of that). */
export async function whenChanged(res, seen, look) {
  const end = Date.now() + HOLD_MS;
  let gone = false;
  let wake = () => {};
  res.on('close', () => {
    gone = true;
    wake();
  });
  for (;;) {
    const before = versions.room;
    const view = await look();
    const mark = markOf(view);
    if (mark !== seen) return { ...view, mark };
    const left = end - Date.now();
    if (gone || left <= 0) return { same: true, mark };
    if (versions.room === before) {
      await new Promise((done) => {
        const timer = setTimeout(() => wake(), Math.min(left, LOOK_EVERY_MS));
        wake = () => {
          clearTimeout(timer);
          sleepers.delete(wake);
          done();
        };
        sleepers.add(wake);
      });
    }
  }
}
