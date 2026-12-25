/**
 * /api/chat?action=...  Chat with a Student (see _lib/chat.js)
 *   GET  people | me | sync&id&m&t | alert | push-key
 *   POST code | verify | link | logout | logout-all | settings | device | device-off
 *   POST start | send | act | report
 *   Admin: GET admin, admin-chat&id    POST admin-invite, admin-report, admin-unpause, admin-delete
 */
import { route, sendJson, readBody, httpError, getQuery } from './_lib/http.js';
import { requireAdmin } from './_lib/auth.js';
import { pushKey } from './_lib/push.js';
import * as chat from './_lib/chat.js';

const READ = {
  people: () => chat.studentStates(),
  me: (req) => chat.me(req),
  sync: (req, query) => chat.sync(req, query),
  alert: (req) => chat.latestAlert(req),
  'push-key': async () => ({ key: await pushKey() }),
  admin: () => chat.adminOverview(),
  'admin-chat': (req, query) => chat.adminReadChat(query.id),
};

const CHANGE = {
  code: chat.sendCode,
  settings: chat.saveSettings,
  device: chat.addDevice,
  'device-off': chat.removeDevice,
  start: chat.startChat,
  send: chat.sendMessage,
  act: chat.actOnChat,
  report: chat.reportChat,
  'admin-invite': chat.adminInvite,
  'admin-report': (req, body) => chat.adminCloseReport(body),
  'admin-unpause': (req, body) => chat.adminUnpause(body),
  'admin-delete': (req, body) => chat.adminDeleteChat(body),
};

export default route(async (req, res) => {
  const query = getQuery(req);
  const action = String(query.action || '');
  if (action.startsWith('admin')) await requireAdmin(req);

  if (req.method === 'GET' && Object.hasOwn(READ, action)) return sendJson(res, 200, await READ[action](req, query));
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const body = await readBody(req);

  if (action === 'verify' || action === 'link') {
    const { user, cookie } = await (action === 'verify' ? chat.useCode : chat.useLink)(req, body);
    return sendJson(res, 200, await chat.describeMe(user), { 'Set-Cookie': cookie });
  }
  if (action === 'logout' || action === 'logout-all') {
    const cookies = await chat.signOut(req, { everywhere: action === 'logout-all' });
    return sendJson(res, 200, { signedIn: false }, { 'Set-Cookie': cookies });
  }
  if (Object.hasOwn(CHANGE, action)) return sendJson(res, 200, await CHANGE[action](req, body));
  throw httpError(400, 'Unknown chat action.');
});
