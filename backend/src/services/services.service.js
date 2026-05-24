// Service-layer for the unified service list. Composes live discovery +
// per-service DB metadata into the shape the dashboard renders.
import { discoveryService } from './discovery.service.js';
import { hostsService }     from './hosts.service.js';
import { metaRepo }         from '../data/meta.repo.js';
import { HttpError }        from '../lib/errors.js';

function enrich(svc, metaMap) {
  const m = metaMap.get(svc.id);
  if (!m) return { ...svc, meta: null };
  return {
    ...svc,
    name:        m.display_name || svc.name,
    category:    m.category     || svc.category,
    description: m.description  || svc.description,
    url:         m.url          || svc.url,
    icon:        m.icon         || null,
    hidden:      !!m.hidden,
    pinned:      m.pinned || 0,
    tags:        m.tags_json ? JSON.parse(m.tags_json) : [],
    meta:        m,
  };
}

export const servicesService = {
  async list() {
    const discovered = await discoveryService.list();
    const metaMap    = metaRepo.allAsMap();
    const all        = discovered.map((s) => enrich(s, metaMap));
    const visible    = all.filter((s) => !s.hidden);
    const counts     = visible.reduce((acc, s) => {
      acc.total++;
      acc[s.status] = (acc[s.status] || 0) + 1;
      return acc;
    }, { total: 0 });
    return {
      title: 'home.lab',
      hosts: hostsService.list(),
      services: visible,
      hiddenCount: all.length - visible.length,
      counts,
    };
  },

  async get(id) {
    const all = await discoveryService.list();
    const svc = all.find((s) => s.id === id);
    if (!svc) throw HttpError.notFound(`service ${id} not found`);
    return enrich(svc, metaRepo.allAsMap());
  },

  updateMeta(id, fields) {
    return metaRepo.upsert(id, fields || {});
  },
};
