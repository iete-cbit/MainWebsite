/**
 * /api/image
 *   POST – upload a photo from the admin panel (admin). Body: { dataUrl }. Returns { url }.
 *          Uses Supabase Storage CDN when configured (no base64 bloat in the database).
 *          Falls back to KV/local file storage when Supabase is not configured.
 *   GET  – ?id=... serves images stored in fallback KV/local mode (cached for a year).
 *        – ?library=1 lists every uploaded photo, newest first (admin).
 *   DELETE – remove a photo that the website no longer uses (admin). Body: { url }.
 */
import { route, sendJson, readBody, httpError, getQuery } from './_lib/http.js';
import { requireAdmin } from './_lib/auth.js';
import { LIBRARY_KEY, saveImage, updateLibrary } from './_lib/images.js';
import { del, getJSON, deletePublicImage } from './_lib/store.js';
import { getPublished } from './_lib/content.js';

export default route(async (req, res) => {
  if (req.method === 'POST') {
    await requireAdmin(req);
    const { dataUrl } = await readBody(req);
    return sendJson(res, 200, await saveImage(dataUrl));
  }

  if (req.method === 'DELETE') {
    await requireAdmin(req);
    const { url } = await readBody(req);
    const library = (await getJSON(LIBRARY_KEY)) || [];
    if (!library.some((p) => p.url === url)) throw httpError(404, 'That photo is not in the library.');
    const { content } = await getPublished();
    if (JSON.stringify(content).includes(JSON.stringify(url).slice(1, -1))) {
      throw httpError(409, 'This photo is still used on the website. Remove it there first.');
    }
    const inline = /^\/api\/image\?id=([a-f0-9]{24})$/.exec(url);
    if (inline) await del(`img:${inline[1]}`);
    else await deletePublicImage(url);
    await updateLibrary((list) => list.filter((p) => p.url !== url));
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET') {
    const { id, library } = getQuery(req);
    if (library) {
      await requireAdmin(req);
      return sendJson(res, 200, { photos: (await getJSON(LIBRARY_KEY)) || [] });
    }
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
