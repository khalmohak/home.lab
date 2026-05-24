import { apiGet, apiPost } from '../api/client.js';

const enc = encodeURIComponent;

export const updatesApi = {
  overview:        ()     => apiGet('/updates'),
  pullContainer:   (name) => apiPost(`/updates/containers/${enc(name)}/pull`),
  restartContainer:(name) => apiPost(`/updates/containers/${enc(name)}/restart`),
};
