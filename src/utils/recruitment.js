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

