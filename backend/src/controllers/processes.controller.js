import { processesService } from '../services/processes.service.js';
import { HttpError } from '../lib/errors.js';

function parsePid(v) {
  const pid = Number(v);
  if (!Number.isInteger(pid) || pid <= 0) throw HttpError.badRequest('bad pid');
  return pid;
}

export const processesController = {
  async list(_req, res) {
    res.json(await processesService.list());
  },

  async get(req, res) {
    res.json(await processesService.detail(parsePid(req.params.pid)));
  },

  async openFiles(req, res) {
    const pid = parsePid(req.params.pid);
    const r = await processesService.openFiles(pid);
    res.json({ pid, ...r });
  },

  async connections(req, res) {
    const pid = parsePid(req.params.pid);
    res.json({ pid, entries: await processesService.connections(pid) });
  },

  async signal(req, res) {
    const sig = String(req.body?.signal || '').trim().toUpperCase();
    if (!sig) throw HttpError.badRequest('signal required');
    res.json(processesService.signal(parsePid(req.params.pid), sig));
  },
};
