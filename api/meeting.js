/**
 * /api/meeting?action=...  Online meetings, for the members (see _lib/meetings.js)
 *   GET  home          – the signed-in member's meetings
 *   POST open | join   – { id, token, guest, name }  one meeting; `token` comes from the link in our
 *                        email, `guest` from the link the admin shared with someone outside the group
 */
import { route, sendJson, readBody, httpError, getQuery } from './_lib/http.js';
import { joinMeeting, myMeetings, openMeeting } from './_lib/meetings.js';

const ACTIONS = { open: openMeeting, join: joinMeeting };

export default route(async (req, res) => {
  const action = String(getQuery(req).action || '');
  if (req.method === 'GET' && action === 'home') return sendJson(res, 200, await myMeetings(req));
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  if (!Object.hasOwn(ACTIONS, action)) throw httpError(400, 'Unknown meeting action.');
  return sendJson(res, 200, await ACTIONS[action](req, await readBody(req)));
});
