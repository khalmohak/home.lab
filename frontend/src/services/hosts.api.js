import { apiGet, apiPost, apiPatch, apiDelete } from '../api/client.js';

const enc = encodeURIComponent;

export const hostsApi = {
  list:   ()           => apiGet('/hosts'),
  get:    (id)         => apiGet(`/hosts/${enc(id)}`),
  create: (body)       => apiPost('/hosts', body),
  update: (id, patch)  => apiPatch(`/hosts/${enc(id)}`, patch),
  remove: (id)         => apiDelete(`/hosts/${enc(id)}`),
};
