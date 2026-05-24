import { systemService } from '../services/system.service.js';
import { HttpError } from '../lib/errors.js';

export const systemController = {
  async get(_req, res) {
    res.json(await systemService.snapshot());
  },
  async diskDetail(req, res) {
    const mount = req.query.mount;
    const sub   = req.query.path || '/';
    if (!mount || typeof mount !== 'string') {
      throw HttpError.badRequest('mount required');
    }
    res.json(await systemService.diskDetail(mount, sub));
  },
};
