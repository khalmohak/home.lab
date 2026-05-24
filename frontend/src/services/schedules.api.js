import { apiGet, apiPost, apiPut, apiDelete } from '../api/client.js';

const enc = encodeURIComponent;

export const schedulesApi = {
  list:    ()                            => apiGet('/schedules'),
  preview: (expression, count = 5)       => apiGet(`/schedules/preview?expression=${enc(expression)}&count=${count}`),

  // Create a new homelab-managed drop-in (/etc/cron.d/homelab-<slug>).
  create:  (body)                        => apiPost('/schedules/cron', body),

  // Edit / delete any single entry by its id (source#lineNo). Passing
  // `expectedRaw` (the original cron line) lets the backend detect on-disk
  // changes since the listing was fetched.
  updateEntry: (id, body)                => apiPut(`/schedules/entries/${enc(id)}`, body),
  deleteEntry: (id, expectedRaw)         =>
    apiDelete(`/schedules/entries/${enc(id)}`, expectedRaw != null ? { body: { expectedRaw } } : undefined),

  // Drop a whole homelab-managed file in one shot.
  removeFile: (name)                     => apiDelete(`/schedules/cron/${enc(name)}`),
};
