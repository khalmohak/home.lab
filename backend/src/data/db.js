// SQLite connection + schema migration + first-boot seed.
// Repos read from `db` directly. Only the connection lives here.

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

export const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ─── schema ────────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS service_meta (
    id            TEXT PRIMARY KEY,
    display_name  TEXT,
    category      TEXT,
    description   TEXT,
    url           TEXT,
    icon          TEXT,
    hidden        INTEGER NOT NULL DEFAULT 0,
    pinned        INTEGER NOT NULL DEFAULT 0,
    tags_json     TEXT,
    updated_at    INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS hosts (
    id          TEXT PRIMARY KEY,
    label       TEXT NOT NULL,
    base        TEXT NOT NULL,
    match_re    TEXT,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    key         TEXT PRIMARY KEY,
    value       TEXT,
    is_secret   INTEGER NOT NULL DEFAULT 0,
    description TEXT,
    updated_at  INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS pg_snippets (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    sql         TEXT NOT NULL,
    db          TEXT,
    created_at  INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    updated_at  INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  -- Pinned launcher tiles shown on the overview page.
  CREATE TABLE IF NOT EXISTS bookmarks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT    NOT NULL,
    kind        TEXT    NOT NULL DEFAULT 'url',    -- url | path | command | note
    value       TEXT    NOT NULL,
    description TEXT,
    icon        TEXT,                              -- lucide icon name
    color       TEXT,                              -- info | up | warn | down (accent)
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    updated_at  INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  -- Saved log views for the unified logs page. Each view bundles a set of
  -- sources (json array of { id, kind, ref, label }) with a regex + level
  -- filter so users can re-open complex tail configurations by name.
  CREATE TABLE IF NOT EXISTS log_views (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT    NOT NULL,
    sources_json TEXT    NOT NULL,        -- JSON array of source ids
    filter_re    TEXT,                    -- regex filter (nullable)
    levels_json  TEXT,                    -- JSON array of accepted levels
    description  TEXT,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    created_at   INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    updated_at   INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  -- Tiny secret/note store. Plaintext per the homelab "ease > security" stance;
  -- frontend masks values by default with a reveal toggle.
  CREATE TABLE IF NOT EXISTS secrets (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL UNIQUE,
    value       TEXT    NOT NULL,
    category    TEXT,
    notes       TEXT,
    tags_json   TEXT,
    created_at  INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    updated_at  INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  -- Tool-error journal for the AI agent. Every failure from a tool call is
  -- recorded, deduped by (tool, error). The top recent entries are injected
  -- into each tool's description on the next turn so the model self-corrects
  -- without the user re-explaining. The hint column is optional remediation
  -- written either by the agent (via tool_pitfall_set_hint) or the user.
  CREATE TABLE IF NOT EXISTS ai_tool_errors (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    tool        TEXT    NOT NULL,
    error       TEXT    NOT NULL,
    args_sample TEXT,
    hint        TEXT,
    count       INTEGER NOT NULL DEFAULT 1,
    first_seen  INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    last_seen   INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    muted       INTEGER NOT NULL DEFAULT 0,
    UNIQUE(tool, error)
  );
  CREATE INDEX IF NOT EXISTS idx_ai_tool_errors_tool_lastseen
    ON ai_tool_errors (tool, last_seen DESC);
`);

// ─── lightweight migrations ───────────────────────────────────────────────
// Existing installs may pre-date the settings.is_secret/description/updated_at
// columns. Add them defensively.
function ensureColumn(table, name, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (cols.some((c) => c.name === name)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
ensureColumn('settings', 'is_secret',   'is_secret   INTEGER NOT NULL DEFAULT 0');
ensureColumn('settings', 'description', 'description TEXT');
ensureColumn('settings', 'updated_at',  `updated_at  INTEGER NOT NULL DEFAULT (strftime('%s','now'))`);

// ─── first-boot seed ──────────────────────────────────────────────────────
const hostCount = db.prepare('SELECT COUNT(*) AS n FROM hosts').get().n;
if (hostCount === 0) {
  const insert = db.prepare(
    'INSERT INTO hosts (id, label, base, match_re, sort_order) VALUES (?, ?, ?, ?, ?)'
  );
  db.transaction(() => {
    insert.run('local',     'local',     'localhost',     '^(localhost|127\\.0\\.0\\.1)$', 0);
    insert.run('lan',       'lan',       '192.168.1.54',  '^192\\.168\\.',                 1);
    insert.run('tailscale', 'tailscale', '100.106.39.43', '^100\\.',                       2);
  })();
  console.log('[db] seeded default hosts');
}
