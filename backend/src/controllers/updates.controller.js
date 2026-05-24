import { updatesService } from '../services/updates.service.js';
import { HttpError } from '../lib/errors.js';

export const updatesController = {
  async overview(_req, res) {
    res.json(await updatesService.overview());
  },

  async pullImage(req, res) {
    const name = String(req.params.name || '').trim();
    if (!name) throw HttpError.badRequest('container name required');
    res.json(await updatesService.pullContainerImage(name));
  },

  async restart(req, res) {
    const name = String(req.params.name || '').trim();
    if (!name) throw HttpError.badRequest('container name required');
    res.json(await updatesService.restartByName(name));
  },
};
