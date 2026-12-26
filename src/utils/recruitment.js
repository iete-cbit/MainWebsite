/** Executive Board recruitment: who may fill in the form, and what it asks. Used by the server and the pages. */
import { TEAM_NAMES } from './interviewPanel.js';

/** Only students who are in this year now may apply for the Executive Board. */
export const RECRUITMENT_YEAR = 2;

/** The form until an admin changes it (EB recruitment → Settings). Same field types as the event forms. */
export const DEFAULT_QUESTIONS = [
  { id: 'team-1', label: 'Which team do you want to join most?', type: 'select', required: true, placeholder: '', options: TEAM_NAMES },
  { id: 'team-2', label: 'Second choice of team', type: 'select', required: true, placeholder: '', options: TEAM_NAMES },
  { id: 'why', label: 'Why do you want to join the Executive Board?', type: 'textarea', required: true, placeholder: '', options: [] },
  { id: 'skills', label: 'What skills or experience do you have for your chosen team?', type: 'textarea', required: true, placeholder: 'Clubs, events, projects, tools you know', options: [] },
  { id: 'idea', label: 'One idea you would bring to IETE-ISF', type: 'textarea', required: false, placeholder: '', options: [] },
  { id: 'work', label: 'Link to your work', type: 'url', required: false, placeholder: 'https:// (Drive, GitHub, Instagram, LinkedIn)', options: [] },
];

/** The college year (as the calendar year it starts in) a moment belongs to. It starts on 1 July, India time. */
function collegeYear(date) {
  const ist = new Date(new Date(date).getTime() + 5.5 * 60 * 60 * 1000);
  return ist.getUTCFullYear() - (ist.getUTCMonth() < 6 ? 1 : 0);
}

/** "2nd Year", "2", "II", "II year" → 2 */
export function yearIn(text) {
  const found = /\b(?:([1-6])\s*(?:st|nd|rd|th)?|(IV|I{1,3}))\s*(?:year|yr)?\b/i.exec(String(text || ''));
  return Number(found?.[1]) || ['', 'I', 'II', 'III', 'IV'].indexOf(found?.[2]?.toUpperCase() || '');
}

/**
 * Which year a member is in now, or 0 when unknown. The membership says which year they were in when
 * they applied (or when an admin last corrected it), so every college year since then adds one.
 * It never comes from the student's own profile, which they can change at any time.
 */
export function currentStudyYear(membership, now = Date.now()) {
  const plan = /\b([1-6])(?:st|nd|rd|th) year/i.exec(membership?.planName || '');
  const then = yearIn(membership?.customer?.year) || Number(plan?.[1]) || 0;
  const since = membership?.yearSetAt || membership?.appliedAt || membership?.paidAt || membership?.createdAt;
  if (!then || !since || Number.isNaN(new Date(since).getTime())) return then;
  return then + Math.max(0, collegeYear(now) - collegeYear(since));
}

export const yearName = (n) => (n ? `${n}${['st', 'nd', 'rd'][n - 1] || 'th'} Year` : '');
