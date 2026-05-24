// Settings service — typed schema + secret masking + change notifications.
//
// Public surface guarantees:
//   - secret keys are NEVER returned with their value via list()/get()
//   - upserting null clears the value but preserves metadata (is_secret/desc)
//   - subscribers get notified on every write so config-dependent layers
//     (pg pool, openai client) can refresh.
import { settingsRepo } from '../data/settings.repo.js';
import { HttpError }    from '../lib/errors.js';
import { config }       from '../config.js';

// Known settings — the dashboard's settings page renders this in order, and
// only keys defined here are accepted as writable. Add a row to expose a new
// config knob to the UI.
//
//   default: optional fallback from config.js / env
//   secret:  if true, value is masked in API responses
//   type:    string | int | password | url
//   group:   ui section header
const SCHEMA = [
  // OpenAI
  { key: 'openai.api_key',       group: 'openai',   type: 'password', secret: true,
    description: 'OpenAI / OpenAI-compatible API key.' },
  { key: 'openai.base_url',      group: 'openai',   type: 'url',
    default: 'https://api.openai.com/v1',
    description: 'API base URL. Change to point at OpenRouter, Azure, or a local proxy.' },
  { key: 'openai.default_model', group: 'openai',   type: 'string',
    default: 'gpt-4o',
    description: 'Model used when none is specified per-request. gpt-4o handles agentic tool-calling far better than gpt-4o-mini; for top-tier reasoning try anthropic/claude-sonnet-4.5 or anthropic/claude-opus-4.7 via OpenRouter (set base_url accordingly).' },

  // Postgres (overrides config.pg.* at runtime)
  { key: 'pg.host',     group: 'postgres', type: 'string', default: config.pg.host },
  { key: 'pg.port',     group: 'postgres', type: 'int',    default: String(config.pg.port) },
  { key: 'pg.user',     group: 'postgres', type: 'string', default: config.pg.user },
  { key: 'pg.password', group: 'postgres', type: 'password', secret: true,
    description: 'Postgres password (used by the manager + scheduled dumps).' },
  { key: 'pg.admin_db', group: 'postgres', type: 'string', default: config.pg.adminDb,
    description: 'Database to connect to for catalog queries.' },

  // Dashboard auth — when both username + password are set, the dashboard
  // requires login. Clear either to disable auth.
  { key: 'auth.username', group: 'auth', type: 'string',
    description: 'Login username (anything you want — typically your host username).' },
  { key: 'auth.password', group: 'auth', type: 'password', secret: true,
    description: 'Login password. Clearing this disables auth entirely.' },

  // Terminal preferences
  { key: 'terminal.default_user', group: 'terminal', type: 'string',
    default: 'mohak',
    description: 'Default user for the global terminal — "mohak" (uid 1000) or "root". Per-session override available in the terminal sheet.' },
];

const SCHEMA_BY_KEY = new Map(SCHEMA.map((s) => [s.key, s]));

const listeners = new Set();
export function onSettingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify(keys) {
  for (const fn of listeners) { try { fn(keys); } catch {} }
}

// Convenience reader — returns the live value, or the default, or undefined.
export function settingValue(key) {
  const row = settingsRepo.get(key);
  if (row?.value != null && row.value !== '') return row.value;
  const schema = SCHEMA_BY_KEY.get(key);
  return schema?.default;
}

function shape(row, schema) {
  return {
    key: schema.key,
    group: schema.group,
    type: schema.type,
    description: schema.description || row?.description || null,
    secret: !!schema.secret,
    has_value: !!(row?.value),
    value: schema.secret ? undefined : (row?.value ?? schema.default ?? null),
    is_default: !row?.value,
    default: schema.default ?? null,
    updated_at: row?.updated_at ?? null,
  };
}

export const settingsService = {
  list() {
    const byKey = new Map(settingsRepo.list().map((r) => [r.key, r]));
    return SCHEMA.map((s) => shape(byKey.get(s.key), s));
  },

  get(key) {
    const schema = SCHEMA_BY_KEY.get(key);
    if (!schema) throw HttpError.notFound(`unknown setting: ${key}`);
    return shape(settingsRepo.get(key), schema);
  },

  upsert(key, value) {
    const schema = SCHEMA_BY_KEY.get(key);
    if (!schema) throw HttpError.notFound(`unknown setting: ${key}`);
    // Type validation.
    if (value != null && value !== '') {
      if (schema.type === 'int' && !/^\d+$/.test(String(value))) {
        throw HttpError.badRequest(`setting ${key} expects an integer`);
      }
      if (schema.type === 'url' && !/^https?:\/\//.test(String(value))) {
        throw HttpError.badRequest(`setting ${key} expects a URL (http://… or https://…)`);
      }
    }
    settingsRepo.upsert({
      key,
      value: value == null ? null : String(value),
      is_secret: schema.secret,
      description: schema.description || null,
    });
    notify([key]);
    return shape(settingsRepo.get(key), schema);
  },

  remove(key) {
    const schema = SCHEMA_BY_KEY.get(key);
    if (!schema) throw HttpError.notFound(`unknown setting: ${key}`);
    settingsRepo.remove(key);
    notify([key]);
  },
};
