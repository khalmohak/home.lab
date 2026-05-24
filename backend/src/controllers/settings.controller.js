import { settingsService } from '../services/settings.service.js';
import { HttpError }       from '../lib/errors.js';

export const settingsController = {
  list(_req, res) { res.json(settingsService.list()); },

  get(req, res)  { res.json(settingsService.get(req.params.key)); },

  upsert(req, res) {
    const value = req.body?.value;
    if (value === undefined) throw HttpError.badRequest('value required (use null to clear)');
    res.json(settingsService.upsert(req.params.key, value));
  },

  remove(req, res) {
    settingsService.remove(req.params.key);
    res.status(204).end();
  },
};
