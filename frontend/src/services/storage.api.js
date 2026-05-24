import { apiGet, apiPost, apiDelete, API_BASE } from '../api/client.js';

const enc = encodeURIComponent;

export const storageApi = {
  listVolumes:    ()                    => apiGet('/storage/volumes'),
  inspectVolume:  (name)                => apiGet(`/storage/volumes/${enc(name)}`),
  removeVolume:   (name, { force } = {}) =>
    apiDelete(`/storage/volumes/${enc(name)}${force ? '?force=1' : ''}`),
  pruneVolumes:   ()                    => apiPost('/storage/volumes/prune'),
};
