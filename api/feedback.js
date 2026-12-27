/**
 * /api/feedback?action=... – feedback of people who took part in an event.
 *   POST open  – { eventId, token?, team? } what this person may do, and the questions if they may answer
 *   POST send  – { eventId, token?, team?, member?, rating, answers, hidden } saves their answer
 * `token` comes from the link in our email, `team` is the pass ID of a team, `member` the teammate's place on it.
 */
import { route, sendJson, readBody, httpError, getQuery } from './_lib/http.js';
import { openFeedback, sendFeedback } from './_lib/feedback.js';

const ACTIONS = { open: openFeedback, send: sendFeedback };

export default route(async (req, res) => {
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const { action } = getQuery(req);
  if (!Object.hasOwn(ACTIONS, String(action))) throw httpError(400, 'Unknown feedback action.');
  return sendJson(res, 200, await ACTIONS[action](req, await readBody(req)));
});
