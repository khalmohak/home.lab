import { apiGet, apiPost, apiPut, apiDelete } from '../api/client.js';

const enc = encodeURIComponent;
const qs  = (o) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o || {})) {
    if (v == null || v === '') continue;
    p.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const systemdApi = {
  units:        (filters)          => apiGet(`/systemd/units${qs(filters)}`),
  unit:         (name)              => apiGet(`/systemd/units/${enc(name)}`),
  unitAction:   (name, action)      => apiPost(`/systemd/units/${enc(name)}/actions`, { action }),
  unitFile:     (name)              => apiGet(`/systemd/units/${enc(name)}/file`),
  saveUnitFile: (name, content, restart) =>
    apiPut(`/systemd/units/${enc(name)}/file`, { content, restart }),
  deleteUnit:   (name)              => apiDelete(`/systemd/units/${enc(name)}/file`),

  createUnit:   (spec)              => apiPost('/systemd/units', spec),
  preview:      (spec)              => apiPost('/systemd/preview', spec),

  timers:       ()                  => apiGet('/systemd/timers'),
  daemonReload: ()                  => apiPost('/systemd/daemon-reload', {}),
};
