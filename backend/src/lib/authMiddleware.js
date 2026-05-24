import { authService } from '../services/auth.service.js';

// Paths that are always reachable so the login UI can bootstrap itself.
const OPEN_PATHS = new Set([
  '/api/v1/health',
  '/api/v1/auth/status',
  '/api/v1/auth/login',
  '/api/v1/auth/logout',
]);

// Mounts on the express app; bails immediately if auth is disabled
// (no auth.username + auth.password set) so the existing UX is unchanged
// until the user opts in.
export function authMiddleware(req, res, next) {
  if (!authService.required()) return next();
  if (OPEN_PATHS.has(req.path)) return next();

  const header = req.headers.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(header);
  // EventSource can't set Authorization headers, so fall back to ?token=.
  // We only honor query token for GET requests (SSE / file downloads).
  const queryToken = req.method === 'GET' ? req.query?.token : null;
  const token = m?.[1] || queryToken;
  const info = token ? authService.verify(token) : null;
  if (!info) {
    return res.status(401).json({ error: 'unauthorized', code: 'auth_required' });
  }
  req.user = info;
  next();
}
