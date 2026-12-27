/**
 * /api/interview?action=...  Interview panel (_lib/panel.js) and interview room (_lib/interviewRoom.js)
 *   GET  home                 the panel member's dashboard
 *   GET  room | draft         the room as it is now (answers once it changed), what a head typed so far
 *   POST wait | leave | in    the candidate: waiting room, closed the page, is in the call
 *   POST here | evaluate | draft                     the panel
 *   POST admit | finish | back | new-call            its moderators
 *   POST link | logout                               (signing in is part of /api/member)
 */
import { route, sendJson, readBody, httpError, getQuery } from './_lib/http.js';
import * as panel from './_lib/panel.js';
import * as room from './_lib/interviewRoom.js';

const SIGN_IN = { link: panel.panelUseLink, logout: panel.panelSignOut };
const CHANGE = {
  leave: room.leaveWaitingRoom, in: room.candidateJoined, here: room.panelJoined, evaluate: room.evaluate, draft: room.keepDraft,
  admit: room.admit, finish: room.finish, back: room.sendBack, 'new-call': room.renewCall,
};

export default route(async (req, res) => {
  const { action = '', seen, interviewId } = getQuery(req);
  if (req.method === 'GET' && action === 'home') return sendJson(res, 200, await panel.interviewHome(req));
  if (req.method === 'GET' && action === 'room') return sendJson(res, 200, await room.panelRoom(req, res, seen));
  if (req.method === 'GET' && action === 'draft') return sendJson(res, 200, await room.readDraft(req, interviewId));
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const body = await readBody(req);
  if (Object.hasOwn(SIGN_IN, action)) return sendJson(res, 200, { ok: true }, { 'Set-Cookie': await SIGN_IN[action](req, body) });
  if (action === 'wait') return sendJson(res, 200, await room.waitingRoom(req, res, body));
  if (Object.hasOwn(CHANGE, action)) return sendJson(res, 200, await CHANGE[action](req, body));
  throw httpError(400, 'Unknown interview action.');
});
