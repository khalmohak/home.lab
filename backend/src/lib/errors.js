// HttpError — thrown from any layer, caught by error middleware in app.js.
// Controllers can also throw `new HttpError(400, 'msg')` directly.
export class HttpError extends Error {
  constructor(status, message, { code, cause } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    if (cause) this.cause = cause;
  }
}

// Convenience constructors. Use whichever is clearer at the call site.
HttpError.badRequest = (msg, opts)   => new HttpError(400, msg, opts);
HttpError.notFound   = (msg, opts)   => new HttpError(404, msg, opts);
HttpError.conflict   = (msg, opts)   => new HttpError(409, msg, opts);
HttpError.upstream   = (msg, opts)   => new HttpError(503, msg, opts);
HttpError.internal   = (msg, opts)   => new HttpError(500, msg, opts);

// Express error middleware. Mount last on the app.
export function errorMiddleware(err, req, res, _next) {
  const status = err.status || 500;
  const payload = { error: err.message || 'internal error' };
  if (err.code) payload.code = err.code;
  // 5xx errors get logged so we don't lose them.
  if (status >= 500) {
    // eslint-disable-next-line no-console
    console.error(`[err] ${req.method} ${req.originalUrl} → ${status}: ${err.message}`);
    if (err.stack && status >= 500) console.error(err.stack);
  }
  res.status(status).json(payload);
}
