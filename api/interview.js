/**
 * /api/interview?action=...  Interview panel (_lib/panel.js) and interview room (_lib/interviewRoom.js)
 *   GET  home                 the panel member's dashboard
 *   GET  room | draft         the room as it is now (answers once it changed), what was typed on a scorecard so far
 *   POST wait | leave | in    the candidate: waiting room, closed the page, is in the call
 *   POST guest | guest-leave | guest-in   the same for a guest, with the link the admin shares
 *   POST refused              somebody who may be in the call: it does not take their password
 *   POST here | evaluate | draft | hand-over         the panel
 *   POST admit | let-leave | finish | back | new-call | let-guest-in | guest-out   its moderators
 *   POST link | logout                               (signing in is part of /api/member)
 */
import { route, sendJson, readBody, httpError, getQuery } from './_lib/http.js';
import * as panel from './_lib/panel.js';
import * as room from './_lib/interviewRoom.js';

const SIGN_IN = { link: panel.panelUseLink, logout: panel.panelSignOut };
const CHANGE = {
  leave: room.leaveWaitingRoom, in: room.candidateJoined, here: room.panelJoined, evaluate: room.evaluate, draft: room.keepDraft, 'hand-over': room.handOver,
  admit: room.admit, 'let-leave': room.letLeave, finish: room.finish, back: room.sendBack, 'new-call': room.renewCall,
  refused: room.passwordRefused, 'guest-leave': room.guestLeft, 'guest-in': room.guestJoined, 'let-guest-in': room.letGuestIn, 'guest-out': room.sendGuestOut,
};

export default route(async (req, res) => {
  const { action = '', seen, interviewId, card, inside } = getQuery(req);
  if (req.method === 'GET' && action === 'home') return sendJson(res, 200, await panel.interviewHome(req));
  if (req.method === 'GET' && action === 'room') return sendJson(res, 200, await room.panelRoom(req, res, seen, inside === '1'));
  if (req.method === 'GET' && action === 'draft') return sendJson(res, 200, await room.readDraft(req, interviewId, card));
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const body = await readBody(req);
  if (Object.hasOwn(SIGN_IN, action)) return sendJson(res, 200, { ok: true }, { 'Set-Cookie': await SIGN_IN[action](req, body) });
  if (action === 'wait') return sendJson(res, 200, await room.waitingRoom(req, res, body));
  if (action === 'guest') return sendJson(res, 200, await room.guestRoom(req, res, body));
  if (Object.hasOwn(CHANGE, action)) return sendJson(res, 200, await CHANGE[action](req, body));
  throw httpError(400, 'Unknown interview action.');
});
