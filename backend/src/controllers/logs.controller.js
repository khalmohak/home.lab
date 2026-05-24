import { logsService } from '../services/logs.service.js';
import { logViewsRepo } from '../data/logViews.repo.js';
import { HttpError } from '../lib/errors.js';

const ALLOWED_KINDS = new Set(['docker', 'systemd', 'file', 'cmd']);

export const logsController = {
  async sources(_req, res) {
    res.json(await logsService.listSources());
  },

  // SSE — opens any source by (kind, ref). The frontend assembles the URL
  // from /logs/sources output (or by typing a custom command).
  stream(req, res) {
    const kind = String(req.query.kind || '');
    const ref  = String(req.query.ref  || '');
    const tail = Math.min(2000, Math.max(50, Number(req.query.tail) || 500));
    const follow = req.query.follow !== '0';

    if (!ALLOWED_KINDS.has(kind)) {
      res.status(400).json({ error: `unknown kind: ${kind}` });
      return;
    }
    if (!ref) {
      res.status(400).json({ error: 'ref required' });
      return;
    }

    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    let child;
    try { child = logsService.stream(kind, ref, { tail, follow }); }
    catch (err) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`);
      return res.end();
    }

    const sendLine = (stream, line) => {
      if (line == null) return;
      res.write(`event: ${stream}\ndata: ${JSON.stringify(line)}\n\n`);
    };
    let buf = '';
    const onData = (stream) => (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const l of lines) sendLine(stream, l);
    };
    child.stdout.on('data', onData('stdout'));
    child.stderr.on('data', onData('stderr'));
    child.on('exit', (code) => {
      if (buf) sendLine('stdout', buf);
      res.write(`event: end\ndata: ${JSON.stringify({ code })}\n\n`);
      res.end();
    });

    const hb = setInterval(() => res.write(': hb\n\n'), 15000);
    req.on('close', () => {
      clearInterval(hb);
      try { child.kill('SIGTERM'); } catch {}
    });
  },

  // ─── saved views ────────────────────────────────────────────────────────
  listViews(_req, res) {
    res.json(logViewsRepo.list());
  },

  createView(req, res) {
    const { name, sources, filter, levels, description, sortOrder } = req.body || {};
    if (!name) throw HttpError.badRequest('name required');
    if (!Array.isArray(sources) || sources.length === 0) {
      throw HttpError.badRequest('sources (non-empty array) required');
    }
    res.json(logViewsRepo.insert({ name, sources, filter, levels, description, sortOrder }));
  },

  updateView(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw HttpError.badRequest('bad id');
    const v = logViewsRepo.update(id, req.body || {});
    if (!v) throw HttpError.notFound(`view ${id} not found`);
    res.json(v);
  },

  deleteView(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw HttpError.badRequest('bad id');
    logViewsRepo.remove(id);
    res.json({ id, removed: true });
  },
};
