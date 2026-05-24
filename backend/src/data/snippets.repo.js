// Saved-query snippets for the Postgres query runner.
import { db } from './db.js';

const stmts = {
  list:   db.prepare('SELECT id, name, sql, db, created_at, updated_at FROM pg_snippets ORDER BY updated_at DESC'),
  get:    db.prepare('SELECT id, name, sql, db, created_at, updated_at FROM pg_snippets WHERE id = ?'),
  insert: db.prepare(`INSERT INTO pg_snippets (name, sql, db) VALUES (?, ?, ?)`),
  update: db.prepare(`
    UPDATE pg_snippets
    SET name = COALESCE(?, name),
        sql  = COALESCE(?, sql),
        db   = COALESCE(?, db),
        updated_at = strftime('%s','now')
    WHERE id = ?
  `),
  remove: db.prepare('DELETE FROM pg_snippets WHERE id = ?'),
};

export const snippetsRepo = {
  list: () => stmts.list.all(),
  get:  (id) => stmts.get.get(id),
  insert: ({ name, sql, db = null }) => {
    const info = stmts.insert.run(name, sql, db);
    return stmts.get.get(info.lastInsertRowid);
  },
  update: (id, { name = null, sql = null, db = null }) => {
    stmts.update.run(name, sql, db, id);
    return stmts.get.get(id);
  },
  remove: (id) => stmts.remove.run(id),
};
