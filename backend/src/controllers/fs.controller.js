import { createReadStream } from 'node:fs';
import { stat as fsStat } from 'node:fs/promises';
import path from 'node:path';
import { fsService } from '../services/fs.service.js';
import { HttpError } from '../lib/errors.js';
import { config } from '../config.js';

const STATIC_BASES = {
  host: config.hostRootfs,
  data: config.dataDir,
};

function inside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export const fsController = {
  async listRoots(_req, res) {
    res.json(await fsService.listRoots());
  },

  async listEntries(req, res) {
    const root = String(req.query.root || 'host');
    const p    = String(req.query.path || '/');
    res.json(await fsService.list(root, p));
  },

  async readFile(req, res) {
    const root = String(req.query.root || 'host');
    const p    = String(req.query.path || '');
    if (!p) throw HttpError.badRequest('path required');
    res.json(await fsService.read(root, p));
  },

  async writeFile(req, res) {
    const root    = String(req.body?.root || '');
    const p       = String(req.body?.path || '');
    const content = String(req.body?.content ?? '');
    if (!root) throw HttpError.badRequest('root required');
    res.json(await fsService.write(root, p, content));
  },

  async mkdir(req, res) {
    const root = String(req.body?.root || '');
    const p    = String(req.body?.path || '');
    if (!root) throw HttpError.badRequest('root required');
    res.json(await fsService.mkdir(root, p));
  },

  async remove(req, res) {
    const root      = String(req.query.root || req.body?.root || '');
    const p         = String(req.query.path || req.body?.path || '');
    const recursive = String(req.query.recursive || req.body?.recursive || '0') === '1';
    if (!root) throw HttpError.badRequest('root required');
    res.json(await fsService.remove(root, p, { recursive }));
  },

  async rename(req, res) {
    const root = String(req.body?.root || '');
    const from = String(req.body?.from || '');
    const to   = String(req.body?.to || '');
    if (!root) throw HttpError.badRequest('root required');
    res.json(await fsService.rename(root, from, to));
  },

  // Streams the raw file bytes for download. Works for any file size + binary,
  // and bypasses the 2MB preview cap.
  async download(req, res) {
    const root = String(req.query.root || '');
    const p    = String(req.query.path || '');
    if (!p) throw HttpError.badRequest('path required');
    const base = STATIC_BASES[root];
    if (!base) {
      // Container roots aren't streamable from node directly — fall back to
      // the JSON read which already handles them through docker exec.
      const file = await fsService.read(root, p);
      const name = path.basename(p);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/"/g, '')}"`);
      return res.end(Buffer.from(file.content || '', 'utf8'));
    }
    const abs = path.resolve(base, '.' + (p.startsWith('/') ? p : '/' + p));
    if (!inside(abs, base) && abs !== base) throw HttpError.badRequest('path traversal');
    const s = await fsStat(abs).catch((e) => {
      if (e.code === 'ENOENT') throw HttpError.notFound(`file not found: ${p}`);
      throw e;
    });
    if (!s.isFile()) throw HttpError.badRequest('not a file');
    const name = path.basename(p);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(s.size));
    res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/"/g, '')}"`);
    createReadStream(abs).pipe(res);
  },

  // Single-file streaming upload. The client passes the destination directory
  // in the query string and PUTs the raw file bytes; we hang `?name=` off the
  // url and write into <dir>/<name>. Avoids pulling in a multipart parser dep.
  async upload(req, res) {
    const root = String(req.query.root || '');
    const dir  = String(req.query.path || '/');
    const name = String(req.query.name || '').trim();
    if (!root) throw HttpError.badRequest('root required');
    if (!name) throw HttpError.badRequest('name (query) required');
    if (name.includes('/') || name === '.' || name === '..') throw HttpError.badRequest('bad name');
    const target = (dir === '/' ? '' : dir.replace(/\/$/, '')) + '/' + name;
    res.json(await fsService.writeStream(root, target, req));
  },
};
