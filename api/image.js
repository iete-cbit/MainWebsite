/**
 * /api/image
 *   POST – upload a photo from the admin panel (admin). Body: { dataUrl }. Returns { url }.
 *          Uses Supabase Storage CDN when configured (no base64 bloat in the database).
 *          Falls back to KV/local file storage when Supabase is not configured.
 *   GET  – ?id=... serves images stored in fallback KV/local mode (cached for a year).
 */
import crypto from 'node:crypto';
import { route, sendJson, readBody, httpError, getQuery } from './_lib/http.js';
import { requireAdmin } from './_lib/auth.js';
import { getJSON, setJSON, hasSupabase, uploadPublicImage } from './_lib/store.js';

const MAX_IMAGE_BYTES = 3.5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export default route(async (req, res) => {
  if (req.method === 'POST') {
    await requireAdmin(req);
    const { dataUrl } = await readBody(req);
    const match = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!match || !ALLOWED.includes(match[1])) {
      throw httpError(400, 'Upload a JPG, PNG, WebP or GIF image.');
    }
    const mimeType = match[1];
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw httpError(413, 'Image is larger than 3.5 MB. Please use a smaller photo.');
    }
    const id = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24);

    // Preferred path: upload binary straight to Supabase Storage (public CDN)
    if (hasSupabase()) {
      const publicUrl = await uploadPublicImage({ id, mimeType, bytes });
      return sendJson(res, 200, { url: publicUrl, storage: 'supabase-storage' });
    }

    // Fallback path: local dev or Upstash-only setup
    await setJSON(`img:${id}`, { type: mimeType, data: match[2] });
    return sendJson(res, 200, { url: `/api/image?id=${id}`, storage: 'inline' });
  }

  if (req.method === 'GET') {
    const { id } = getQuery(req);
    if (!/^[a-f0-9]{24}$/.test(String(id || ''))) throw httpError(400, 'Invalid image id.');
    const img = await getJSON(`img:${id}`);
    if (!img) throw httpError(404, 'Image not found.');
    res.statusCode = 200;
    res.setHeader('Content-Type', img.type);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.end(Buffer.from(img.data, 'base64'));
    return;
  }

  throw httpError(405, 'Method not allowed');
});
