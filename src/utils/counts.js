/** Numbers on the home page that the website counts by itself, so they are always right. */
const events = (content) => (content.eventDivisions || []).reduce((sum, d) => sum + (d.events || []).length, 0);

export const COUNTED = {
  wings: ['Project wings', (content) => (content.projectWings || []).length],
  divisions: ['Event divisions', (content) => (content.eventDivisions || []).length],
  events: ['Events on the Events page', events],
};

/** "03", or what the admin typed. */
export const statValue = (stat, content) =>
  COUNTED[stat.count] ? String(COUNTED[stat.count][1](content)).padStart(2, '0') : stat.value;
