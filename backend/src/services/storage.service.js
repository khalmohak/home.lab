// Storage management — docker volume listing + prune/delete actions.
//
// `docker.df()` is the cheapest source of volume sizes: it returns every
// volume with its UsageData (RefCount + Size in bytes). We then enrich with
// which containers actually mount each volume by inspecting every container
// once and bucketing their Mounts entries.
import Docker from 'dockerode';
import { HttpError } from '../lib/errors.js';
import { ttlCache } from '../lib/cache.js';

const docker = new Docker({ socketPath: '/var/run/docker.sock' });

async function buildContainerVolumeMap() {
  const list = await docker.listContainers({ all: true });
  const out = new Map();              // volumeName -> [{ container, state, image }]
  for (const c of list) {
    const name = (c.Names?.[0] || '').replace(/^\//, '');
    const mounts = c.Mounts || [];
    for (const m of mounts) {
      if (m.Type !== 'volume') continue;
      if (!m.Name) continue;
      if (!out.has(m.Name)) out.set(m.Name, []);
      out.get(m.Name).push({ container: name, state: c.State, image: c.Image });
    }
  }
  return out;
}

async function buildVolumeList() {
  const [df, containerMap] = await Promise.all([
    docker.df(),
    buildContainerVolumeMap(),
  ]);
  const rows = (df.Volumes || []).map((v) => {
    const usage = v.UsageData || { Size: -1, RefCount: -1 };
    const containers = containerMap.get(v.Name) || [];
    const refCount = usage.RefCount >= 0 ? usage.RefCount : containers.length;
    return {
      name:       v.Name,
      driver:     v.Driver,
      mountpoint: v.Mountpoint,
      size:       usage.Size,            // -1 when docker hasn't computed it
      refCount,
      dangling:   refCount === 0,
      createdAt:  v.CreatedAt,
      project:    v.Labels?.['com.docker.compose.project'] || null,
      service:    v.Labels?.['com.docker.compose.volume']  || null,
      scope:      v.Scope,
      containers,
    };
  });
  // Dangling first (so users see prune targets at the top), then by size desc.
  rows.sort((a, b) =>
    (b.dangling - a.dangling) || (b.size - a.size) || a.name.localeCompare(b.name));
  const total = rows.reduce((s, r) => s + Math.max(0, r.size), 0);
  return {
    volumes: rows,
    summary: {
      count:     rows.length,
      totalSize: total,
      dangling:  rows.filter((r) => r.dangling).length,
      danglingSize: rows.filter((r) => r.dangling).reduce((s, r) => s + Math.max(0, r.size), 0),
    },
    ts: Date.now(),
  };
}

const listVolumes = ttlCache(buildVolumeList, 8_000);

async function inspectVolume(name) {
  if (!name) throw HttpError.badRequest('volume name required');
  try {
    return await docker.getVolume(name).inspect();
  } catch (e) {
    if (e.statusCode === 404) throw HttpError.notFound(`volume ${name} not found`);
    throw HttpError.upstream(e.message);
  }
}

async function removeVolume(name, { force = false } = {}) {
  if (!name) throw HttpError.badRequest('volume name required');
  try {
    await docker.getVolume(name).remove({ force });
    return { name, removed: true };
  } catch (e) {
    if (e.statusCode === 404) throw HttpError.notFound(`volume ${name} not found`);
    if (e.statusCode === 409) {
      // Docker returns 409 when the volume is in use.
      throw HttpError.conflict(`volume ${name} is in use — stop attached containers first or pass force=1`);
    }
    throw HttpError.upstream(e.message);
  }
}

async function pruneVolumes() {
  // Docker's prune deletes every volume not referenced by any container.
  const res = await docker.pruneVolumes();
  return {
    deleted: res.VolumesDeleted || [],
    reclaimedSpace: res.SpaceReclaimed || 0,
  };
}

export const storageService = {
  listVolumes,
  inspectVolume,
  removeVolume,
  pruneVolumes,
};
