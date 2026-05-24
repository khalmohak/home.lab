import { apiGet, apiPost, auth } from '../api/client.js';

export const authApi = {
  status: ()                   => apiGet('/auth/status'),
  login:  (username, password) => apiPost('/auth/login', { username, password }),
  logout: ()                   => apiPost('/auth/logout', {}),
  // Direct accessors for the token (some places like the Topbar want to
  // render "logged in as X" or wipe on logout without going through fetch).
  getToken: () => auth.token,
  setToken: (v) => { auth.token = v; },
};
