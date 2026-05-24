import { storageService } from '../services/storage.service.js';
import { HttpError } from '../lib/errors.js';

export const storageController = {
  async listVolumes(_req, res) {
    res.json(await storageService.listVolumes());
  },

  async inspectVolume(req, res) {
    res.json(await storageService.inspectVolume(String(req.params.name)));
  },

  async removeVolume(req, res) {
    const force = String(req.query.force || '0') === '1';
    res.json(await storageService.removeVolume(String(req.params.name), { force }));
  },

  async pruneVolumes(_req, res) {
    res.json(await storageService.pruneVolumes());
  },
};
