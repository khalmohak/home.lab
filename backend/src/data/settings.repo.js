// Settings repository — key/value store with a "secret" flag. Secret values
// are not returned through the read APIs (caller gets `has_value: true` only).
import { db } from './db.js';

const stmts = {
  list:   db.prepare('SELECT key, value, is_secret, description, updated_at FROM settings ORDER BY key'),
  get:    db.prepare('SELECT key, value, is_secret, description, updated_at FROM settings WHERE key = ?'),
  upsert: db.prepare(`
    INSERT INTO settings (key, value, is_secret, description, updated_at)
    VALUES (?, ?, ?, ?, strftime('%s','now'))
    ON CONFLICT(key) DO UPDATE SET
      value       = excluded.value,
      is_secret   = COALESCE(excluded.is_secret, settings.is_secret),
      description = COALESCE(excluded.description, settings.description),
      updated_at  = strftime('%s','now')
  `),
  remove: db.prepare('DELETE FROM settings WHERE key = ?'),
};

export const settingsRepo = {
  list: () => stmts.list.all(),
  get:  (key) => stmts.get.get(key),
  // Returns just the raw value (or undefined). Used by config consumers.
  value: (key) => stmts.get.get(key)?.value,
  upsert: ({ key, value, is_secret = null, description = null }) => {
    // is_secret column is NOT NULL — coerce undefined/null to 0 on INSERT.
    // The COALESCE in the UPSERT path lets existing rows keep their flag.
    const secretFlag = is_secret == null ? 0 : (is_secret ? 1 : 0);
    stmts.upsert.run(key, value, secretFlag, description);
    return stmts.get.get(key);
  },
  remove: (key) => stmts.remove.run(key),
};
