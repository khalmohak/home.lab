// Dashboard auth — plain username/password stored in settings (per the
// "ease of life > security" tradeoff the user opted into). Sessions are
// in-memory opaque tokens; they vanish on backend restart, which is fine for
// a single-user homelab.
import crypto from 'node:crypto';
import { settingValue, onSettingsChange } from './settings.service.js';
import { HttpError }    from '../lib/errors.js';

// tokenSet: Map<token, { createdAt, username }>
const tokens = new Map();

// If the username or password change, drop every active session — caller has
// to log in again with the new creds.
onSettingsChange((keys) => {
  if (keys.some((k) => k === 'auth.username' || k === 'auth.password')) {
    tokens.clear();
  }
});
const MAX_TOKENS = 32;
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days — homelab persistence

function generateToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function gcTokens() {
  const cutoff = Date.now() - TOKEN_TTL_MS;
  for (const [t, info] of tokens) {
    if (info.createdAt < cutoff) tokens.delete(t);
  }
  // Cap the size — drop oldest if we somehow accumulate.
  if (tokens.size > MAX_TOKENS) {
    const oldest = [...tokens.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
    tokens.delete(oldest[0]);
  }
}

export const authService = {
  // Is the dashboard configured to require auth?
  required() {
    const u = settingValue('auth.username');
    const p = settingValue('auth.password');
    return !!(u && p);
  },

  status() {
    return {
      required: this.required(),
      username: settingValue('auth.username') || null,
    };
  },

  login(username, password) {
    const expectedU = settingValue('auth.username');
    const expectedP = settingValue('auth.password');
    if (!expectedU || !expectedP) {
      // Auth not configured — any creds work, just return a token. Should
      // only happen if the frontend mis-fires; harmless.
      throw HttpError.badRequest('auth is not configured');
    }
    if (username !== expectedU || password !== expectedP) {
      throw HttpError.badRequest('invalid credentials');
    }
    const token = generateToken();
    tokens.set(token, { createdAt: Date.now(), username });
    gcTokens();
    return { token, username };
  },

  logout(token) {
    if (token) tokens.delete(token);
  },

  verify(token) {
    if (!token) return null;
    const info = tokens.get(token);
    if (!info) return null;
    if (Date.now() - info.createdAt > TOKEN_TTL_MS) {
      tokens.delete(token);
      return null;
    }
    return info;
  },

  // Drop all sessions when the password changes.
  invalidateAll() { tokens.clear(); },
};
