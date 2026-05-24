import { bookmarksService } from '../services/bookmarks.service.js';

export const bookmarksController = {
  list:   (_req, res) => res.json(bookmarksService.list()),
  get:    (req,  res) => res.json(bookmarksService.get(Number(req.params.id))),
  create: (req,  res) => res.status(201).json(bookmarksService.create(req.body || {})),
  patch:  (req,  res) => res.json(bookmarksService.update(Number(req.params.id), req.body || {})),
  remove: (req,  res) => { bookmarksService.remove(Number(req.params.id)); res.status(204).end(); },
};
