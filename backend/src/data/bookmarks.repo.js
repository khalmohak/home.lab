// Bookmarks repository — quick-launch tiles shown on the overview page.
import { db } from './db.js';

const stmts = {
  list:   db.prepare(`
    SELECT id, title, kind, value, description, icon, color, sort_order, created_at, updated_at
    FROM bookmarks
    ORDER BY sort_order ASC, id ASC
  `),
  get:    db.prepare(`SELECT * FROM bookmarks WHERE id = ?`),
  insert: db.prepare(`
    INSERT INTO bookmarks (title, kind, value, description, icon, color, sort_order)
    VALUES (@title, @kind, @value, @description, @icon, @color, @sort_order)
  `),
  update: db.prepare(`
    UPDATE bookmarks SET
      title       = COALESCE(@title, title),
      kind        = COALESCE(@kind, kind),
      value       = COALESCE(@value, value),
      description = @description,
      icon        = @icon,
      color       = @color,
      sort_order  = COALESCE(@sort_order, sort_order),
      updated_at  = strftime('%s','now')
    WHERE id = @id
  `),
  remove: db.prepare('DELETE FROM bookmarks WHERE id = ?'),
  maxOrder: db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS n FROM bookmarks'),
};

function normalize(fields) {
  return {
    title:       fields.title,
    kind:        fields.kind || 'url',
    value:       fields.value,
    description: fields.description ?? null,
    icon:        fields.icon ?? null,
    color:       fields.color ?? null,
    sort_order:  fields.sort_order ?? null,
  };
}

export const bookmarksRepo = {
  list: () => stmts.list.all(),
  get:  (id) => stmts.get.get(id),
  insert: (fields) => {
    const n = normalize(fields);
    if (n.sort_order == null) n.sort_order = (stmts.maxOrder.get().n || 0) + 1;
    const info = stmts.insert.run(n);
    return stmts.get.get(info.lastInsertRowid);
  },
  update: (id, fields) => {
    stmts.update.run({ id, ...normalize(fields) });
    return stmts.get.get(id);
  },
  remove: (id) => { stmts.remove.run(id); },
};
