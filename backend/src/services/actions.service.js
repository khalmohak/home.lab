// Lifecycle actions (start/stop/restart/…) for docker containers + systemd units.
import { getContainer } from '../data/docker.repo.js';
import { runAction as systemctlAction } from '../data/systemd.repo.js';
import { HttpError } from '../lib/errors.js';

const DOCKER_ACTIONS  = new Set(['start', 'stop', 'restart', 'pause', 'unpause', 'kill']);
const SYSTEMD_ACTIONS = new Set(['start', 'stop', 'restart', 'reload', 'enable', 'disable']);

export const actionsService = {
  async run(kind, ref, action) {
    if (kind === 'docker') {
      if (!DOCKER_ACTIONS.has(action)) {
        throw HttpError.badRequest(`unsupported docker action: ${action}`);
      }
      const c = getContainer(ref);
      try { await c[action](); }
      catch (err) { throw HttpError.upstream(err.message); }
      return { ok: true, action, ref };
    }
    if (kind === 'systemd') {
      if (!SYSTEMD_ACTIONS.has(action)) {
        throw HttpError.badRequest(`unsupported systemd action: ${action}`);
      }
      try { await systemctlAction(ref, action); }
      catch (err) { throw HttpError.upstream(err.stderr?.toString().trim() || err.message); }
      return { ok: true, action, ref };
    }
    throw HttpError.badRequest(`unknown kind: ${kind}`);
  },
};
