import { apiGet, apiPost } from '../api/client.js';

export const processesApi = {
  list:        ()           => apiGet('/processes'),
  detail:      (pid)        => apiGet(`/processes/${pid}`),
  openFiles:   (pid)        => apiGet(`/processes/${pid}/files`),
  connections: (pid)        => apiGet(`/processes/${pid}/connections`),
  signal:      (pid, signal) => apiPost(`/processes/${pid}/signal`, { signal }),
};
