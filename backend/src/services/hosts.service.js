// Hosts service — thin business layer around the repo. Validates input.
import { hostsRepo } from '../data/hosts.repo.js';
import { HttpError } from '../lib/errors.js';

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export const hostsService = {
  list() { return hostsRepo.list(); },

  get(id) {
    const host = hostsRepo.get(id);
    if (!host) throw HttpError.notFound(`host ${id} not found`);
    return host;
  },

  create({ id, label, base, match, sort_order }) {
    if (!id    || !ID_RE.test(id))   throw HttpError.badRequest('invalid id (a-z, 0-9, _, -)');
    if (!label) throw HttpError.badRequest('label required');
    if (!base)  throw HttpError.badRequest('base required');
    if (hostsRepo.get(id)) throw HttpError.conflict(`host ${id} already exists`);
    return hostsRepo.insert({ id, label, base, match: match ?? null, sort_order: sort_order ?? 99 });
  },

  update(id, patch) {
    if (!hostsRepo.get(id)) throw HttpError.notFound(`host ${id} not found`);
    return hostsRepo.update(id, patch || {});
  },

  remove(id) {
    if (!hostsRepo.get(id)) throw HttpError.notFound(`host ${id} not found`);
    hostsRepo.remove(id);
  },
};
