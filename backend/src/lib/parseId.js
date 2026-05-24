import { HttpError } from './errors.js';

// Service IDs are namespaced: "docker:<container>" | "unit:<unit.service>".
// Parsing centralized here so every controller does it the same way.
export function parseServiceId(id) {
  if (typeof id !== 'string' || !id) throw HttpError.badRequest('id required');
  const i = id.indexOf(':');
  if (i < 1) throw HttpError.badRequest('bad service id (missing namespace)');
  const ns = id.slice(0, i);
  const ref = id.slice(i + 1);
  if (!ref) throw HttpError.badRequest('bad service id (empty ref)');
  if (ns === 'docker') return { kind: 'docker',  ref };
  if (ns === 'unit')   return { kind: 'systemd', ref };
  throw HttpError.badRequest(`unknown service namespace: ${ns}`);
}
