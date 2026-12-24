/**
 * /api/content
 *   GET    – published website content (public). Student-only fest details are sent to admins only.
 *          – ?history=1 lists the kept earlier versions (admin)
 *   PATCH  – change some sections (admin). Body: { changes: { section: value }, base, what? }
 *   PUT    – replace all content, e.g. from a backup (admin). Body: { content }
 *   POST   – put an earlier version back (admin). Body: { restore: versionId }
 */
import { route, sendJson, readBody, httpError, getQuery, clean } from './_lib/http.js';
import { isAdmin, requireAdmin } from './_lib/auth.js';
import { getHistory, getPublished, replaceContent, restoreVersion, saveSections } from './_lib/content.js';
import { paymentMode } from './_lib/razorpay.js';
import { withoutPrivateFestDetails } from '../src/utils/cmsExport.js';

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export default route(async (req, res) => {
  if (req.method === 'GET') {
    if (getQuery(req).history) {
      await requireAdmin(req);
      return sendJson(res, 200, { history: await getHistory() });
    }
    const [{ content, updatedAt }, admin] = await Promise.all([getPublished(), isAdmin(req)]);
    return sendJson(res, 200, {
      content: admin ? content : withoutPrivateFestDetails(content),
      admin,
      updatedAt,
      payments: paymentMode(),
    });
  }

  if (!['PATCH', 'PUT', 'POST'].includes(req.method)) throw httpError(405, 'Method not allowed');
  await requireAdmin(req);
  const body = await readBody(req);

  let saved;
  if (req.method === 'PATCH') {
    if (!isObject(body.changes) || !Object.keys(body.changes).length) throw httpError(400, 'Nothing to save.');
    saved = await saveSections(body.changes, { base: body.base || null, what: clean(body.what, 120) });
  } else if (req.method === 'PUT') {
    if (!isObject(body.content)) throw httpError(400, 'Missing content.');
    saved = await replaceContent(body.content, 'Loaded a backup file');
  } else {
    saved = await restoreVersion(clean(body.restore, 40));
  }
  return sendJson(res, 200, { ok: true, admin: true, ...saved });
});
