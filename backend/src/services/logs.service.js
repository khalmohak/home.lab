// Log streaming — uniform shape for docker, systemd, files, and commands.
// Returns an object that quacks like a child_process: { stdout, stderr,
// on('exit', cb), kill() }. The controller pipes that into an SSE response.
import { spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getContainer, dockerModem, listContainers } from '../data/docker.repo.js';
import { listUnits } from '../data/systemd.repo.js';
import { HttpError } from '../lib/errors.js';
import { config } from '../config.js';

// FakeChild mimics enough of child_process for the SSE controller to be
// agnostic about whether we're streaming from dockerode or journalctl.
class FakeChild {
  constructor() {
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    this._listeners = [];
    this._exit = null;
  }
  on(event, cb) { if (event === 'exit') this._listeners.push(cb); }
  emitExit(code = 0) {
    if (this._exit != null) return;
    this._exit = code;
    for (const cb of this._listeners) cb(code);
  }
  kill() {
    try { this.stdout.end(); this.stderr.end(); } catch {}
    this.emitExit(143);
  }
}

// Docker frame demux: [stream_type(1) pad(3) length(4 BE)] [payload]
function demuxBuffer(buf, outStdout, outStderr) {
  let i = 0;
  while (i + 8 <= buf.length) {
    const type = buf[i];
    const len  = buf.readUInt32BE(i + 4);
    const end  = i + 8 + len;
    if (end > buf.length) break;
    const payload = buf.subarray(i + 8, end);
    if (type === 2) outStderr.write(payload);
    else            outStdout.write(payload);
    i = end;
  }
}

// Default file-log discoveries — pretty Linux/Pop!_OS-flavoured but harmless
// on other distros (paths just won't expand). Anything that exists at request
// time gets surfaced as a source.
const DEFAULT_LOG_GLOBS = [
  '/var/log/syslog',
  '/var/log/auth.log',
  '/var/log/kern.log',
  '/var/log/dpkg.log',
  '/var/log/nginx/access.log',
  '/var/log/nginx/error.log',
  '/var/log/postgresql/*.log',
];

// Single safe glob expander — only supports `*` against a directory's
// children (no `**`, no brace expansion). That's enough for the obvious log
// patterns and keeps the surface tiny.
async function expandGlob(pattern) {
  const HOST_ROOTFS = process.env.HOST_ROOTFS || '/host/rootfs';
  const real = (p) => HOST_ROOTFS + p;
  if (!pattern.includes('*')) {
    try { await fs.stat(real(pattern)); return [pattern]; } catch { return []; }
  }
  const dir = path.dirname(pattern);
  const baseGlob = path.basename(pattern);
  if (baseGlob.includes('*') === false) return [];
  const re = new RegExp('^' + baseGlob.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$');
  let entries;
  try { entries = await fs.readdir(real(dir)); } catch { return []; }
  const out = [];
  for (const name of entries) {
    if (re.test(name)) out.push(path.posix.join(dir, name));
  }
  return out;
}

export const logsService = {
  stream(kind, ref, { tail = 500, follow = true } = {}) {
    if (kind === 'docker') {
      const fake = new FakeChild();
      const container = getContainer(ref);
      container.logs(
        { follow, stdout: true, stderr: true, tail, timestamps: true },
        (err, result) => {
          if (err) {
            fake.stderr.write(`error: ${err.message}\n`);
            fake.emitExit(1);
            return;
          }
          if (Buffer.isBuffer(result)) {
            demuxBuffer(result, fake.stdout, fake.stderr);
            fake.stdout.end();
            fake.stderr.end();
            fake.emitExit(0);
            return;
          }
          dockerModem.demuxStream(result, fake.stdout, fake.stderr);
          result.on('end',   () => fake.emitExit(0));
          result.on('error', (e) => { fake.stderr.write(`stream error: ${e.message}\n`); fake.emitExit(1); });
          fake._stream = result;
        }
      );
      const origKill = fake.kill.bind(fake);
      fake.kill = () => { try { fake._stream?.destroy(); } catch {}  origKill(); };
      return fake;
    }
    if (kind === 'systemd') {
      const args = ['-u', ref, '-n', String(tail), '--no-pager', '-o', 'short-iso'];
      if (follow) args.push('-f');
      return spawn('journalctl', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    }
    if (kind === 'file') {
      // tail -F handles rotation. We tail against the bind-mounted host fs.
      const HOST_ROOTFS = process.env.HOST_ROOTFS || '/host/rootfs';
      const abs = HOST_ROOTFS + ref;
      const args = ['-n', String(tail)];
      if (follow) args.push('-F');
      args.push(abs);
      return spawn('tail', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    }
    if (kind === 'cmd') {
      // Custom command runs through bash -lc so users can chain pipes / use
      // PATH like a normal shell. The ref *is* the command — no separate
      // arg parsing. Caller is responsible for vetting it.
      return spawn('bash', ['-lc', ref], { stdio: ['ignore', 'pipe', 'pipe'] });
    }
    throw HttpError.badRequest(`unknown kind: ${kind}`);
  },

  // Enumerate every source the unified logs page can subscribe to. Sources
  // expose a stable `id` of form "<kind>:<ref>" so the SSE endpoint can
  // dispatch back to `stream()`.
  async listSources() {
    const [containers, units] = await Promise.all([
      listContainers().catch(() => []),
      listUnits({ kinds: ['service'], states: ['running', 'active'] }).catch(() => []),
    ]);

    const docker = containers
      .filter((c) => c.state === 'running')
      .map((c) => ({
        id:    `docker:${c.name}`,
        kind:  'docker',
        ref:   c.name,
        label: c.name,
        sub:   c.image,
      }));

    const systemd = (units || []).map((u) => ({
      id:    `systemd:${u.unit || u.name}`,
      kind:  'systemd',
      ref:   u.unit || u.name,
      label: u.unit || u.name,
      sub:   u.description || u.sub || '',
    }));

    // File globs from a hardcoded default list. Each expanded path becomes
    // its own source. (Could be promoted to a setting later.)
    const fileLists = await Promise.all(DEFAULT_LOG_GLOBS.map(expandGlob));
    const files = fileLists.flat().map((p) => ({
      id:    `file:${p}`,
      kind:  'file',
      ref:   p,
      label: p,
      sub:   'tail -F',
    }));

    return {
      sources: [...docker, ...systemd, ...files],
      counts: { docker: docker.length, systemd: systemd.length, file: files.length },
    };
  },
};
