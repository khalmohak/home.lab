import { apiGet, apiPut, apiPost, apiDelete, API_BASE } from '../api/client.js';
import { auth } from '../api/client.js';

const enc = encodeURIComponent;

export const fsApi = {
  roots:   ()              => apiGet('/fs/roots'),
  entries: (root, path = '/') =>
    apiGet(`/fs/entries?root=${enc(root)}&path=${enc(path)}`),
  read:    (root, path)    => apiGet(`/fs/file?root=${enc(root)}&path=${enc(path)}`),
  write:   (root, path, content) =>
    apiPut('/fs/file', { root, path, content }),
  mkdir:   (root, path) => apiPost('/fs/mkdir', { root, path }),
  rename:  (root, from, to) => apiPost('/fs/rename', { root, from, to }),
  remove:  (root, path, { recursive } = {}) => apiDelete(
    `/fs/file?root=${enc(root)}&path=${enc(path)}${recursive ? '&recursive=1' : ''}`,
  ),
  // Triggers a browser download of the file. Fetches via auth-bearing fetch
  // and saves through an object URL — we can't use a plain <a download> link
  // since auth lives in a header, not a cookie.
  download: async (root, filePath) => {
    const url = `${API_BASE}/fs/download?root=${enc(root)}&path=${enc(filePath)}`;
    const headers = {};
    const token = auth.token;
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      try { const j = JSON.parse(t); throw new Error(j.error || `download ${res.status}`); }
      catch (e) { throw new Error(t || `download ${res.status}`); }
    }
    const blob = await res.blob();
    const a = document.createElement('a');
    const objUrl = URL.createObjectURL(blob);
    a.href = objUrl;
    a.download = filePath.split('/').pop() || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
  },

  // Streaming upload — fetch raw to avoid serialising a binary file as JSON.
  upload: async (root, dir, file, { onProgress } = {}) => {
    const url = `${API_BASE}/fs/upload?root=${enc(root)}&path=${enc(dir)}&name=${enc(file.name)}`;
    const headers = { 'Content-Type': 'application/octet-stream' };
    const token = auth.token;
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(url, { method: 'POST', body: file, headers });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      try { const j = JSON.parse(t); throw new Error(j.error || `upload ${res.status}`); }
      catch (e) { throw new Error(t || `upload ${res.status}`); }
    }
    return res.json();
  },
};
