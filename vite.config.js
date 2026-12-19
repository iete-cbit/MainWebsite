import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Runs the serverless/Node API functions in /api during `npm run dev`, so admin login,
 * publishing and checkout work locally exactly as they do on Render or Vercel.
 * Data is kept in .data/store.json unless Upstash Redis env vars are set.
 */
function localApi() {
  return {
    name: 'local-vercel-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        const match = /^\/api\/([a-z-]+)\/?$/.exec(url.pathname);
        if (!match) return next();
        const file = path.join(server.config.root, 'api', `${match[1]}.js`);
        if (!fs.existsSync(file)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Not found' }));
          return;
        }
        try {
          const mod = await server.ssrLoadModule(file);
          req.query = Object.fromEntries(url.searchParams.entries());
          await mod.default(req, res);
        } catch (err) {
          server.config.logger.error(`[api/${match[1]}] ${err.stack || err}`);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err.message }));
          }
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make non-VITE_ variables from .env files visible to the local API functions.
  const env = loadEnv(mode, process.cwd(), '');
  for (const [key, value] of Object.entries(env)) {
    if (!(key in process.env)) process.env[key] = value;
  }

  return {
    plugins: [react(), localApi()],
  };
});
