/**
 * /api/content
 *   GET    – published website content (public). Student-only fest details are sent to admins only.
 *   PUT    – publish new content (admin). Body: { content, baseUpdatedAt, force? }
 *   DELETE – reset the live website to the built-in default content (admin)
 */
import { route, sendJson, readBody, httpError } from './_lib/http.js';
import { isAdmin, requireAdmin } from './_lib/auth.js';
import { getJSON, setJSON, del } from './_lib/store.js';
import { CONTENT_KEY, CONTENT_SECTIONS, getPublished, keepPrivateFestDetails, mergeWithDefaults } from './_lib/content.js';
import { paymentMode } from './_lib/razorpay.js';
import { withoutPrivateFestDetails } from '../src/utils/cmsExport.js';

const MAX_CONTENT_BYTES = 3.5 * 1024 * 1024;

export default route(async (req, res) => {
  if (req.method === 'GET') {
    const [{ content, updatedAt }, admin] = await Promise.all([getPublished(), isAdmin(req)]);
    return sendJson(res, 200, {
      content: admin ? content : withoutPrivateFestDetails(content),
      updatedAt,
      payments: paymentMode(),
    });
  }

  if (req.method === 'PUT') {
    await requireAdmin(req);
    const { content, baseUpdatedAt, force } = await readBody(req);
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
      throw httpError(400, 'Missing content.');
    }
    const unknown = Object.keys(content).filter((k) => !CONTENT_SECTIONS.includes(k));
    if (unknown.length) throw httpError(400, `Unknown content sections: ${unknown.join(', ')}`);

    const serialized = JSON.stringify(content);
    if (serialized.includes('data:image/')) {
      throw httpError(400, 'Images must be uploaded before publishing (found an embedded image).');
    }
    if (Buffer.byteLength(serialized) > MAX_CONTENT_BYTES) {
      throw httpError(413, 'Website content is too large to publish. Remove some items or images.');
    }

    const current = await getJSON(CONTENT_KEY);
    const currentUpdatedAt = current?.updatedAt || null;
    if (!force && (baseUpdatedAt || null) !== currentUpdatedAt) {
      return sendJson(res, 409, {
        error:
          'The live website was changed by someone else since you started editing. Reload to see their changes, or publish anyway to overwrite them.',
        updatedAt: currentUpdatedAt,
      });
    }

    const updatedAt = new Date().toISOString();
    const next = keepPrivateFestDetails(mergeWithDefaults(content), current?.content);
    await setJSON(CONTENT_KEY, { content: next, updatedAt });
    return sendJson(res, 200, { ok: true, updatedAt, content: next });
  }

  if (req.method === 'DELETE') {
    await requireAdmin(req);
    await del(CONTENT_KEY);
    return sendJson(res, 200, { ok: true, updatedAt: null });
  }

  throw httpError(405, 'Method not allowed');
});
