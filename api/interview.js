/**
 * /api/interview?action=...  Interview panel and video room (see _lib/panel.js)
 *   GET  home
 *   POST link | logout | join | evaluate      (signing in is part of /api/member)
 */
import { route, sendJson, readBody, httpError, getQuery } from './_lib/http.js';
import * as panel from './_lib/panel.js';

const SIGN_IN = { link: panel.panelUseLink, logout: panel.panelSignOut };
const CHANGE = { join: panel.joinRoom, evaluate: panel.evaluate };

export default route(async (req, res) => {
  const action = String(getQuery(req).action || '');
  if (req.method === 'GET' && action === 'home') return sendJson(res, 200, await panel.interviewHome(req));
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const body = await readBody(req);
  if (Object.hasOwn(SIGN_IN, action)) return sendJson(res, 200, { ok: true }, { 'Set-Cookie': await SIGN_IN[action](req, body) });
  if (Object.hasOwn(CHANGE, action)) return sendJson(res, 200, await CHANGE[action](req, body));
  throw httpError(400, 'Unknown interview action.');
});
