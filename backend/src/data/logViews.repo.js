// Saved log views — named bundles of sources + filter + level for the
// unified logs page.
import { db } from './db.js';

const stmts = {
  list: db.prepare(
    'SELECT id, name, sources_json, filter_re, levels_json, description, sort_order, created_at, updated_at ' +
    'FROM log_views ORDER BY sort_order, updated_at DESC'
  ),
  get: db.prepare(
    'SELECT id, name, sources_json, filter_re, levels_json, description, sort_order, created_at, updated_at ' +
    'FROM log_views WHERE id = ?'
  ),
  insert: db.prepare(`
    INSERT INTO log_views (name, sources_json, filter_re, levels_json, description, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `),
  update: db.prepare(`
    UPDATE log_views
    SET name         = COALESCE(?, name),
        sources_json = COALESCE(?, sources_json),
        filter_re    = COALESCE(?, filter_re),
        levels_json  = COALESCE(?, levels_json),
        description  = COALESCE(?, description),
        sort_order   = COALESCE(?, sort_order),
        updated_at   = strftime('%s','now')
    WHERE id = ?
  `),
  remove: db.prepare('DELETE FROM log_views WHERE id = ?'),
};

function shape(row) {
  if (!row) return null;
  return {
    id:          row.id,
    name:        row.name,
    sources:     JSON.parse(row.sources_json || '[]'),
    filter:      row.filter_re || '',
    levels:      JSON.parse(row.levels_json || '[]'),
    description: row.description,
    sortOrder:   row.sort_order,
    createdAt:   row.created_at,
    updatedAt:   row.updated_at,
  };
}

export const logViewsRepo = {
  list: () => stmts.list.all().map(shape),
  get:  (id) => shape(stmts.get.get(id)),

  insert: ({ name, sources = [], filter = '', levels = [], description = null, sortOrder = 0 }) => {
    const info = stmts.insert.run(
      name,
      JSON.stringify(sources),
      filter || null,
      JSON.stringify(levels),
      description,
      sortOrder,
    );
    return shape(stmts.get.get(info.lastInsertRowid));
  },

  update: (id, { name = null, sources = null, filter = null, levels = null, description = null, sortOrder = null }) => {
    stmts.update.run(
      name,
      sources != null ? JSON.stringify(sources) : null,
      filter,
      levels  != null ? JSON.stringify(levels)  : null,
      description,
      sortOrder,
      id,
    );
    return shape(stmts.get.get(id));
  },

  remove: (id) => stmts.remove.run(id),
};
