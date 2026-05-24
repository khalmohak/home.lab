// Postgres connection layer. Connection config is read at pool-creation time
// from the settings layer (falling back to env). When settings change, pools
// are recycled so the next request connects with the new credentials.
import pg from 'pg';
import { config } from '../config.js';
import { settingValue, onSettingsChange } from '../services/settings.service.js';

function currentConfig() {
  return {
    host:     settingValue('pg.host')     || config.pg.host,
    port:     Number(settingValue('pg.port')) || config.pg.port,
    user:     settingValue('pg.user')     || config.pg.user,
    password: settingValue('pg.password') || config.pg.password,
    adminDb:  settingValue('pg.admin_db') || config.pg.adminDb,
  };
}

// pools[database] = pool. Recycled whenever pg settings change.
let pools = new Map();

function makePool(database) {
  const cfg = currentConfig();
  const pool = new pg.Pool({
    host:     cfg.host,
    port:     cfg.port,
    user:     cfg.user,
    password: cfg.password,
    database,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 4000,
    statement_timeout: 30000,
  });
  pool.on('error', (err) => {
    // eslint-disable-next-line no-console
    console.error(`[pg-pool ${database}] error: ${err.message}`);
  });
  return pool;
}

export function pgPool(database) {
  const db = database || currentConfig().adminDb;
  if (!pools.has(db)) pools.set(db, makePool(db));
  return pools.get(db);
}

export async function pgQuery(sql, params = [], { db } = {}) {
  return pgPool(db).query(sql, params);
}

export async function pgWithClient(database, fn) {
  const client = await pgPool(database).connect();
  try { return await fn(client); }
  finally { client.release(); }
}

export async function pgShutdown() {
  const oldPools = pools;
  pools = new Map();
  for (const p of oldPools.values()) {
    try { await p.end(); } catch {}
  }
}

// Recycle pools whenever any pg.* setting changes.
onSettingsChange((keys) => {
  if (!keys.some((k) => k.startsWith('pg.'))) return;
  // Drain in the background; new pool will be created lazily on next request.
  pgShutdown().catch(() => {});
});

// ─── identifier safety ────────────────────────────────────────────────────
const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
export function safeIdent(name) {
  if (typeof name !== 'string' || !IDENT_RE.test(name)) {
    const err = new Error(`invalid identifier: ${name}`);
    err.status = 400;
    throw err;
  }
  return name;
}
export function quoteIdent(name) {
  safeIdent(name);
  return `"${name}"`;
}
