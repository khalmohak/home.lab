import { apiGet, apiPost, apiPatch, apiDelete } from '../api/client.js';

const enc = encodeURIComponent;

export const postgresApi = {
  // overview
  status:    ()  => apiGet('/postgres/status'),
  walInfo:   ()  => apiGet('/postgres/wal'),

  // databases
  databases: ()                       => apiGet('/postgres/databases'),
  createDb:  (body)                   => apiPost('/postgres/databases', body),
  renameDb:  (name, newName)          => apiPatch(`/postgres/databases/${enc(name)}`, { newName }),
  dropDb:    (name)                   => apiDelete(`/postgres/databases/${enc(name)}`),
  dbAction:  (name, action)           => apiPost(`/postgres/databases/${enc(name)}/actions`, { action }),

  // tables
  tables:    (db)                     => apiGet(`/postgres/databases/${enc(db)}/tables`),
  describeTable: (db, schema, table)  =>
    apiGet(`/postgres/databases/${enc(db)}/tables/${enc(schema)}/${enc(table)}`),

  // roles
  roles:        ()                    => apiGet('/postgres/roles'),
  createRole:   (body)                => apiPost('/postgres/roles', body),
  updateRole:   (name, patch)         => apiPatch(`/postgres/roles/${enc(name)}`, patch),
  dropRole:     (name)                => apiDelete(`/postgres/roles/${enc(name)}`),

  // activity
  activity:        ()                 => apiGet('/postgres/activity'),
  activityAction:  (pid, action)      => apiPost(`/postgres/activity/${pid}/actions`, { action }),

  // settings / actions
  settings:    (filter = '')          => apiGet(`/postgres/settings${filter ? `?filter=${enc(filter)}` : ''}`),
  runAction:   (action)               => apiPost('/postgres/actions', { action }),

  // queries
  query:       (body)                 => apiPost('/postgres/query', body),
  explain:     (body)                 => apiPost('/postgres/explain', body),

  // snippets
  snippets:    ()                     => apiGet('/postgres/snippets'),
  saveSnippet: (body)                 => apiPost('/postgres/snippets', body),
  updateSnippet: (id, patch)          => apiPatch(`/postgres/snippets/${id}`, patch),
  deleteSnippet: (id)                 => apiDelete(`/postgres/snippets/${id}`),

  // backups
  backups:      ()                    => apiGet('/postgres/backups'),
  createBackup: (body)                => apiPost('/postgres/backups', body),
  deleteBackup: (name)                => apiDelete(`/postgres/backups/${enc(name)}`),
};
