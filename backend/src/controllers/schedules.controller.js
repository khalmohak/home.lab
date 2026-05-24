import { schedulesService } from '../services/schedules.service.js';
import { HttpError } from '../lib/errors.js';

export const schedulesController = {
  async list(_req, res) { res.json(await schedulesService.list()); },

  preview(req, res) {
    const expression = req.query.expression || req.body?.expression;
    const count = req.query.count ?? req.body?.count;
    if (!expression) throw HttpError.badRequest('expression required');
    res.json(schedulesService.preview({ expression, count }));
  },

  // Create a new dashboard-managed drop-in (/etc/cron.d/homelab-<slug>).
  async create(req, res) {
    res.status(201).json(await schedulesService.create(req.body || {}));
  },

  // Edit any single entry by id (source#lineNo).
  async updateEntry(req, res) {
    const id = decodeURIComponent(req.params.id);
    res.json(await schedulesService.updateEntry(id, req.body || {}));
  },

  async removeEntry(req, res) {
    const id = decodeURIComponent(req.params.id);
    const expectedRaw = req.body?.expectedRaw || undefined;
    res.json(await schedulesService.removeEntry(id, { expectedRaw }));
  },

  // Delete a whole homelab-managed file (distinct from removing one entry).
  async removeOwnedFile(req, res) {
    res.json(await schedulesService.removeOwnedDropIn(req.params.name));
  },
};
