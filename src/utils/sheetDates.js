/** Dates from spreadsheets: as text in the sheet's own order, or as the day numbers Excel files use. */

const TEXT = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([ap]m)?)?/i;
const two = (n) => String(n).padStart(2, '0');

/**
 * Finds out from all dates of a sheet whether the day or the month comes first (Google Sheets writes
 * the month first unless the sheet is set to India). Returns a reader:
 * cell → { date: 'YYYY-MM-DD', iso } with the time read as India time, or null when it is not a date.
 */
export function toIstMoment(cells) {
  let dayFirst = 0;
  for (const cell of cells) {
    const [, a, b, c] = TEXT.exec(String(cell || '').trim()) || [];
    if (!a || a.length === 4 || c.length < 2) continue;
    if (a > 12) dayFirst++;
    else if (b > 12) dayFirst--;
  }
  return (cell) => {
    const text = String(cell || '').trim();
    let parts;
    if (/^\d{4,5}(\.\d+)?$/.test(text)) {
      // Days since 30 December 1899
      const d = new Date(Math.round((Number(text) - 25569) * 86400) * 1000);
      parts = [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];
    } else {
      const m = TEXT.exec(text);
      if (!m) return null;
      const [a, b, c] = m.slice(1, 4).map(Number);
      const hour = (Number(m[4] || 0) % (m[7] ? 12 : 24)) + (/pm/i.test(m[7] || '') ? 12 : 0);
      const time = [hour, Number(m[5] || 0), Number(m[6] || 0)];
      if (m[1].length === 4) parts = [a, b, c, ...time];
      else {
        const dayIsFirst = a > 12 || (b <= 12 && dayFirst > 0);
        parts = [c < 100 ? 2000 + c : c, dayIsFirst ? b : a, dayIsFirst ? a : b, ...time];
      }
    }
    const [year, month, day, ...time] = parts;
    const date = `${year}-${two(month)}-${two(day)}`;
    const moment = new Date(`${date}T${time.map(two).join(':')}+05:30`);
    const realDay = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(moment.getTime()) || realDay.getUTCDate() !== day || year < 1950 || year > 2100) return null;
    return { date, iso: moment.toISOString() };
  };
}
