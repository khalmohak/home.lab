import { apiGet, apiPut, apiDelete } from '../api/client.js';

const enc = encodeURIComponent;

export const settingsApi = {
  list:   ()                  => apiGet('/settings'),
  get:    (key)               => apiGet(`/settings/${enc(key)}`),
  set:    (key, value)        => apiPut(`/settings/${enc(key)}`, { value }),
  clear:  (key)               => apiDelete(`/settings/${enc(key)}`),
};
