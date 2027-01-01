/**
 * Production Node server for Render Web Service (zero extra dependencies).
 *
 * - Serves all API endpoints under /api/* by reusing the handlers in ./api/*.js
 *   (including raw-body verification for /api/razorpay-webhook).
 * - Exposes GET /healthz for Render health checks.
 * - Serves the built Vite React frontend from ./dist with proper MIME types,
 *   caching headers, and SPA fallback to dist/index.html.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getPublished } from '../api/_lib/content.js';
import { followTimes } from '../api/_lib/interviewRoom.js';
import { pageMeta } from '../src/utils/siteLayout.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const API_DIR = path.join(ROOT, 'api');
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const apiModuleCache = new Map();

async function loadApiHandler(name) {
  if (apiModuleCache.has(name)) return apiModuleCache.get(name);
  const filePath = path.join(API_DIR, `${name}.js`);
  // Only allow flat files inside api/ (blocks path traversal and _lib/).
  if (!path.resolve(filePath).startsWith(API_DIR + path.sep) || !fs.existsSync(filePath)) {
    return null;
  }
  const mod = await import(pathToFileURL(filePath).href);
  const handler = mod.default;
  apiModuleCache.set(name, handler);
  return handler;
}

function sendStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', (err) => {
    console.error('[static]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end('Internal server error');
    } else if (!res.destroyed) {
      res.destroy();
    }
  });
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(res);
}

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let published = null;
let publishedAt = 0;

/**
 * index.html with the title, description, icon and link preview (WhatsApp, LinkedIn…) from the
 * admin panel. If the content can't be read, the page is sent as it was built.
 */
async function sendIndex(req, res, indexPath, pathname) {
  let html = await fs.promises.readFile(indexPath, 'utf8');
  try {
    if (!published || Date.now() - publishedAt > 30000) {
      published = (await getPublished()).content;
      publishedAt = Date.now();
    }
    const { title, text, image } = pageMeta(published, pathname);
    const site = `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;
    const picture = image.startsWith('/') ? `${site}${image}` : image;
    const tags = [
      ['og:type', 'website'],
      ['og:title', title],
      ['og:description', text],
      ['og:image', picture],
    ].map(([name, value]) => `<meta property="${name}" content="${escapeHtml(value)}" />`);
    html = html
      .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>\n    ${tags.join('\n    ')}`)
      .replace(/(<meta\s+name="description"\s+content=")[^"]*/, (_, start) => start + escapeHtml(text))
      .replace(/(<link rel="icon"[^>]*href=")[^"]*/, (_, start) => start + escapeHtml(published.siteDetails.logo));
  } catch (err) {
    console.error('[index]', err);
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_TYPES['.html']);
  res.setHeader('Cache-Control', 'no-cache');
  res.end(html);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);

    // Render health check
    if (pathname === '/healthz') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true, uptime: Math.round(process.uptime()) }));
      return;
    }

    // Security headers on every response
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    // API routes: /api/<name>
    const apiMatch = /^\/api\/([a-z-]+)\/?$/.exec(pathname);
    if (apiMatch) {
      const handler = await loadApiHandler(apiMatch[1]);
      if (!handler) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'API route not found' }));
        return;
      }
      req.query = Object.fromEntries(url.searchParams.entries());
      await handler(req, res);
      return;
    }

    if (pathname.startsWith('/api/')) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'API route not found' }));
      return;
    }

    // Static files from dist/
    const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '');
    const candidate = path.join(DIST_DIR, safeRel);
    if (
      candidate.startsWith(DIST_DIR + path.sep) &&
      fs.existsSync(candidate) &&
      fs.statSync(candidate).isFile() &&
      path.extname(candidate) !== '.html'
    ) {
      sendStaticFile(res, candidate);
      return;
    }

    // SPA fallback (routes like /admin, /projects/vlsi, /merch, etc.)
    const indexPath = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      await sendIndex(req, res, indexPath, pathname);
      return;
    }

    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Frontend not built yet. Run "npm run build" first.');
  } catch (err) {
    console.error('[server]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Internal server error' }));
    }
  }
});

// Match Render / Cloudflare reverse-proxy idle keep-alive (>60s) to avoid 502 socket-reuse races
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CBIT IETE server listening on http://0.0.0.0:${PORT}`);
  // Interview times also change because time passes, when nobody has a page open
  followTimes();
  setInterval(followTimes, 60 * 1000).unref();
});
