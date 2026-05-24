// Docker Manager API methods. Components import from this barrel — never
// from `api/client.js` directly.
import { apiGet, apiPost, apiPut, apiDelete, sseUrl, wsUrl } from '../api/client.js';

const enc = encodeURIComponent;

export const dockerApi = {
  summary: () => apiGet('/docker/summary'),

  // Containers
  listContainers: ({ stats = false } = {}) =>
    apiGet(`/docker/containers${stats ? '?stats=1' : ''}`),
  getContainer:   (id) => apiGet(`/docker/containers/${enc(id)}`),
  containerAction: (id, action) =>
    apiPost(`/docker/containers/${enc(id)}/actions`, { action }),
  containerLogsUrl: (id, { tail = 500, follow = true } = {}) =>
    sseUrl(`/services/docker:${enc(id)}/logs?tail=${tail}&follow=${follow ? 1 : 0}`),
  containerShellUrl: (id) => wsUrl(`/services/docker:${enc(id)}/shell`),

  // Images
  listImages:    ()       => apiGet('/docker/images'),
  removeImage:   (id, { force = false } = {}) =>
    apiDelete(`/docker/images/${enc(id)}${force ? '?force=1' : ''}`),
  previewImagePrune: ({ dangling = true } = {}) =>
    apiGet(`/docker/images/prune/preview${dangling ? '' : '?dangling=0'}`),
  pruneImages:   ({ dangling = true } = {}) =>
    apiPost('/docker/images/prune', { dangling }),

  // Volumes
  listVolumes:   ()       => apiGet('/docker/volumes'),
  removeVolume:  (name, { force = false } = {}) =>
    apiDelete(`/docker/volumes/${enc(name)}${force ? '?force=1' : ''}`),
  pruneVolumes:  ()       => apiPost('/docker/volumes/prune', {}),

  // Networks
  listNetworks:  ()       => apiGet('/docker/networks'),
  pruneNetworks: ()       => apiPost('/docker/networks/prune', {}),

  // Stacks
  listStacks:    ()       => apiGet('/docker/stacks'),
  getStack:      (id)     => apiGet(`/docker/stacks/${enc(id)}`),
  getStackFile:  (id)     => apiGet(`/docker/stacks/${enc(id)}/file`),
  putStackFile:  (id, content) =>
    apiPut(`/docker/stacks/${enc(id)}/file`, { content }),
  validateStack: (id, content) =>
    apiPost(`/docker/stacks/${enc(id)}/validate`, content == null ? {} : { content }),
  stackAction:   (id, action) =>
    apiPost(`/docker/stacks/${enc(id)}/actions`, { action }),
  stackActionStreamUrl: (id, action) =>
    sseUrl(`/docker/stacks/${enc(id)}/actions/stream?action=${enc(action)}`),
};
