import { apiGet, apiPost, apiPatch, apiDelete } from '../api/client.js';

export const secretsApi = {
  list:   ()              => apiGet('/secrets'),
  get:    (id)            => apiGet(`/secrets/${id}`),
  create: (body)          => apiPost('/secrets', body),
  update: (id, body)      => apiPatch(`/secrets/${id}`, body),
  remove: (id)            => apiDelete(`/secrets/${id}`),
};
