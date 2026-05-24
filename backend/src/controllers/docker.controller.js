// Docker manager controller. Thin — every endpoint just calls into
// dockerService or composeService and shapes the response.
import { dockerService }  from '../services/docker.service.js';
import { composeService } from '../services/compose.service.js';
import { HttpError }      from '../lib/errors.js';

export const dockerController = {
  // Summary tiles for the page header.
  async summary(_req, res) {
    res.json(await dockerService.summary());
  },

  // Containers ────────────────────────────────────────────────────────────
  async listContainers(req, res) {
    const withStats = req.query.stats === '1';
    res.json(await dockerService.listContainers({ withStats }));
  },

  async getContainer(req, res) {
    res.json(await dockerService.getContainer(req.params.id));
  },

  async runContainerAction(req, res) {
    const action = String(req.body?.action || '').trim();
    if (!action) throw HttpError.badRequest('action required');
    res.json(await dockerService.runContainerAction(req.params.id, action));
  },

  // Images ────────────────────────────────────────────────────────────────
  async listImages(_req, res) {
    res.json(await dockerService.listImages());
  },

  async removeImage(req, res) {
    const force = req.query.force === '1';
    res.json(await dockerService.removeImage(req.params.id, { force }));
  },

  async previewImagePrune(req, res) {
    const dangling = req.query.dangling !== '0';
    res.json(await dockerService.previewImagePrune({ dangling }));
  },

  async pruneImages(req, res) {
    const dangling = req.body?.dangling !== false;
    res.json(await dockerService.pruneImages({ dangling }));
  },

  // Volumes ───────────────────────────────────────────────────────────────
  async listVolumes(_req, res) {
    res.json(await dockerService.listVolumes());
  },

  async removeVolume(req, res) {
    const force = req.query.force === '1';
    res.json(await dockerService.removeVolume(req.params.name, { force }));
  },

  async pruneVolumes(_req, res) {
    res.json(await dockerService.pruneVolumes());
  },

  // Networks ──────────────────────────────────────────────────────────────
  async listNetworks(_req, res) {
    res.json(await dockerService.listNetworks());
  },

  async pruneNetworks(_req, res) {
    res.json(await dockerService.pruneNetworks());
  },

  // Compose stacks ────────────────────────────────────────────────────────
  async listStacks(_req, res) {
    res.json(await composeService.listStacks());
  },

  async getStack(req, res) {
    res.json(await composeService.getStack(req.params.id));
  },

  async getStackFile(req, res) {
    res.json(await composeService.readFile(req.params.id));
  },

  async putStackFile(req, res) {
    const content = req.body?.content;
    res.json(await composeService.writeFile(req.params.id, content));
  },

  async validateStack(req, res) {
    if (req.body && typeof req.body.content === 'string') {
      const stack = await composeService.getStack(req.params.id);
      res.json(await composeService.validateContent(stack, req.body.content));
    } else {
      res.json(await composeService.validate(req.params.id));
    }
  },

  // Stream stack action output (up/down/pull/recreate). SSE.
  async streamStackAction(req, res) {
    const action = String(req.body?.action || req.query.action || '').trim();
    if (!action) throw HttpError.badRequest('action required');

    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    let child;
    try { child = await composeService.runAction(req.params.id, action); }
    catch (err) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`);
      return res.end();
    }

    const send = (stream, line) => {
      if (!line) return;
      res.write(`event: ${stream}\ndata: ${JSON.stringify(line)}\n\n`);
    };
    let buf = '';
    const onData = (stream) => (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const l of lines) send(stream, l);
    };
    child.stdout.on('data', onData('stdout'));
    child.stderr.on('data', onData('stderr'));
    child.on('exit', (code) => {
      if (buf) send('stdout', buf);
      res.write(`event: end\ndata: ${JSON.stringify({ code })}\n\n`);
      res.end();
    });

    const hb = setInterval(() => res.write(': hb\n\n'), 15000);
    req.on('close', () => {
      clearInterval(hb);
      try { child.kill('SIGTERM'); } catch {}
    });
  },

  // Sync action (capture, return result). Used for short actions where the
  // client just wants a yes/no, not a log stream.
  async runStackAction(req, res) {
    const action = String(req.body?.action || '').trim();
    if (!action) throw HttpError.badRequest('action required');
    const result = await composeService.runActionCapture(req.params.id, action);
    if (result.code !== 0) {
      throw new HttpError(502, (result.stderr || result.stdout || '').trim() || `compose ${action} failed`);
    }
    res.json({ ok: true, stdout: result.stdout, stderr: result.stderr });
  },
};
