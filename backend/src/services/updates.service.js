// Updates dashboard service.
//
// Read-only host inspection:
//   - apt:        `chroot /host/rootfs apt-get -s upgrade` and parse the
//                 "Inst <pkg> [old] (new ...)" output. Lines that mention any
//                 *-security pocket are tagged as security updates.
//   - containers: cross-reference running containers with locally-available
//                 images that share the same tag — if a newer image exists
//                 locally with the tag the container started from, the
//                 container is "behind" and a restart will pick up the new
//                 layers. A separate "remote check" action triggers a real
//                 pull and reports whether anything changed.
//   - restartNeeded:
//                 needrestart isn't installed on the host, so we approximate
//                 by walking /host/proc/*/maps for `(deleted)` library
//                 mappings — exactly what needrestart's heuristic surfaces.
//   - stacks:     scan /host/rootfs/{opt/stacks,srv,home/mohak}/* for
//                 docker-compose.yml / compose.yml files.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  listContainers,
  listImages,
  inspectImage,
  pullImage,
  getContainer,
} from '../data/docker.repo.js';
import { HttpError } from '../lib/errors.js';
import { ttlCache } from '../lib/cache.js';

const execFileP = promisify(execFile);
const HOST_ROOTFS = process.env.HOST_ROOTFS || '/host/rootfs';
const HOST_PROC   = process.env.HOST_PROC   || '/host/proc';

// ─── apt ──────────────────────────────────────────────────────────────────
// Runs apt-get in simulate mode so it produces clean machine-parseable lines
// without doing anything dangerous.
async function readAptUpgradable() {
  let stdout = '';
  try {
    ({ stdout } = await execFileP(
      'chroot',
      [HOST_ROOTFS, 'apt-get', '-s', 'upgrade'],
      {
        timeout: 30_000,
        maxBuffer: 8 * 1024 * 1024,
        // Preserve PATH (so spawn can find chroot) but pin locale so apt's
        // output stays parseable regardless of the host's LANG.
        env: { ...process.env, LANG: 'C', LC_ALL: 'C' },
      },
    ));
  } catch (e) {
    // apt prints to stderr on stale lock / dpkg interruption but still gives
    // useful stdout. Fall back to whatever we got.
    if (e.stdout) stdout = e.stdout.toString();
    else throw HttpError.upstream(`apt-get -s upgrade failed: ${e.stderr?.toString() || e.message}`);
  }
  // Format from `apt-get -s upgrade`:
  //   Inst <pkg> [<old>] (<new> <source/pocket> [<arch>])
  // Source pockets that contain "security" mark a security update. Example:
  //   Inst apport [2.20.11-0ubuntu82.6] (2.20.11-0ubuntu82.10 \
  //        Ubuntu:22.04/jammy-security, Ubuntu:22.04/jammy-updates [all])
  const packages = [];
  let security = 0;
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('Inst ')) continue;
    const m = line.match(/^Inst\s+(\S+)\s+\[([^\]]+)\]\s+\(([^\s]+)\s+([^)]+)\)/);
    if (!m) continue;
    const [, name, oldVer, newVer, srcRaw] = m;
    const sources = srcRaw.split(',').map((s) => s.trim());
    const sec = sources.some((s) => /security/i.test(s));
    if (sec) security++;
    packages.push({ name, oldVer, newVer, sources, security: sec });
  }
  packages.sort((a, b) => (b.security - a.security) || a.name.localeCompare(b.name));
  return { total: packages.length, security, packages };
}
const aptUpgradable = ttlCache(readAptUpgradable, 60_000);

// ─── containers + images ─────────────────────────────────────────────────
function repoTagsOf(img) { return img.RepoTags?.filter((t) => t && t !== '<none>:<none>') || []; }
function repoDigestsOf(img) { return img.RepoDigests || []; }

async function readContainerUpdates() {
  const [containers, images] = await Promise.all([listContainers(), listImages()]);
  // Build a tag -> latest image map. "Latest" = most recently created.
  const tagToImage = new Map();
  for (const img of images) {
    for (const t of repoTagsOf(img)) {
      const prev = tagToImage.get(t);
      if (!prev || (img.Created > prev.Created)) tagToImage.set(t, img);
    }
  }
  // For each running container, look up the tag it started from and compare
  // the running ImageID with the latest local image with that tag.
  const rows = await Promise.all(
    containers.filter((c) => c.state === 'running').map(async (c) => {
      let detail;
      try { detail = await inspectImage(c.id); }
      catch { detail = null; }
      // We need the container's actual ImageID, which dockerode's list view
      // doesn't expose directly. Inspect the container to get it.
      let ctr;
      try { ctr = await getContainer(c.name).inspect(); }
      catch { ctr = null; }
      const runningImageId = ctr?.Image || null;
      const usedTag = ctr?.Config?.Image || c.image;
      // Resolve tag → newest local image with that tag.
      const latestForTag = tagToImage.get(usedTag);
      const behind = latestForTag && runningImageId && latestForTag.Id !== runningImageId;
      return {
        container:    c.name,
        containerId:  c.id,
        image:        usedTag,
        runningId:    runningImageId ? runningImageId.slice(7, 19) : null,
        latestLocalId: latestForTag ? latestForTag.Id.slice(7, 19) : null,
        latestCreated: latestForTag ? latestForTag.Created : null,
        behindLocal:  !!behind,
        digests:      latestForTag ? repoDigestsOf(latestForTag) : [],
      };
    })
  );
  return rows.sort((a, b) =>
    (b.behindLocal - a.behindLocal) || a.container.localeCompare(b.container));
}

// ─── needrestart-lite (deleted maps) ──────────────────────────────────────
async function readRestartNeeded() {
  let entries;
  try { entries = await readdir(HOST_PROC); }
  catch (e) { throw HttpError.upstream(`cannot read ${HOST_PROC}: ${e.message}`); }
  const pids = entries.filter((n) => /^\d+$/.test(n)).map(Number);
  const hits = [];
  await Promise.all(pids.map(async (pid) => {
    let raw;
    try { raw = await readFile(`${HOST_PROC}/${pid}/maps`, 'utf8'); }
    catch { return; }
    // We only care about *deleted* libs / executables, not anonymous mmap
    // segments (e.g. node's heap shows "anon" deletions all the time).
    const lines = raw.split('\n').filter((l) => l.endsWith('(deleted)') && /\.(so|so\.\d|so\.\d+\.\d+|bin)/.test(l));
    if (lines.length === 0) return;
    let name = `pid ${pid}`;
    try {
      const cmd = await readFile(`${HOST_PROC}/${pid}/comm`, 'utf8');
      if (cmd.trim()) name = cmd.trim();
    } catch {}
    const libs = [...new Set(lines.map((l) => {
      const m = l.match(/\s(\S+)\s\(deleted\)$/);
      return m ? m[1] : null;
    }).filter(Boolean))].slice(0, 6);
    hits.push({ pid, name, deletedCount: lines.length, libs });
  }));
  hits.sort((a, b) => b.deletedCount - a.deletedCount);
  return hits;
}

// ─── compose stacks ───────────────────────────────────────────────────────
const STACK_ROOTS = ['/opt/stacks', '/srv', '/home/mohak/stacks'];
const COMPOSE_NAMES = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml'];

async function findComposeFile(dir) {
  for (const name of COMPOSE_NAMES) {
    const p = path.join(dir, name);
    try { await stat(p); return p; } catch {}
  }
  return null;
}

async function readComposeStacks() {
  const out = [];
  for (const root of STACK_ROOTS) {
    const abs = `${HOST_ROOTFS}${root}`;
    let entries;
    try { entries = await readdir(abs, { withFileTypes: true }); }
    catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const dir = path.join(abs, e.name);
      const composeAbs = await findComposeFile(dir);
      if (!composeAbs) continue;
      const composeHostPath = composeAbs.replace(HOST_ROOTFS, '');
      let info;
      try { info = await stat(composeAbs); } catch { info = null; }
      // Try to read service names — we only need a parse-light approach since
      // we're not modifying anything. Look for top-level `services:` block.
      let services = [];
      try {
        const txt = await readFile(composeAbs, 'utf8');
        services = listComposeServices(txt);
      } catch {}
      out.push({
        name:        e.name,
        path:        composeHostPath,
        root,
        services,
        modifiedSec: info ? Math.floor(info.mtimeMs / 1000) : null,
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Crude top-level services parser — avoids pulling in a yaml dep just for
// a name list. Reads keys that look like `  <name>:` directly under
// `services:` at the same indent + 2.
function listComposeServices(txt) {
  const lines = txt.split('\n');
  const out = [];
  let inServices = false;
  let baseIndent = null;
  for (const raw of lines) {
    if (/^\s*#/.test(raw)) continue;
    const m = raw.match(/^(\s*)([A-Za-z0-9_-]+):/);
    if (!m) continue;
    const indent = m[1].length;
    const key = m[2];
    if (!inServices) {
      if (indent === 0 && key === 'services') inServices = true;
      continue;
    }
    // First child sets the expected indent. Subsequent matches at the same
    // indent are sibling service names.
    if (baseIndent == null) baseIndent = indent;
    if (indent === baseIndent) out.push(key);
    if (indent < baseIndent) break;
  }
  return out;
}

// ─── actions ──────────────────────────────────────────────────────────────
async function pullContainerImage(containerName) {
  const ctr = await getContainer(containerName).inspect();
  const image = ctr?.Config?.Image;
  if (!image) throw HttpError.badRequest(`container ${containerName} has no image config`);
  const before = ctr.Image;
  const events = [];
  await pullImage(image, (ev) => events.push(ev));
  let after = null;
  try {
    const fresh = await inspectImage(image);
    after = fresh.Id;
  } catch {}
  return {
    image,
    container: containerName,
    pulled: true,
    changed: before && after && before !== after,
    beforeId: before ? before.slice(7, 19) : null,
    afterId:  after  ? after.slice(7, 19)  : null,
    events:   events.slice(-8),
  };
}

async function restartByName(containerName) {
  await getContainer(containerName).restart({ t: 8 });
  return { container: containerName, restarted: true };
}

// ─── public surface ───────────────────────────────────────────────────────
export const updatesService = {
  async overview() {
    const [apt, containers, restartNeeded, stacks] = await Promise.all([
      aptUpgradable().catch((e) => ({ error: e.message, total: 0, security: 0, packages: [] })),
      readContainerUpdates().catch((e) => ({ error: e.message, rows: [] })),
      readRestartNeeded().catch((e) => ({ error: e.message, rows: [] })),
      readComposeStacks().catch((e) => ({ error: e.message, rows: [] })),
    ]);
    return {
      apt,
      containers: Array.isArray(containers) ? containers : containers,
      restartNeeded: Array.isArray(restartNeeded) ? restartNeeded : restartNeeded,
      stacks: Array.isArray(stacks) ? stacks : stacks,
      ts: Date.now(),
    };
  },
  pullContainerImage,
  restartByName,
};
