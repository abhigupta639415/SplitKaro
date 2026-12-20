import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { createSyncService, HttpError } from './sync.js';
import { shareBody, joinBody, syncBody } from './validation.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CLIENT_DIST = path.resolve(here, '../../client/dist');

/**
 * @param {object} options
 * @param {object} options.store          memory or MongoDB store
 * @param {string[]} [options.corsOrigins] allowed browser origins; empty = same-origin only
 * @param {string|false} [options.clientDist] folder with the built React app to serve
 * @param {number|boolean} [options.trustProxy] set when running behind Render/Railway/Nginx
 * @param {boolean} [options.rateLimits]
 */
export function createApp({
  store,
  corsOrigins = [],
  clientDist = DEFAULT_CLIENT_DIST,
  trustProxy = false,
  rateLimits = true,
  now,
} = {}) {
  const app = express();
  const sync = createSyncService(store, { now });

  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Allow plain-http LAN testing on phones; HTTPS hosts add HSTS anyway.
          upgradeInsecureRequests: null,
          'img-src': ["'self'", 'data:', 'blob:'],
        },
      },
    })
  );
  app.use(compression());
  if (corsOrigins.length) app.use('/api', cors({ origin: corsOrigins, maxAge: 600 }));
  app.use('/api', express.json({ limit: '2mb' }));

  if (rateLimits) {
    const limiter = (limit) =>
      rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-7', legacyHeaders: false });
    app.use('/api', limiter(900));
    // Share codes are the only "password" for a group, so guessing them must stay slow.
    app.use('/api/groups/join', limiter(30));
  }

  app.get('/api/health', async (_req, res) => {
    let db = 'ok';
    try {
      await store.ping();
    } catch {
      db = 'down';
    }
    res.status(db === 'ok' ? 200 : 503).json({ ok: db === 'ok', store: store.kind, db, time: Date.now() });
  });

  app.post('/api/groups/share', async (req, res) => {
    res.json(await sync.share(shareBody.parse(req.body)));
  });

  app.post('/api/groups/join', async (req, res) => {
    const { code } = joinBody.parse(req.body);
    res.json(await sync.join(code));
  });

  app.post('/api/sync', async (req, res) => {
    res.json(await sync.sync(syncBody.parse(req.body)));
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Serve the built PWA from the same origin, so one deploy runs the whole app.
  if (clientDist && existsSync(path.join(clientDist, 'index.html'))) {
    const noCache = new Set(['/index.html', '/sw.js', '/manifest.webmanifest', '/registerSW.js']);
    app.use(
      express.static(clientDist, {
        index: false,
        setHeaders(res, filePath) {
          const rel = '/' + path.relative(clientDist, filePath).split(path.sep).join('/');
          if (noCache.has(rel)) res.setHeader('Cache-Control', 'no-cache');
          else if (rel.startsWith('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      })
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      return res.status(400).json({ error: `${issue.path.join('.') || 'body'}: ${issue.message}` });
    }
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
