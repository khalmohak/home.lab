// Docker manager service — composes dockerode primitives into the shapes
// the Docker Manager page renders. Containers (with live stats), images
// (with last-used + dangling), volumes (with size + attached containers),
// networks (with attached containers), and an aggregate system summary.
import {
  listContainersRaw,
  inspectContainer,
  containerStats,
  listImagesAll,
  listVolumes,
  listNetworks,
  systemDf,
  getContainer,
  removeImage,
  pruneImages,
  removeVolume,
  pruneVolumes,
  pruneNetworks,
} from '../data/docker.repo.js';
import { HttpError } from '../lib/errors.js';

// dockerode stats schema gives precpu + cpu deltas; same math docker CLI uses.
function calcCpuPct(stats) {
  try {
    const cpu = stats.cpu_stats || {};
    const pre = stats.precpu_stats || {};
    const cpuDelta = (cpu.cpu_usage?.total_usage ?? 0) - (pre.cpu_usage?.total_usage ?? 0);
    const sysDelta = (cpu.system_cpu_usage ?? 0) - (pre.system_cpu_usage ?? 0);
    const cores = cpu.online_cpus
      ?? cpu.cpu_usage?.percpu_usage?.length
      ?? 1;
    if (cpuDelta > 0 && sysDelta > 0) {
      return Math.round((cpuDelta / sysDelta) * cores * 100 * 10) / 10;
    }
  } catch {}
  return 0;
}

function netIo(stats) {
  let rx = 0, tx = 0;
  for (const n of Object.values(stats.networks || {})) {
    rx += n.rx_bytes || 0;
    tx += n.tx_bytes || 0;
  }
  return { rx, tx };
}

function blockIo(stats) {
  let read = 0, write = 0;
  for (const e of stats.blkio_stats?.io_service_bytes_recursive || []) {
    if (e.op === 'Read'  || e.op === 'read')  read  += e.value || 0;
    if (e.op === 'Write' || e.op === 'write') write += e.value || 0;
  }
  return { read, write };
}

function memUsage(stats) {
  const m = stats.memory_stats || {};
  const usage = (m.usage || 0) - (m.stats?.cache || m.stats?.inactive_file || 0);
  return {
    usage: Math.max(0, usage),
    limit: m.limit || 0,
    pct: m.limit ? Math.round(((m.usage || 0) / m.limit) * 1000) / 10 : 0,
  };
}

function shapeContainer(c) {
  const name = (c.Names?.[0] || '').replace(/^\//, '');
  const labels = c.Labels || {};
  return {
    id: c.Id.slice(0, 12),
    fullId: c.Id,
    name,
    image: c.Image,
    imageId: (c.ImageID || '').replace(/^sha256:/, '').slice(0, 12),
    command: c.Command,
    state: c.State,
    status: c.Status,
    created: c.Created,
    ports: (c.Ports || []).map((p) => ({
      ip: p.IP || null,
      private: p.PrivatePort,
      public: p.PublicPort || null,
      type: p.Type,
    })),
    mounts: (c.Mounts || []).map((m) => ({
      type: m.Type,
      source: m.Source,
      destination: m.Destination,
      mode: m.Mode,
      rw: m.RW,
    })),
    networks: Object.keys(c.NetworkSettings?.Networks || {}),
    stack: labels['com.docker.compose.project'] || null,
    service: labels['com.docker.compose.service'] || null,
    composeFile:
      labels['com.docker.compose.project.config_files']?.split(',')[0] || null,
    labels,
  };
}

export const dockerService = {
  // Containers ────────────────────────────────────────────────────────────
  async listContainers({ withStats = false } = {}) {
    const raw = await listContainersRaw();
    const list = raw.map(shapeContainer);
    if (!withStats) return list;
    const running = list.filter((c) => c.state === 'running');
    const statsByName = new Map();
    await Promise.all(running.map(async (c) => {
      try {
        const s = await containerStats(c.fullId);
        statsByName.set(c.id, {
          cpuPct: calcCpuPct(s),
          mem: memUsage(s),
          net: netIo(s),
          blk: blockIo(s),
        });
      } catch {}
    }));
    return list.map((c) => ({ ...c, stats: statsByName.get(c.id) || null }));
  },

  async getContainer(ref) {
    const info = await inspectContainer(ref).catch((e) => {
      if (e.statusCode === 404) throw HttpError.notFound(`container ${ref} not found`);
      throw e;
    });
    return info;
  },

  async runContainerAction(ref, action) {
    const ct = getContainer(ref);
    try {
      switch (action) {
        case 'start':   await ct.start();   break;
        case 'stop':    await ct.stop();    break;
        case 'restart': await ct.restart(); break;
        case 'pause':   await ct.pause();   break;
        case 'unpause': await ct.unpause(); break;
        case 'kill':    await ct.kill();    break;
        case 'remove':  await ct.remove({ force: true }); break;
        default:
          throw HttpError.badRequest(`unknown action: ${action}`);
      }
    } catch (e) {
      if (e instanceof HttpError) throw e;
      if (e.statusCode === 404) throw HttpError.notFound(`container ${ref} not found`);
      if (e.statusCode === 304) return { ok: true, noop: true };
      throw HttpError.upstream(`docker ${action}: ${e.message}`);
    }
    return { ok: true };
  },

  // Images ────────────────────────────────────────────────────────────────
  async listImages() {
    const [images, containers] = await Promise.all([
      listImagesAll(),
      listContainersRaw(),
    ]);
    // Map: imageId → [containerName...]
    const usedBy = new Map();
    for (const c of containers) {
      const id = c.ImageID;
      const name = (c.Names?.[0] || '').replace(/^\//, '');
      if (!usedBy.has(id)) usedBy.set(id, []);
      usedBy.get(id).push(name);
    }
    return images.map((i) => {
      const tags = i.RepoTags || [];
      const dangling = tags.length === 0 || (tags.length === 1 && tags[0] === '<none>:<none>');
      const using = usedBy.get(i.Id) || [];
      return {
        id: i.Id.replace(/^sha256:/, '').slice(0, 12),
        fullId: i.Id,
        tags,
        size: i.Size,
        virtualSize: i.VirtualSize,
        sharedSize: i.SharedSize,
        created: i.Created,
        dangling,
        usedBy: using,
        labels: i.Labels || {},
      };
    });
  },

  async removeImage(ref, opts) {
    try { await removeImage(ref, opts); }
    catch (e) {
      if (e.statusCode === 404) throw HttpError.notFound(`image ${ref} not found`);
      if (e.statusCode === 409) throw HttpError.conflict(e.message);
      throw HttpError.upstream(`remove image: ${e.message}`);
    }
    return { ok: true };
  },

  async previewImagePrune({ dangling = true } = {}) {
    const images = await this.listImages();
    const candidates = dangling
      ? images.filter((i) => i.dangling && i.usedBy.length === 0)
      : images.filter((i) => i.usedBy.length === 0);
    return {
      count: candidates.length,
      bytes: candidates.reduce((a, i) => a + (i.size || 0), 0),
      images: candidates.map((i) => ({ id: i.id, tags: i.tags, size: i.size })),
    };
  },

  async pruneImages(opts) {
    try { return await pruneImages(opts); }
    catch (e) { throw HttpError.upstream(`prune images: ${e.message}`); }
  },

  // Volumes ───────────────────────────────────────────────────────────────
  async listVolumes() {
    const [vols, df] = await Promise.all([listVolumes(), systemDf().catch(() => ({}))]);
    const sizeByName = new Map();
    for (const v of df.Volumes || []) {
      sizeByName.set(v.Name, v.UsageData?.Size ?? null);
    }
    const containers = await listContainersRaw();
    const attachedBy = new Map();
    for (const c of containers) {
      const name = (c.Names?.[0] || '').replace(/^\//, '');
      for (const m of c.Mounts || []) {
        if (m.Type !== 'volume') continue;
        if (!attachedBy.has(m.Name)) attachedBy.set(m.Name, []);
        attachedBy.get(m.Name).push(name);
      }
    }
    return vols.map((v) => ({
      name: v.Name,
      driver: v.Driver,
      mountpoint: v.Mountpoint,
      created: v.CreatedAt,
      labels: v.Labels || {},
      stack: v.Labels?.['com.docker.compose.project'] || null,
      size: sizeByName.get(v.Name) ?? null,
      attachedTo: attachedBy.get(v.Name) || [],
    }));
  },

  async removeVolume(name, opts) {
    try { await removeVolume(name, opts); }
    catch (e) {
      if (e.statusCode === 404) throw HttpError.notFound(`volume ${name} not found`);
      if (e.statusCode === 409) throw HttpError.conflict(e.message);
      throw HttpError.upstream(`remove volume: ${e.message}`);
    }
    return { ok: true };
  },

  async pruneVolumes() {
    try { return await pruneVolumes(); }
    catch (e) { throw HttpError.upstream(`prune volumes: ${e.message}`); }
  },

  // Networks ──────────────────────────────────────────────────────────────
  async listNetworks() {
    const nets = await listNetworks();
    return nets.map((n) => ({
      id: n.Id.slice(0, 12),
      fullId: n.Id,
      name: n.Name,
      driver: n.Driver,
      scope: n.Scope,
      internal: n.Internal,
      ipam: (n.IPAM?.Config || []).map((c) => ({ subnet: c.Subnet, gateway: c.Gateway })),
      attached: Object.entries(n.Containers || {}).map(([id, c]) => ({
        id: id.slice(0, 12),
        name: c.Name,
        ipv4: c.IPv4Address || null,
        ipv6: c.IPv6Address || null,
      })),
      labels: n.Labels || {},
      stack: n.Labels?.['com.docker.compose.project'] || null,
    }));
  },

  async pruneNetworks() {
    try { return await pruneNetworks(); }
    catch (e) { throw HttpError.upstream(`prune networks: ${e.message}`); }
  },

  // Summary tiles for the page header.
  async summary() {
    const [containers, df] = await Promise.all([
      listContainersRaw(),
      systemDf().catch(() => null),
    ]);
    const running = containers.filter((c) => c.State === 'running').length;
    const stopped = containers.filter((c) => c.State !== 'running').length;
    return {
      containers: { total: containers.length, running, stopped },
      df: df ? {
        images:     { count: (df.Images || []).length,     size: sum(df.Images,    'Size') },
        containers: { count: (df.Containers || []).length, size: sum(df.Containers,'SizeRootFs') },
        volumes:    { count: (df.Volumes || []).length,    size: sumVolumeSize(df.Volumes) },
        buildCache: { count: (df.BuildCache || []).length, size: sum(df.BuildCache,'Size') },
      } : null,
    };
  },
};

function sum(arr, key) { return (arr || []).reduce((a, x) => a + (x?.[key] || 0), 0); }
function sumVolumeSize(arr) {
  return (arr || []).reduce((a, v) => a + (v?.UsageData?.Size || 0), 0);
}
