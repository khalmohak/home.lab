// Host system snapshot — CPU, RAM, disks, network rate.
import si from 'systeminformation';
import path from 'node:path';
import { readFile, statfs, readdir, lstat } from 'node:fs/promises';
import { ttlCache } from '../lib/cache.js';

const HOST_ROOTFS = '/host/rootfs';
const HOST_MOUNTS = '/host/proc/1/mounts';
const REAL_FS = new Set(['ext2','ext3','ext4','btrfs','xfs','zfs','vfat','exfat','ntfs','f2fs','reiserfs']);

async function readHostDisks() {
  let raw;
  try { raw = await readFile(HOST_MOUNTS, 'utf8'); }
  catch { return null; }
  const seen = new Set();
  const results = [];
  for (const line of raw.split('\n')) {
    const parts = line.split(' ');
    if (parts.length < 3) continue;
    const device = parts[0];
    const mount  = parts[1].replace(/\\040/g, ' ').replace(/\\011/g, '\t');
    const fstype = parts[2].toLowerCase();
    if (!REAL_FS.has(fstype)) continue;
    if (seen.has(device)) continue;
    seen.add(device);
    if (mount.startsWith('/snap') || mount.startsWith('/var/lib/docker')) continue;
    const probePath = mount === '/' ? HOST_ROOTFS : HOST_ROOTFS + mount;
    try {
      const s = await statfs(probePath);
      const size = Number(s.blocks) * Number(s.bsize);
      const free = Number(s.bavail) * Number(s.bsize);
      const used = size - free;
      if (size <= 0) continue;
      results.push({
        mount, type: fstype, size, used,
        usePercent: Number(((used / size) * 100).toFixed(1)),
      });
    } catch { /* not visible through bind */ }
  }
  return results.sort((a, b) => b.size - a.size);
}

// systeminformation respects these env vars to read host /proc & /sys.
if (process.env.HOST_PROC) process.env.SI_PROC = process.env.HOST_PROC;
if (process.env.HOST_SYS) process.env.SI_SYS  = process.env.HOST_SYS;

let lastNet = { ts: 0, rx: 0, tx: 0 };
async function readNet() {
  const stats = await si.networkStats('*');
  let rx = 0, tx = 0;
  for (const s of stats) {
    if (s.iface === 'lo') continue;
    rx += s.rx_bytes || 0;
    tx += s.tx_bytes || 0;
  }
  const now = Date.now();
  let rxSec = 0, txSec = 0;
  if (lastNet.ts) {
    const dt = (now - lastNet.ts) / 1000;
    if (dt > 0) {
      rxSec = Math.max(0, (rx - lastNet.rx) / dt);
      txSec = Math.max(0, (tx - lastNet.tx) / dt);
    }
  }
  lastNet = { ts: now, rx, tx };
  return { rxBytes: rx, txBytes: tx, rxPerSec: rxSec, txPerSec: txSec };
}

async function readNetByIface() {
  try {
    const stats = await si.networkStats('*');
    return stats
      .filter((s) => s.iface !== 'lo')
      .map((s) => ({
        iface:    s.iface,
        rxBytes:  s.rx_bytes || 0,
        txBytes:  s.tx_bytes || 0,
        rxSec:    Math.max(0, s.rx_sec || 0),
        txSec:    Math.max(0, s.tx_sec || 0),
        operstate: s.operstate || null,
      }));
  } catch { return []; }
}

async function readTopProcs() {
  try {
    const p = await si.processes();
    const list = (p.list || []).filter((x) => x.cpu > 0.05 || x.memRss > 0);
    const byCpu = [...list].sort((a, b) => b.cpu - a.cpu).slice(0, 8).map((x) => ({
      pid:  x.pid,
      name: x.name || x.command,
      user: x.user || null,
      cpu:  Number((x.cpu || 0).toFixed(1)),
      memBytes: (x.memRss || 0) * 1024,
    }));
    const byMem = [...list].sort((a, b) => (b.memRss || 0) - (a.memRss || 0)).slice(0, 8).map((x) => ({
      pid:  x.pid,
      name: x.name || x.command,
      user: x.user || null,
      cpu:  Number((x.cpu || 0).toFixed(1)),
      memBytes: (x.memRss || 0) * 1024,
    }));
    return { byCpu, byMem, all: p.all || 0, running: p.running || 0 };
  } catch {
    return { byCpu: [], byMem: [], all: 0, running: 0 };
  }
}

async function buildSnapshot() {
  const [cpu, mem, os, time, temp, hostDisks, ifaces, procs] = await Promise.all([
    si.currentLoad(),
    si.mem(),
    si.osInfo(),
    si.time(),
    si.cpuTemperature().catch(() => ({ main: null })),
    readHostDisks(),
    readNetByIface(),
    readTopProcs(),
  ]);
  const net = await readNet();
  const perCore = (cpu.cpus || []).map((c, i) => ({
    core: i,
    load: Number((c.load ?? 0).toFixed(1)),
  }));
  const activeCores = perCore.filter((c) => c.load >= 5).length;
  return {
    host: {
      hostname: os.hostname,
      platform: os.platform,
      distro:   os.distro,
      kernel:   os.kernel,
      arch:     os.arch,
      uptimeSec: time.uptime,
    },
    cpu: {
      load:    Number(cpu.currentLoad.toFixed(1)),
      cores:   cpu.cpus?.length || 0,
      perCore,
      activeCores,
      avgLoad: cpu.avgLoad ?? null,
      tempC:   temp.main ?? null,
    },
    mem: {
      total:    mem.total,
      used:     mem.active,
      free:     mem.available,
      cached:   mem.cached ?? 0,
      buffers:  mem.buffers ?? 0,
      swapTotal: mem.swaptotal ?? 0,
      swapUsed:  mem.swapused ?? 0,
      percent:  Number(((mem.active / mem.total) * 100).toFixed(1)),
    },
    disks: hostDisks || [],
    net: { ...net, ifaces },
    procs,
    ts: Date.now(),
  };
}

// ─── disk-detail: top directories on a mount with computed sizes ──────────
// Recursive size walk with a global time budget, so it stays snappy on huge
// directories. Results are cached per (mount, sub) for 60s.
const HOST_BASE = '/host/rootfs';
const DETAIL_CACHE = new Map();   // key -> { ts, data }
const DETAIL_TTL_MS = 60_000;
const WALK_BUDGET_MS = 1800;
const SKIP_DIRS = new Set(['proc', 'sys', 'dev', 'run']);

function mountToAbs(mount, sub = '/') {
  // Resolve `mount + sub` inside the host bind. Containment-check at the end.
  const base = mount === '/' ? HOST_BASE : path.join(HOST_BASE, mount);
  const target = path.resolve(base, '.' + (sub.startsWith('/') ? sub : '/' + sub));
  if (!target.startsWith(HOST_BASE)) return null;
  return { base, target };
}

async function walkSize(absPath, deadline, stop) {
  // Best-effort recursive du. Returns { bytes, files, dirs, truncated }.
  let bytes = 0, files = 0, dirs = 0, truncated = false;
  const stack = [absPath];
  while (stack.length) {
    if (stop.aborted || Date.now() > deadline) { truncated = true; break; }
    const cur = stack.pop();
    let entries;
    try { entries = await readdir(cur, { withFileTypes: true }); }
    catch { continue; }
    dirs++;
    for (const e of entries) {
      const p = path.join(cur, e.name);
      try {
        if (e.isSymbolicLink()) continue;
        if (e.isDirectory()) { stack.push(p); continue; }
        const s = await lstat(p);
        bytes += Number(s.size) || 0;
        files++;
      } catch { /* permission denied, vanishing files, etc. */ }
    }
  }
  return { bytes, files, dirs, truncated };
}

async function buildDiskDetail(mount, sub) {
  const resolved = mountToAbs(mount, sub);
  if (!resolved) return { mount, path: sub, entries: [], error: 'invalid path' };
  const { target } = resolved;
  let dirents;
  try { dirents = await readdir(target, { withFileTypes: true }); }
  catch (e) { return { mount, path: sub, entries: [], error: e.code || 'unreadable' }; }
  const deadline = Date.now() + WALK_BUDGET_MS;
  const stop = { aborted: false };

  // Walk top-level entries in parallel; each one gets its share of the budget.
  const tasks = dirents.map(async (e) => {
    const p = path.join(target, e.name);
    // Skip pseudo-filesystems when listing the root.
    if (sub === '/' && SKIP_DIRS.has(e.name)) {
      return { name: e.name, type: 'dir', bytes: 0, files: 0, skipped: true };
    }
    try {
      if (e.isSymbolicLink()) {
        const s = await lstat(p);
        return { name: e.name, type: 'link', bytes: Number(s.size) || 0, files: 1 };
      }
      if (e.isDirectory()) {
        const r = await walkSize(p, deadline, stop);
        return {
          name: e.name, type: 'dir',
          bytes: r.bytes, files: r.files, dirs: r.dirs,
          truncated: r.truncated,
        };
      }
      const s = await lstat(p);
      return { name: e.name, type: 'file', bytes: Number(s.size) || 0, files: 1 };
    } catch (err) {
      return { name: e.name, type: 'other', bytes: 0, files: 0, error: err.code || 'err' };
    }
  });

  const entries = (await Promise.all(tasks)).sort((a, b) => b.bytes - a.bytes);
  const totalBytes = entries.reduce((s, e) => s + (e.bytes || 0), 0);
  const totalFiles = entries.reduce((s, e) => s + (e.files || 0), 0);
  const truncated = entries.some((e) => e.truncated);
  return {
    mount,
    path: sub,
    parent: sub === '/' || sub === '' ? null : path.posix.dirname(sub),
    entries,
    totalBytes,
    totalFiles,
    truncated,
    ts: Date.now(),
  };
}

async function diskDetail(mount, sub = '/') {
  const key = `${mount}::${sub}`;
  const hit = DETAIL_CACHE.get(key);
  if (hit && Date.now() - hit.ts < DETAIL_TTL_MS) return hit.data;
  const data = await buildDiskDetail(mount, sub);
  DETAIL_CACHE.set(key, { ts: Date.now(), data });
  // Keep the cache from growing without bound.
  if (DETAIL_CACHE.size > 64) {
    const oldest = [...DETAIL_CACHE.entries()].sort((a, b) => a[1].ts - b[1].ts)[0];
    if (oldest) DETAIL_CACHE.delete(oldest[0]);
  }
  return data;
}

export const systemService = {
  snapshot: ttlCache(buildSnapshot, 2000),
  diskDetail,
};
