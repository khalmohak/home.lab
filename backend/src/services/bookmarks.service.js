import { bookmarksRepo } from '../data/bookmarks.repo.js';
import { HttpError } from '../lib/errors.js';

const ALLOWED_KINDS = new Set(['url', 'path', 'command', 'note']);

function validate(fields, { partial = false } = {}) {
  if (!partial) {
    if (!fields.title)  throw HttpError.badRequest('title required');
    if (!fields.value)  throw HttpError.badRequest('value required');
  }
  if (fields.kind != null && !ALLOWED_KINDS.has(fields.kind)) {
    throw HttpError.badRequest(`kind must be one of: ${[...ALLOWED_KINDS].join(', ')}`);
  }
}

export const bookmarksService = {
  list: () => bookmarksRepo.list(),

  get: (id) => {
    const b = bookmarksRepo.get(id);
    if (!b) throw HttpError.notFound(`bookmark ${id} not found`);
    return b;
  },

  create(fields) {
    validate(fields);
    return bookmarksRepo.insert(fields);
  },

  update(id, fields) {
    if (!bookmarksRepo.get(id)) throw HttpError.notFound(`bookmark ${id} not found`);
    validate(fields, { partial: true });
    return bookmarksRepo.update(id, fields);
  },

  remove(id) {
    if (!bookmarksRepo.get(id)) throw HttpError.notFound(`bookmark ${id} not found`);
    bookmarksRepo.remove(id);
  },
};
