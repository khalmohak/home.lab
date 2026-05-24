// Express app — middleware + routes + error handler. No HTTP listen here;
// server.js wraps this in an http.Server so we can attach the WS upgrade.
import express from 'express';
import { apiRouter } from './routes/index.js';
import { errorMiddleware } from './lib/errors.js';
import { authMiddleware }  from './lib/authMiddleware.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));

  // Auth gate — no-op when auth.username/auth.password aren't configured,
  // otherwise requires a valid bearer token on every /api/* request except
  // the auth bootstrap endpoints (see authMiddleware OPEN_PATHS).
  app.use(authMiddleware);

  // All routes live under /api/v1/* (see routes/index.js).
  app.use('/api', apiRouter);

  // 404 for unmatched API paths so we don't silently 200 with empty body.
  app.use('/api', (_req, res) => res.status(404).json({ error: 'route not found' }));

  // Error middleware — last.
  app.use(errorMiddleware);

  return app;
}
