// Low-level HTTP client. Every API call in the app goes through this — no
// component or page does `fetch('/api/...')` directly. Update API_BASE here
// when bumping versions.
//
// Auth: an opaque bearer token is stored in localStorage under TOKEN_KEY
// and attached to every request. On 401 we dispatch a window-level
// 'homelab:unauthorized' event so the AuthGate can boot the user to /login.

export const API_BASE = '/api/v1';
const TOKEN_KEY = 'homelab.token';

export const auth = {
  get token() {
    try { return localStorage.getItem(TOKEN_KEY) || null; } catch { return null; }
  },
  set token(v) {
    try {
      if (v) localStorage.setItem(TOKEN_KEY, v);
      else   localStorage.removeItem(TOKEN_KEY);
    } catch {}
  },
};

export class ApiError extends Error {
  constructor(status, message, payload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

async function request(method, path, { body, signal, headers = {} } = {}) {
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const finalHeaders = { ...headers };
  const token = auth.token;
  if (token) finalHeaders['Authorization'] = `Bearer ${token}`;
  const opts = { method, signal, headers: finalHeaders };
  if (body !== undefined) {
    opts.body = typeof body === 'string' ? body : JSON.stringify(body);
    finalHeaders['Content-Type'] = finalHeaders['Content-Type'] || 'application/json';
  }
  const res = await fetch(url, opts);
  if (res.status === 401) {
    // The session is dead — wipe the local token and let AuthGate handle redirect.
    auth.token = null;
    window.dispatchEvent(new CustomEvent('homelab:unauthorized'));
  }
  if (res.status === 204) return null;
  let payload;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    payload = await res.json().catch(() => ({}));
  } else {
    payload = await res.text();
  }
  if (!res.ok) {
    const message = (payload && payload.error) || `${method} ${path} → ${res.status}`;
    throw new ApiError(res.status, message, payload);
  }
  return payload;
}

export const apiGet    = (path, opts)       => request('GET',    path, opts);
export const apiPost   = (path, body, opts) => request('POST',   path, { ...opts, body });
export const apiPatch  = (path, body, opts) => request('PATCH',  path, { ...opts, body });
export const apiPut    = (path, body, opts) => request('PUT',    path, { ...opts, body });
export const apiDelete = (path, opts)       => request('DELETE', path, opts);

// SSE: returns a full URL suitable for `new EventSource(url)`. Auth token is
// appended as a query param because EventSource doesn't allow custom headers.
export function sseUrl(path) {
  const base = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const token = auth.token;
  if (!token) return base;
  return base + (base.includes('?') ? '&' : '?') + `token=${encodeURIComponent(token)}`;
}

// WebSocket: builds the ws://host or wss://host URL for the current origin.
// Same query-param trick for the auth token.
export function wsUrl(path) {
  if (path.startsWith('ws://') || path.startsWith('wss://')) return path;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const rel = path.startsWith('/') ? path : `${API_BASE}${path}`;
  const finalPath = rel.startsWith('/api') ? rel : `${API_BASE}${rel}`;
  const u = `${proto}//${location.host}${finalPath}`;
  const token = auth.token;
  if (!token) return u;
  return u + (u.includes('?') ? '&' : '?') + `token=${encodeURIComponent(token)}`;
}
