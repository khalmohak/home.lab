import { hostsService } from '../services/hosts.service.js';

export const hostsController = {
  list(_req, res) {
    res.json(hostsService.list());
  },
  get(req, res) {
    res.json(hostsService.get(req.params.id));
  },
  create(req, res) {
    const host = hostsService.create(req.body || {});
    res.status(201).json(host);
  },
  patch(req, res) {
    res.json(hostsService.update(req.params.id, req.body || {}));
  },
  remove(req, res) {
    hostsService.remove(req.params.id);
    res.status(204).end();
  },
};
