import { apiGet, apiPost, apiPatch, apiDelete } from '../api/client.js';

export const bookmarksApi = {
  list:   ()              => apiGet('/bookmarks'),
  create: (body)          => apiPost('/bookmarks', body),
  update: (id, body)      => apiPatch(`/bookmarks/${id}`, body),
  remove: (id)            => apiDelete(`/bookmarks/${id}`),
};
