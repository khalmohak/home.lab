import { apiGet } from '../api/client.js';

const enc = encodeURIComponent;

export const systemApi = {
  snapshot:   () => apiGet('/system'),
  health:     () => apiGet('/health'),
  diskDetail: (mount, path = '/') =>
    apiGet(`/system/disk?mount=${enc(mount)}&path=${enc(path)}`),
};
