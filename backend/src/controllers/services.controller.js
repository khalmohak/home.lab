import { servicesService } from '../services/services.service.js';
import { actionsService }  from '../services/actions.service.js';
import { logsService }     from '../services/logs.service.js';
import { configService }   from '../services/config.service.js';
import { parseServiceId }  from '../lib/parseId.js';
import { HttpError }       from '../lib/errors.js';

export const servicesController = {
  async list(_req, res) {
    res.json(await servicesService.list());
  },

  async get(req, res) {
    res.json(await servicesService.get(req.params.id));
  },

  patch(req, res) {
    const updated = servicesService.updateMeta(req.params.id, req.body || {});
    res.json(updated);
  },

  async runAction(req, res) {
    const { kind, ref } = parseServiceId(req.params.id);
    const action = String(req.body?.action || '').trim();
    if (!action) throw HttpError.badRequest('action required');
    res.json(await actionsService.run(kind, ref, action));
  },

  async getConfig(req, res) {
    const { kind, ref } = parseServiceId(req.params.id);
    res.json(await configService.read(kind, ref));
  },

  // SSE stream — the controller owns the response lifecycle here because we
  // need to write event frames directly.
  streamLogs(req, res) {
    const { kind, ref } = parseServiceId(req.params.id);
    const tail   = Math.min(2000, Math.max(50, Number(req.query.tail) || 500));
    const follow = req.query.follow !== '0';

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
      if (!line) return;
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
};
