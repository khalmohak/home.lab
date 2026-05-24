import { secretsRepo } from '../data/secrets.repo.js';
import { HttpError } from '../lib/errors.js';

// Hydrate a row for API responses (parses tags_json, drops it from output).
function shape(row) {
  if (!row) return null;
  const { tags_json, ...rest } = row;
  return { ...rest, tags: tags_json ? JSON.parse(tags_json) : [] };
}

export const secretsService = {
  list: () => secretsRepo.list().map(shape),

  get: (id) => {
    const s = secretsRepo.get(id);
    if (!s) throw HttpError.notFound(`secret ${id} not found`);
    return shape(s);
  },

  create(fields) {
    if (!fields.name)  throw HttpError.badRequest('name required');
    if (!fields.value) throw HttpError.badRequest('value required');
    if (secretsRepo.getByName(fields.name)) {
      throw HttpError.conflict(`secret "${fields.name}" already exists`);
    }
    return shape(secretsRepo.insert(fields));
  },

  update(id, fields) {
    if (!secretsRepo.get(id)) throw HttpError.notFound(`secret ${id} not found`);
    if (fields.name) {
      const other = secretsRepo.getByName(fields.name);
      if (other && other.id !== Number(id)) {
        throw HttpError.conflict(`another secret already uses "${fields.name}"`);
      }
    }
    return shape(secretsRepo.update(id, fields));
  },

  remove(id) {
    if (!secretsRepo.get(id)) throw HttpError.notFound(`secret ${id} not found`);
    secretsRepo.remove(id);
  },
};
