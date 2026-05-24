import { apiGet, apiPost, apiPatch, apiDelete, sseUrl } from '../api/client.js';

const enc = encodeURIComponent;

export const logsApi = {
  // Source discovery — docker + systemd + file globs
  sources: () => apiGet('/logs/sources'),

  // Build an EventSource URL for a single (kind, ref) source. The page tails
  // multiple sources by opening one EventSource per source.
  streamUrl: (kind, ref, { tail = 500, follow = true } = {}) =>
    sseUrl(`/logs/stream?kind=${enc(kind)}&ref=${enc(ref)}&tail=${tail}&follow=${follow ? 1 : 0}`),

  // Saved views — named filter + source bundles
  listViews:   ()              => apiGet('/logs/views'),
  createView:  (body)          => apiPost('/logs/views', body),
  updateView:  (id, body)      => apiPatch(`/logs/views/${id}`, body),
  deleteView:  (id)            => apiDelete(`/logs/views/${id}`),
};
