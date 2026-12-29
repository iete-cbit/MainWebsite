/** Executive Board recruitment: who may fill in the form, and what it asks. Used by the server and the pages. */
import { TEAMS, TEAM_NAMES } from './interviewPanel.js';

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

/** The team behind an answer: 'Design', 'Design Deputy Head' and 'Head of Design' are the same one. */
export const teamIn = (answer) => {
  const words = String(answer || '').trim().replace(/\s+/g, ' ');
  return TEAMS.find((t) => t.post.test(words.replace(/^(deputy )?head (of )?/i, '')))?.name || words;
};

/**
 * The answer that says what a candidate wants most. The first choice has the id team-1, also in uploaded
 * sheets. In a form without it, it is the first answer that names a team, but never one that is known to
 * be the second choice (team-2).
 */
export function firstAnswer(row) {
  const answers = row.recruitment?.answers || [];
  return answers.find((a) => a.id === 'team-1')
    || answers.find((a) => a.type === 'select' && !/^team-\d/.test(a.id) && TEAM_NAMES.includes(teamIn(a.value)));
}

/** What a candidate wants most, read from their form and saved nowhere else, or ''. */
export const firstPreference = (row) => teamIn(firstAnswer(row)?.value);

/** The first preferences of these candidates, the teams first: [{ name, rows }]. Those without one are '' and last. */
export function byPreference(rows) {
  const groups = new Map();
  for (const row of rows) groups.set(firstPreference(row), [...(groups.get(firstPreference(row)) || []), row]);
  const rank = (name) => (name ? (TEAM_NAMES.indexOf(name) + 1 || 90) : 99);
  return [...groups].map(([name, list]) => ({ name, rows: list })).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
}
