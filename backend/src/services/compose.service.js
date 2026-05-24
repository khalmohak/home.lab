// Compose stack manager.
//
// Discovery walks a handful of well-known roots on the host filesystem (via
// the /host/rootfs bind mount) looking for compose files. Each discovered
// file gets a stable id and gets cross-referenced with running containers
// via the `com.docker.compose.project` label so the page can show "this
// stack has 3/3 services up" without parsing the YAML.
//
// Actions (up / down / pull / restart / config) shell out to `docker compose`
// installed inside this backend container. `-f` points at the path visible to
// us (under /host/rootfs/...) and `--project-directory` points at the host
// path so bind mounts inside the compose file resolve against the host root
// — that's what the docker daemon understands.
import { spawn } from 'node:child_process';
import { readdir, stat, readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { listContainersRaw } from '../data/docker.repo.js';
import { HttpError } from '../lib/errors.js';

const HOST_ROOTFS = process.env.HOST_ROOTFS || '/host/rootfs';
const COMPOSE_NAMES = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml'];

// Roots scanned for compose files. Each is the HOST path; we read via
// HOST_ROOTFS + path. Depth caps how far we descend.
const ROOTS = [
  { host: '/opt/stacks', depth: 2 },
  { host: '/opt/homelab', depth: 2 },
  { host: '/home/mohak', depth: 3 },
  { host: '/home/manu',  depth: 3 },
  { host: '/srv',        depth: 2 },
];

// Directories that explode the scan if we descend into them — never useful
// for compose discovery on a homelab.
const SKIP_DIR_NAMES = new Set([
  'node_modules', '.git', '.venv', 'venv', '__pycache__', 'dist', 'build',
  'target', '.cache', '.npm', '.yarn', '.pnpm-store', '.next', '.parcel-cache',
  'letsencrypt', 'data', '.config', '.local', '.docker', 'Workspace',
  // big bind-mounted dirs visible at /home/mohak from inside the container:
  'home-dashboard', // skip ourselves to avoid recursive scan
]);

function hostToVisible(hostPath) {
  // /opt/stacks/foo → /host/rootfs/opt/stacks/foo
  return path.join(HOST_ROOTFS, hostPath);
}

function visibleToHost(visiblePath) {
  if (visiblePath.startsWith(HOST_ROOTFS)) {
    return visiblePath.slice(HOST_ROOTFS.length) || '/';
  }
  return visiblePath;
}

function stackIdFromHostPath(hostPath) {
  // /opt/stacks/n8n-stack/docker-compose.yml → opt-stacks-n8n-stack
  const dir = path.dirname(hostPath);
  return dir.replace(/^\/+/, '').replace(/[^a-zA-Z0-9_-]+/g, '-');
}

// Walk one root up to `maxDepth` levels, collecting compose files.
async function walkRoot(hostRoot, maxDepth) {
  const found = [];
  async function visit(hostDir, depth) {
    let entries;
    try { entries = await readdir(hostToVisible(hostDir), { withFileTypes: true }); }
    catch { return; }
    // Compose file at this level?
    for (const name of COMPOSE_NAMES) {
      if (entries.find((e) => e.isFile() && e.name === name)) {
        found.push(path.join(hostDir, name));
        break; // one compose file per dir is enough
      }
    }
    if (depth >= maxDepth) return;
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (e.name.startsWith('.')) continue;
      if (SKIP_DIR_NAMES.has(e.name)) continue;
      await visit(path.join(hostDir, e.name), depth + 1);
    }
  }
  await visit(hostRoot, 0);
  return found;
}

async function discover() {
  const all = [];
  for (const r of ROOTS) {
    const files = await walkRoot(r.host, r.depth);
    for (const f of files) all.push(f);
  }
  // dedupe (a path could be reachable via two roots in theory)
  return Array.from(new Set(all));
}

// Use `com.docker.compose.project.config_files` label on a running container
// to associate it with a compose file. This is the most reliable mapping —
// compose itself writes it. Falls back to the project name otherwise.
async function indexRunningStacks() {
  const containers = await listContainersRaw();
  const byConfigFile = new Map(); // hostPath -> [container]
  const byProject    = new Map(); // projectName -> [container]
  for (const c of containers) {
    const labels = c.Labels || {};
    const project = labels['com.docker.compose.project'];
    const cfg = labels['com.docker.compose.project.config_files'];
    if (cfg) {
      for (const file of cfg.split(',')) {
        if (!byConfigFile.has(file)) byConfigFile.set(file, []);
        byConfigFile.get(file).push(c);
      }
    } else if (project) {
      if (!byProject.has(project)) byProject.set(project, []);
      byProject.get(project).push(c);
    }
  }
  return { byConfigFile, byProject };
}

function shapeServiceFromContainer(c) {
  const labels = c.Labels || {};
  return {
    name: labels['com.docker.compose.service'] || (c.Names?.[0] || '').replace(/^\//, ''),
    container: (c.Names?.[0] || '').replace(/^\//, ''),
    state: c.State,
    status: c.Status,
    image: c.Image,
  };
}

export const composeService = {
  async listStacks() {
    const [files, running] = await Promise.all([discover(), indexRunningStacks()]);
    const stacks = files.map((hostFile) => {
      const id = stackIdFromHostPath(hostFile);
      const dir = path.dirname(hostFile);
      const stackName = path.basename(dir);
      const matchingContainers =
        running.byConfigFile.get(hostFile) ||
        running.byProject.get(stackName) ||
        [];
      return {
        id,
        name: stackName,
        hostPath: hostFile,
        visiblePath: hostToVisible(hostFile),
        dir,
        running: matchingContainers.length > 0,
        serviceCount: matchingContainers.length,
        services: matchingContainers.map(shapeServiceFromContainer),
      };
    });
    // running stacks first, then alphabetical by name
    stacks.sort((a, b) => {
      if (a.running !== b.running) return a.running ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return stacks;
  },

  async getStack(id) {
    const all = await this.listStacks();
    const s = all.find((x) => x.id === id);
    if (!s) throw HttpError.notFound(`stack ${id} not found`);
    return s;
  },

  async readFile(id) {
    const s = await this.getStack(id);
    const text = await readFile(s.visiblePath, 'utf8').catch((e) => {
      throw HttpError.upstream(`read compose file: ${e.message}`);
    });
    return { ...s, content: text };
  },

  async writeFile(id, content) {
    if (typeof content !== 'string') throw HttpError.badRequest('content must be a string');
    const s = await this.getStack(id);
    // Validate first so we don't write garbage.
    const validation = await this.validateContent(s, content);
    if (!validation.ok) {
      throw new HttpError(422, validation.error || 'compose validation failed', { code: 'invalid_compose' });
    }
    await writeFile(s.visiblePath, content, 'utf8').catch((e) => {
      throw HttpError.upstream(`write compose file: ${e.message}`);
    });
    return { ok: true };
  },

  // `docker compose ... config` against the content the user typed (without
  // overwriting the file). We stream the content via stdin using `-f -`.
  async validateContent(stack, content) {
    return runComposeCapture(
      ['-f', '-', '--project-directory', stack.dir, 'config', '--quiet'],
      { stdin: content, timeoutMs: 15000 },
    ).then((r) => ({
      ok: r.code === 0,
      error: r.code === 0 ? null : (r.stderr || r.stdout || '').trim(),
    }));
  },

  // Validate the on-disk file.
  async validate(id) {
    const s = await this.getStack(id);
    const r = await runComposeCapture(
      ['-f', s.visiblePath, '--project-directory', s.dir, 'config', '--quiet'],
      { timeoutMs: 15000 },
    );
    return {
      ok: r.code === 0,
      error: r.code === 0 ? null : (r.stderr || r.stdout || '').trim(),
    };
  },

  // Run an action. Long-running ones (up, pull, recreate) stream output back
  // via the returned child handle; the controller pipes it into SSE.
  // Returns { child } for streaming actions, or { result: {code, stdout, stderr} } for sync.
  async runAction(id, action) {
    const s = await this.getStack(id);
    const base = ['-f', s.visiblePath, '--project-directory', s.dir];
    const cmd = composeArgsFor(action, base);
    if (!cmd) throw HttpError.badRequest(`unknown action: ${action}`);
    return spawnCompose(cmd);
  },

  // Action that we capture (not stream) — used by API consumers that just
  // want a result, not a log stream.
  async runActionCapture(id, action, { timeoutMs = 60000 } = {}) {
    const s = await this.getStack(id);
    const base = ['-f', s.visiblePath, '--project-directory', s.dir];
    const cmd = composeArgsFor(action, base);
    if (!cmd) throw HttpError.badRequest(`unknown action: ${action}`);
    return runComposeCapture(cmd, { timeoutMs });
  },
};

function composeArgsFor(action, base) {
  switch (action) {
    case 'up':       return [...base, 'up', '-d'];
    case 'down':     return [...base, 'down'];
    case 'pull':     return [...base, 'pull'];
    case 'restart':  return [...base, 'restart'];
    case 'recreate': return [...base, 'up', '-d', '--force-recreate'];
    case 'stop':     return [...base, 'stop'];
    case 'start':    return [...base, 'start'];
    case 'build':    return [...base, 'build'];
    case 'config':   return [...base, 'config'];
    default:         return null;
  }
}

function spawnCompose(args) {
  return spawn('docker', ['compose', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
}

function runComposeCapture(args, { stdin, timeoutMs = 30000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn('docker', ['compose', ...args], {
      stdio: [stdin != null ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { err += d.toString('utf8'); });
    const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(t);
      resolve({ code: code ?? 1, stdout: out, stderr: err });
    });
    child.on('error', (e) => {
      clearTimeout(t);
      resolve({ code: 1, stdout: out, stderr: (err + '\n' + e.message).trim() });
    });
    if (stdin != null) {
      child.stdin.write(stdin);
      child.stdin.end();
    }
  });
}

// Exported for tests/debug — not used by routes directly.
export { hostToVisible, visibleToHost, stackIdFromHostPath };
