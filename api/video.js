/**
 * /api/video
 *   POST – upload a hero background video from the admin panel (admin).
 *          Send raw binary body with Content-Type: video/mp4, video/webm, or video/quicktime.
 *          Returns { url, storage }. Max 25 MB.
 *          Uses Supabase Storage CDN when configured; falls back to .data/videos locally.
 *   GET  – ?id=<24-hex>&ext=<mp4|webm|mov> serves locally stored videos with Range support.
 *        – ?gdrive=<FILE_ID> streams a publicly shared Google Drive video with Range support.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { route, sendJson, httpError, getQuery } from './_lib/http.js';
import { requireAdmin } from './_lib/auth.js';
import { hasSupabase, uploadPublicVideo } from './_lib/store.js';

const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const ALLOWED_TYPES = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
const EXT_TO_MIME = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};
const LOCAL_VIDEO_DIR = path.resolve(process.cwd(), '.data', 'videos');

async function readBinaryWithLimit(req, maxBytes) {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > maxBytes) {
      throw httpError(413, 'Video is larger than 25 MB. Compress it or paste a direct video/YouTube/Drive URL.');
    }
    return req.body;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw httpError(413, 'Video is larger than 25 MB. Compress it or paste a direct video/YouTube/Drive URL.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function isValidVideoMagic(buf, mimeType) {
  if (buf.length < 12) return false;
  if (mimeType === 'video/webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  return buf.subarray(4, 8).toString('ascii') === 'ftyp';
}

/** Streams a publicly shared Google Drive video with HTTP Range support. */
async function proxyGoogleDriveVideo(fileId, req, res) {
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    throw httpError(400, 'Invalid Google Drive file ID.');
  }
  const urls = [
    `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(fileId)}`,
  ];
  const fwdHeaders = { 'Accept-Encoding': 'identity' };
  if (req.headers.range) fwdHeaders.Range = String(req.headers.range);

  let upstream = null;
  for (const url of urls) {
    const resp = await fetch(url, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: fwdHeaders,
      redirect: 'follow',
    });
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if ((resp.ok || resp.status === 206) && !ct.includes('text/html')) {
      upstream = resp;
      break;
    }
    // Cancel unused body to avoid leaking sockets
    await resp.body?.cancel?.().catch(() => {});
  }

  if (!upstream) {
    throw httpError(
      502,
      'Could not stream this Google Drive video. Make sure sharing is set to "Anyone with the link → Viewer" and the file is a video.'
    );
  }

  const rawCt = String(upstream.headers.get('content-type') || '').toLowerCase();
  const safeCt = rawCt.startsWith('video/') ? rawCt : 'video/mp4';

  res.statusCode = upstream.status === 206 ? 206 : 200;
  res.setHeader('Content-Type', safeCt);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  const len = upstream.headers.get('content-length');
  if (len) res.setHeader('Content-Length', len);
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) res.setHeader('Content-Range', contentRange);

  if (req.method === 'HEAD' || !upstream.body) {
    await upstream.body?.cancel?.().catch(() => {});
    res.end();
    return;
  }

  const stream = Readable.fromWeb(upstream.body);
  const cleanup = () => {
    if (!stream.destroyed) stream.destroy();
  };
  res.on('close', cleanup);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.statusCode = 502;
      res.end();
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

export default route(async (req, res) => {
  if (req.method === 'POST') {
    await requireAdmin(req);
    const rawType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_TYPES[rawType];
    if (!ext) {
      throw httpError(400, 'Upload an MP4, WebM, or MOV video file.');
    }

    const bytes = await readBinaryWithLimit(req, MAX_VIDEO_BYTES);
    if (!bytes.length) {
      throw httpError(400, 'Empty video file.');
    }
    if (!isValidVideoMagic(bytes, rawType)) {
      throw httpError(400, 'The uploaded file does not appear to be a valid MP4, WebM, or MOV video.');
    }

    const id = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24);

    if (hasSupabase()) {
      const publicUrl = await uploadPublicVideo({ id, mimeType: rawType, bytes });
      return sendJson(res, 200, { url: publicUrl, storage: 'supabase-storage' });
    }

    if (process.env.VERCEL || process.env.RENDER) {
      throw httpError(
        503,
        'Video upload requires Supabase Storage (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY). Paste a direct .mp4/.webm, Google Drive, or YouTube URL instead.'
      );
    }

    fs.mkdirSync(LOCAL_VIDEO_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOCAL_VIDEO_DIR, `${id}.${ext}`), bytes);
    return sendJson(res, 200, { url: `/api/video?id=${id}&ext=${ext}`, storage: 'file' });
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    const { id, ext = 'mp4', gdrive } = getQuery(req);
    if (gdrive) {
      await proxyGoogleDriveVideo(String(gdrive).trim(), req, res);
      return;
    }

    if (!/^[a-f0-9]{24}$/.test(String(id || '')) || !EXT_TO_MIME[ext]) {
      throw httpError(400, 'Invalid video reference.');
    }
    const filePath = path.join(LOCAL_VIDEO_DIR, `${id}.${ext}`);
    if (!fs.existsSync(filePath)) {
      throw httpError(404, 'Video not found.');
    }
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const contentType = EXT_TO_MIME[ext];
    const range = req.headers.range;

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    const pipeLocal = (stream) => {
      stream.on('error', () => {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.end();
        } else if (!res.destroyed) {
          res.destroy();
        }
      });
      res.on('close', () => {
        if (!stream.destroyed) stream.destroy();
      });
      stream.pipe(res);
    };

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range));
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= 0 && start <= end && end < total) {
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          pipeLocal(fs.createReadStream(filePath, { start, end }));
          return;
        }
      }
    }

    res.statusCode = 200;
    res.setHeader('Content-Length', String(total));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeLocal(fs.createReadStream(filePath));
    return;
  }

  throw httpError(405, 'Method not allowed');
});
