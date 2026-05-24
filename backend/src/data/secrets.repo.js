// Secrets repository — small password/key/token vault.
import { db } from './db.js';

const stmts = {
  list:   db.prepare(`
    SELECT id, name, value, category, notes, tags_json, created_at, updated_at
    FROM secrets
    ORDER BY name ASC
  `),
  get:    db.prepare(`SELECT * FROM secrets WHERE id = ?`),
  getByName: db.prepare(`SELECT * FROM secrets WHERE name = ?`),
  insert: db.prepare(`
    INSERT INTO secrets (name, value, category, notes, tags_json)
    VALUES (@name, @value, @category, @notes, @tags_json)
  `),
  update: db.prepare(`
    UPDATE secrets SET
      name       = COALESCE(@name, name),
      value      = COALESCE(@value, value),
      category   = @category,
      notes      = @notes,
      tags_json  = @tags_json,
      updated_at = strftime('%s','now')
    WHERE id = @id
  `),
  remove: db.prepare('DELETE FROM secrets WHERE id = ?'),
};

function normalize(fields) {
  return {
    name:      fields.name,
    value:     fields.value,
    category:  fields.category ?? null,
    notes:     fields.notes ?? null,
    tags_json: fields.tags ? JSON.stringify(fields.tags) : (fields.tags_json ?? null),
  };
}

export const secretsRepo = {
  list: () => stmts.list.all(),
  get:  (id) => stmts.get.get(id),
  getByName: (name) => stmts.getByName.get(name),
  insert: (fields) => {
    const info = stmts.insert.run(normalize(fields));
    return stmts.get.get(info.lastInsertRowid);
  },
  update: (id, fields) => {
    stmts.update.run({ id, ...normalize(fields) });
    return stmts.get.get(id);
  },
  remove: (id) => { stmts.remove.run(id); },
};
