// Barrel export for the API service layer.
// Components import from `services` (or `services/<topic>.api.js`) — never
// from `api/client.js` directly.
export { servicesApi } from './services.api.js';
export { hostsApi }    from './hosts.api.js';
export { fsApi }       from './fs.api.js';
export { systemApi }   from './system.api.js';
export { postgresApi } from './postgres.api.js';
export { settingsApi } from './settings.api.js';
export { aiApi }       from './ai.api.js';
export { authApi }     from './auth.api.js';
export { systemdApi }  from './systemd.api.js';
export { schedulesApi } from './schedules.api.js';
export { processesApi } from './processes.api.js';
export { bookmarksApi } from './bookmarks.api.js';
export { secretsApi }   from './secrets.api.js';
export { updatesApi }   from './updates.api.js';
export { storageApi }   from './storage.api.js';
export { logsApi }      from './logs.api.js';
export { dockerApi }    from './docker.api.js';

// Re-export the lower-level helpers in case a component needs a one-off
// (e.g. an as-yet-uncovered endpoint). Prefer wrapping in a service first.
export { API_BASE, ApiError, sseUrl, wsUrl } from '../api/client.js';
