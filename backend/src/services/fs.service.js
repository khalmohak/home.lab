// Filesystem abstraction with pluggable roots:
//   host             → /host/rootfs (read-write since the storage page wants
//                                    to create/rename/delete host files)
//   data             → /data        (read-write)
//   docker:<name>    → ls/cat inside a running container (read-only)
import fs from 'node:fs/promises';
import path from 'node:path';
import { execCapture, getContainer } from '../data/docker.repo.js';
import { listContainers } from '../data/docker.repo.js';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';

const STATIC_ROOTS = {
  host: { base: config.hostRootfs, label: 'host', writable: true },
  data: { base: config.dataDir,    label: 'data', writable: true },
};

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveStatic(root, virt) {
  const cfg = STATIC_ROOTS[root];
  if (!cfg) throw HttpError.badRequest(`unknown root: ${root}`);
  const v = virt && virt !== '' ? virt : '/';
  const abs = path.resolve(cfg.base, '.' + (v.startsWith('/') ? v : '/' + v));
  if (!isInside(abs, cfg.base) && abs !== cfg.base) {
    throw HttpError.badRequest('path traversal');
  }
  return { abs, virt: '/' + path.relative(cfg.base, abs), cfg };
}

function parentOf(virt) {
  if (!virt || virt === '/' || virt === '') return null;
  const norm = path.posix.normalize(virt);
  const parent = path.posix.dirname(norm);
  return parent === norm ? null : parent;
}

// ─── public api ───────────────────────────────────────────────────────────
export const fsService = {
  async listRoots() {
    const containers = await listContainers();
    const dockerRoots = (Array.isArray(containers) ? containers : [])
      .filter((c) => c.state === 'running')
      .map((c) => ({ id: `docker:${c.name}`, label: c.name, kind: 'docker', writable: false }));
    return [
      { id: 'host', label: 'host', kind: 'static', writable: true },
      { id: 'data', label: 'data', kind: 'static', writable: true },
      ...dockerRoots,
    ];
  },

  async list(root, p = '/') {
    if (root.startsWith('docker:')) return listDockerDir(root.slice('docker:'.length), p);
    return listStaticDir(root, p);
  },

  async read(root, p) {
    if (!p) throw HttpError.badRequest('path required');
    if (root.startsWith('docker:')) return readDockerFile(root.slice('docker:'.length), p);
    return readStaticFile(root, p);
  },

  async write(root, p, content) {
    if (!p) throw HttpError.badRequest('path required');
    if (root.startsWith('docker:')) {
      throw HttpError.badRequest('writes into running containers are not supported');
    }
    const cfg = STATIC_ROOTS[root];
    if (!cfg) throw HttpError.badRequest(`unknown root: ${root}`);
    if (!cfg.writable) throw HttpError.badRequest(`root "${root}" is read-only`);
    const { abs } = resolveStatic(root, p);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content, 'utf8');
    const stat = await fs.stat(abs);
    return { root, path: p, size: stat.size, mtime: Math.floor(stat.mtimeMs / 1000) };
  },

  async mkdir(root, p) {
    const { abs } = mustWritable(root, p);
    await fs.mkdir(abs, { recursive: true });
    const stat = await fs.stat(abs);
    return { root, path: p, mtime: Math.floor(stat.mtimeMs / 1000), kind: 'dir' };
  },

  async remove(root, p, { recursive = false } = {}) {
    const { abs } = mustWritable(root, p);
    if (abs === STATIC_ROOTS[root].base) {
      throw HttpError.badRequest('refusing to delete the root itself');
    }
    const stat = await fs.lstat(abs).catch((e) => {
      if (e.code === 'ENOENT') throw HttpError.notFound(`path not found: ${p}`);
      throw e;
    });
    if (stat.isDirectory()) {
      if (!recursive) {
        const list = await fs.readdir(abs);
        if (list.length > 0) {
          throw HttpError.conflict(`directory not empty (pass recursive=1 to force)`);
        }
        await fs.rmdir(abs);
      } else {
        await fs.rm(abs, { recursive: true, force: true });
      }
    } else {
      await fs.unlink(abs);
    }
    return { root, path: p, removed: true };
  },

  async rename(root, fromVirt, toVirt) {
    if (!fromVirt || !toVirt) throw HttpError.badRequest('from + to required');
    if (root.startsWith('docker:')) {
      throw HttpError.badRequest('renames inside containers are not supported');
    }
    const cfg = STATIC_ROOTS[root];
    if (!cfg) throw HttpError.badRequest(`unknown root: ${root}`);
    if (!cfg.writable) throw HttpError.badRequest(`root "${root}" is read-only`);
    const { abs: src } = resolveStatic(root, fromVirt);
    const { abs: dst } = resolveStatic(root, toVirt);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.rename(src, dst).catch((e) => {
      if (e.code === 'ENOENT') throw HttpError.notFound(`source not found: ${fromVirt}`);
      throw e;
    });
    return { root, from: fromVirt, to: toVirt };
  },

  async writeStream(root, p, stream) {
    const { abs } = mustWritable(root, p);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    const fh = await fs.open(abs, 'w');
    try {
      for await (const chunk of stream) {
        await fh.write(chunk);
      }
    } finally {
      await fh.close();
    }
    const stat = await fs.stat(abs);
    return { root, path: p, size: stat.size, mtime: Math.floor(stat.mtimeMs / 1000) };
  },
};

function mustWritable(root, p) {
  if (!p) throw HttpError.badRequest('path required');
  if (root.startsWith('docker:')) throw HttpError.badRequest('writes into containers are not supported');
  const cfg = STATIC_ROOTS[root];
  if (!cfg) throw HttpError.badRequest(`unknown root: ${root}`);
  if (!cfg.writable) throw HttpError.badRequest(`root "${root}" is read-only`);
  return resolveStatic(root, p);
}

// ─── static (host / data) directory listing ───────────────────────────────
async function listStaticDir(root, p) {
  const { abs, virt, cfg } = resolveStatic(root, p);
  const dirents = await fs.readdir(abs, { withFileTypes: true });
  const entries = [];
  for (const e of dirents) {
    const sub = path.join(abs, e.name);
    let stat;
    try { stat = await fs.lstat(sub); } catch { continue; }
    let target = null;
    if (e.isSymbolicLink()) {
      try { target = await fs.readlink(sub); } catch {}
    }
    entries.push({
      name: e.name,
      type: e.isDirectory() ? 'dir' : e.isSymbolicLink() ? 'link' : e.isFile() ? 'file' : 'other',
      size: Number(stat.size) || 0,
      mtime: Math.floor(stat.mtimeMs / 1000),
      mode: (stat.mode & 0o777).toString(8).padStart(3, '0'),
      target,
    });
  }
  entries.sort((a, b) => (b.type === 'dir') - (a.type === 'dir') || a.name.localeCompare(b.name));
  return { root, path: virt, parent: parentOf(virt), writable: cfg.writable, entries };
}

// ─── docker container directory listing (portable for BusyBox + GNU) ──────
const PORTABLE_LIST_SCRIPT = `
cd "$1" 2>/dev/null || { echo "ERR cd"; exit 2; }
for f in * .*; do
  case "$f" in .|..) continue ;; esac
  if [ ! -e "$f" ] && [ ! -L "$f" ]; then continue; fi
  if [ -L "$f" ]; then T=l; TG=$(readlink "$f" 2>/dev/null);
  elif [ -d "$f" ]; then T=d; TG=;
  elif [ -f "$f" ]; then T=-; TG=;
  else T=o; TG=; fi
  S=$(stat -c '%s'  "$f" 2>/dev/null || echo 0)
  M=$(stat -c '%Y'  "$f" 2>/dev/null || echo 0)
  P=$(stat -c '%a'  "$f" 2>/dev/null || echo 000)
  printf '%s|%s|%s|%s|%s|%s\\n' "$T" "$P" "$S" "$M" "$f" "$TG"
done
`.trim();

async function listDockerDir(container, p) {
  const target = p || '/';
  const esc = target.replace(/'/g, "'\\''");
  const { stdout, stderr, code } = await execCapture(
    container,
    `sh -c '${PORTABLE_LIST_SCRIPT.replace(/'/g, "'\\''")}' _ '${esc}' 2>&1`
  );
  if (code !== 0 && code !== 2) throw HttpError.upstream(stderr || stdout || `list exited ${code}`);
  if (stdout.startsWith('ERR cd')) throw HttpError.notFound(`cannot enter ${target}`);
  const entries = [];
  for (const line of stdout.split('\n')) {
    if (!line.includes('|')) continue;
    const [t, mode, sizeS, mtimeS, name, link] = line.split('|');
    if (!name || name === '.' || name === '..') continue;
    const type = t === 'd' ? 'dir' : t === 'l' ? 'link' : t === '-' ? 'file' : 'other';
    entries.push({
      name, type,
      size: Number(sizeS) || 0,
      mtime: Number(mtimeS) || 0,
      mode: mode || '000',
      target: link || null,
    });
  }
  entries.sort((a, b) => (b.type === 'dir') - (a.type === 'dir') || a.name.localeCompare(b.name));
  return {
    root: `docker:${container}`,
    path: target,
    parent: parentOf(target),
    writable: false,
    entries,
  };
}

// ─── read static file ─────────────────────────────────────────────────────
const MAX_READ = 2 * 1024 * 1024; // 2 MB cap

async function readStaticFile(root, p) {
  const { abs, virt } = resolveStatic(root, p);
  const stat = await fs.stat(abs);
  if (!stat.isFile()) throw HttpError.badRequest('not a file');
  const truncated = stat.size > MAX_READ;
  const fh = await fs.open(abs);
  try {
    const buf = Buffer.alloc(Math.min(stat.size, MAX_READ));
    if (buf.length > 0) await fh.read(buf, 0, buf.length, 0);
    const content = buf.toString('utf8');
    const binary = buf.subarray(0, Math.min(buf.length, 4096)).includes(0);
    return {
      root, path: virt,
      size: stat.size,
      mtime: Math.floor(stat.mtimeMs / 1000),
      content: binary ? '' : content,
      binary, truncated,
    };
  } finally {
    await fh.close();
  }
}

// ─── read docker file ─────────────────────────────────────────────────────
async function readDockerFile(container, p) {
  const esc = p.replace(/'/g, "'\\''");
  const { stdout, stderr, code } = await execCapture(
    container,
    `head -c ${MAX_READ} -- '${esc}' 2>&1; STATUS=$?; SIZE=$(stat -c%s -- '${esc}' 2>/dev/null || wc -c < '${esc}'); echo ""; echo "---HOMELAB-META---"; echo "$STATUS $SIZE"`
  );
  const marker = '---HOMELAB-META---\n';
  const idx = stdout.lastIndexOf(marker);
  if (idx < 0) {
    return { root: `docker:${container}`, path: p, size: 0, content: stdout, binary: false, truncated: false };
  }
  const content = stdout.slice(0, idx).replace(/\n$/, '');
  const meta = stdout.slice(idx + marker.length).trim().split(/\s+/);
  const status = Number(meta[0] || code);
  const size   = Number(meta[1] || content.length);
  if (status !== 0 && status !== code) throw HttpError.upstream(stderr || `read failed (${status})`);
  const binary = Buffer.from(content.slice(0, 4096)).includes(0);
  return {
    root: `docker:${container}`, path: p,
    size, mtime: null,
    content: binary ? '' : content,
    binary,
    truncated: size > content.length,
  };
}
