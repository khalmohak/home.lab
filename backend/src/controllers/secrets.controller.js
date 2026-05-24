import { secretsService } from '../services/secrets.service.js';

export const secretsController = {
  list:   (_req, res) => res.json(secretsService.list()),
  get:    (req,  res) => res.json(secretsService.get(Number(req.params.id))),
  create: (req,  res) => res.status(201).json(secretsService.create(req.body || {})),
  patch:  (req,  res) => res.json(secretsService.update(Number(req.params.id), req.body || {})),
  remove: (req,  res) => { secretsService.remove(Number(req.params.id)); res.status(204).end(); },
};
