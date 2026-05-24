// Service-meta repository — per-service overrides (display_name, category,
// hidden/pinned, url override, tags).
import { db } from './db.js';

const stmts = {
  all: db.prepare('SELECT * FROM service_meta'),
  get: db.prepare('SELECT * FROM service_meta WHERE id = ?'),
  upsert: db.prepare(`
    INSERT INTO service_meta (id, display_name, category, description, url, icon, hidden, pinned, tags_json, updated_at)
    VALUES (@id, @display_name, @category, @description, @url, @icon, @hidden, @pinned, @tags_json, strftime('%s','now'))
    ON CONFLICT(id) DO UPDATE SET
      display_name = COALESCE(excluded.display_name, service_meta.display_name),
      category     = COALESCE(excluded.category,     service_meta.category),
      description  = COALESCE(excluded.description,  service_meta.description),
      url          = COALESCE(excluded.url,          service_meta.url),
      icon         = COALESCE(excluded.icon,         service_meta.icon),
      hidden       = COALESCE(excluded.hidden,       service_meta.hidden),
      pinned       = COALESCE(excluded.pinned,       service_meta.pinned),
      tags_json    = COALESCE(excluded.tags_json,    service_meta.tags_json),
      updated_at   = strftime('%s','now')
  `),
  remove: db.prepare('DELETE FROM service_meta WHERE id = ?'),
};

export const metaRepo = {
  // Returns a Map<id, row> for quick enrichment lookups.
  allAsMap: () => {
    const map = new Map();
    for (const row of stmts.all.all()) map.set(row.id, row);
    return map;
  },
  get: (id) => stmts.get.get(id),
  upsert: (id, fields) => {
    stmts.upsert.run({
      id,
      display_name: fields.display_name ?? null,
      category:     fields.category ?? null,
      description:  fields.description ?? null,
      url:          fields.url ?? null,
      icon:         fields.icon ?? null,
      hidden:       fields.hidden != null ? (fields.hidden ? 1 : 0) : null,
      pinned:       fields.pinned != null ? Number(fields.pinned) : null,
      tags_json:    fields.tags ? JSON.stringify(fields.tags) : null,
    });
    return stmts.get.get(id);
  },
  remove: (id) => stmts.remove.run(id),
};
