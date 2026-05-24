// Service-entity API methods. Components/pages import from here, never from
// `api/client.js` directly — keeps URLs and parameter shape in one place.
import { apiGet, apiPost, apiPatch, sseUrl, API_BASE } from '../api/client.js';

const enc = encodeURIComponent;

export const servicesApi = {
  list:        ()             => apiGet('/services'),
  get:         (id)           => apiGet(`/services/${enc(id)}`),
  updateMeta:  (id, body)     => apiPatch(`/services/${enc(id)}`, body),
  runAction:   (id, action)   => apiPost(`/services/${enc(id)}/actions`, { action }),
  getConfig:   (id)           => apiGet(`/services/${enc(id)}/config`),

  // Stream URLs — consumers pass these to EventSource / WebSocket directly.
  logsUrl:  (id, { tail = 500, follow = true } = {}) =>
    sseUrl(`/services/${enc(id)}/logs?tail=${tail}&follow=${follow ? 1 : 0}`),
  shellUrl: (id) => `${API_BASE}/services/${enc(id)}/shell`,
};
