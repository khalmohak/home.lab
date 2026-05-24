// Hosts repository — wraps the `hosts` table. Returns plain JS objects.
import { db } from './db.js';

const stmts = {
  list:   db.prepare('SELECT id, label, base, match_re AS match FROM hosts ORDER BY sort_order, label'),
  get:    db.prepare('SELECT id, label, base, match_re AS match FROM hosts WHERE id = ?'),
  insert: db.prepare('INSERT INTO hosts (id, label, base, match_re, sort_order) VALUES (?, ?, ?, ?, ?)'),
  update: db.prepare(`
    UPDATE hosts SET label = COALESCE(?, label),
                     base = COALESCE(?, base),
                     match_re = COALESCE(?, match_re),
                     sort_order = COALESCE(?, sort_order)
    WHERE id = ?
  `),
  remove: db.prepare('DELETE FROM hosts WHERE id = ?'),
};

export const hostsRepo = {
  list: () => stmts.list.all(),
  get:  (id) => stmts.get.get(id),
  insert: ({ id, label, base, match = null, sort_order = 99 }) => {
    stmts.insert.run(id, label, base, match, sort_order);
    return stmts.get.get(id);
  },
  update: (id, { label = null, base = null, match = null, sort_order = null }) => {
    stmts.update.run(label, base, match, sort_order, id);
    return stmts.get.get(id);
  },
  remove: (id) => stmts.remove.run(id),
};
