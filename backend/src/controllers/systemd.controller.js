import { systemdService } from '../services/systemd-mgmt.service.js';
import { HttpError }      from '../lib/errors.js';

function splitList(v) {
  if (!v) return null;
  return String(v).split(',').map((s) => s.trim()).filter(Boolean);
}

export const systemdController = {
  // GET /systemd/units?kinds=service,timer&states=running,failed
  async listUnits(req, res) {
    const kinds  = splitList(req.query.kinds)  || ['service'];
    const states = splitList(req.query.states);
    res.json(await systemdService.browse({ kinds, states }));
  },

  // GET /systemd/units/:name
  async getUnit(req, res)   { res.json(await systemdService.detail(req.params.name)); },

  // POST /systemd/units/:name/actions {action}
  async unitAction(req, res) {
    const action = String(req.body?.action || '').trim();
    if (!action) throw HttpError.badRequest('action required');
    res.json(await systemdService.runAction(req.params.name, action));
  },

  // GET /systemd/units/:name/file
  async getUnitFile(req, res) {
    res.json(await systemdService.file(req.params.name));
  },

  // PUT /systemd/units/:name/file {content, restart?}
  async saveUnitFile(req, res) {
    const { content, restart } = req.body || {};
    res.json(await systemdService.saveFile(req.params.name, content, { restart: !!restart }));
  },

  async deleteUnitFile(req, res) {
    res.json(await systemdService.deleteFile(req.params.name));
  },

  // POST /systemd/units {name, ...spec, enable?, start?}
  async createUnit(req, res)  { res.status(201).json(await systemdService.createUnit(req.body || {})); },

  // POST /systemd/preview {name, ...spec} → just renders the file
  async preview(req, res)     { res.json(systemdService.preview(req.body || {})); },

  // GET /systemd/timers
  async listTimers(_req, res) { res.json(await systemdService.timers()); },

  // POST /systemd/daemon-reload
  async daemonReload(_req, res) { res.json(await systemdService.daemonReload()); },
};
