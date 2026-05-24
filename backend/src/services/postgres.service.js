// Postgres management — every operation the dashboard page needs.
// Talks to the native PG via the `pg` library (data/pg.repo.js).
import { pgPool, pgQuery, pgWithClient, quoteIdent, safeIdent } from '../data/pg.repo.js';
import { snippetsRepo } from '../data/snippets.repo.js';
import { config } from '../config.js';
import { settingValue } from './settings.service.js';
import { HttpError } from '../lib/errors.js';

function liveConn() {
  return {
    host: settingValue('pg.host') || config.pg.host,
    port: Number(settingValue('pg.port')) || config.pg.port,
    user: settingValue('pg.user') || config.pg.user,
  };
}

// ─── overview / status ────────────────────────────────────────────────────
async function status() {
  try {
    const v = await pgQuery(`
      SELECT version()                          AS version,
             pg_postmaster_start_time()         AS started_at,
             current_user                       AS current_user,
             (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS is_superuser
    `);
    // data_directory is superuser-only on stock Postgres; try, ignore failure.
    let dataDir = null;
    try {
      const { rows } = await pgQuery(`SELECT current_setting('data_directory') AS d`);
      dataDir = rows[0].d;
    } catch { /* not authorised */ }
    const conn = liveConn();
    return {
      ok:           true,
      version:      v.rows[0].version,
      startedAt:    v.rows[0].started_at,
      currentUser:  v.rows[0].current_user,
      isSuperuser:  v.rows[0].is_superuser,
      dataDir,
      host:         conn.host,
      port:         conn.port,
      user:         conn.user,
    };
  } catch (err) {
    const conn = liveConn();
    return { ok: false, error: err.message, host: conn.host, port: conn.port, user: conn.user };
  }
}

// ─── databases ────────────────────────────────────────────────────────────
async function listDatabases() {
  const { rows } = await pgQuery(`
    SELECT
      d.datname                                       AS name,
      pg_get_userbyid(d.datdba)                       AS owner,
      pg_encoding_to_char(d.encoding)                 AS encoding,
      d.datcollate                                    AS collate,
      d.datctype                                      AS ctype,
      pg_database_size(d.datname)                     AS size_bytes,
      (SELECT count(*) FROM pg_stat_activity
                       WHERE datname = d.datname)::int AS connections
    FROM pg_database d
    WHERE NOT d.datistemplate
    ORDER BY pg_database_size(d.datname) DESC
  `);
  return rows;
}

async function createDatabase({ name, owner }) {
  safeIdent(name);
  if (owner) safeIdent(owner);
  const ownerClause = owner ? ` OWNER ${quoteIdent(owner)}` : '';
  await pgQuery(`CREATE DATABASE ${quoteIdent(name)}${ownerClause}`);
  return { ok: true, name };
}

async function renameDatabase(name, newName) {
  await pgQuery(`ALTER DATABASE ${quoteIdent(name)} RENAME TO ${quoteIdent(newName)}`);
  return { ok: true, name: newName };
}

async function dropDatabase(name) {
  // Terminate any connections first so DROP doesn't block.
  await pgQuery(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = $1 AND pid <> pg_backend_pid()`,
    [name]
  );
  await pgQuery(`DROP DATABASE ${quoteIdent(name)}`);
  return { ok: true };
}

const DB_ACTIONS = new Set(['vacuum', 'analyze', 'vacuum_analyze', 'reindex']);
async function runDatabaseAction(name, action) {
  if (!DB_ACTIONS.has(action)) throw HttpError.badRequest(`unsupported action: ${action}`);
  safeIdent(name);
  // VACUUM cannot run inside a transaction. Use pg directly without implicit
  // tx by issuing it on a dedicated client and bypassing the pool's pre-query
  // transaction wrappers.
  const sql = {
    vacuum:         'VACUUM',
    analyze:        'ANALYZE',
    vacuum_analyze: 'VACUUM (ANALYZE)',
    reindex:        `REINDEX DATABASE ${quoteIdent(name)}`,
  }[action];
  await pgWithClient(name, async (client) => { await client.query(sql); });
  return { ok: true, action };
}

// ─── schemas / tables ─────────────────────────────────────────────────────
async function listTables(database) {
  const { rows } = await pgWithClient(database, (c) => c.query(`
    SELECT
      n.nspname                              AS schema,
      c.relname                              AS name,
      c.relkind                              AS kind,
      c.reltuples::bigint                    AS row_estimate,
      pg_total_relation_size(c.oid)          AS total_size_bytes,
      pg_relation_size(c.oid)                AS size_bytes,
      pg_indexes_size(c.oid)                 AS index_size_bytes,
      pg_get_userbyid(c.relowner)            AS owner
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r','v','m','p','f')
      AND n.nspname NOT IN ('pg_catalog','information_schema')
    ORDER BY total_size_bytes DESC NULLS LAST, n.nspname, c.relname
  `));
  return rows;
}

async function describeTable(database, schema, name) {
  safeIdent(schema); safeIdent(name);
  const cols = await pgWithClient(database, (c) => c.query(`
    SELECT column_name, data_type, is_nullable, column_default, character_maximum_length, ordinal_position
    FROM information_schema.columns
    WHERE table_schema = $1 AND table_name = $2
    ORDER BY ordinal_position
  `, [schema, name]));
  const idx = await pgWithClient(database, (c) => c.query(
    `SELECT indexname AS name, indexdef AS definition FROM pg_indexes
      WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname`,
    [schema, name]
  ));
  let exact_count = null;
  let sample = [];
  try {
    const result = await pgWithClient(database, async (c) => {
      const cnt = await c.query(`SELECT count(*)::bigint AS n FROM ${quoteIdent(schema)}.${quoteIdent(name)}`);
      const samp = await c.query(`SELECT * FROM ${quoteIdent(schema)}.${quoteIdent(name)} LIMIT 10`);
      return { cnt, samp };
    });
    exact_count = Number(result.cnt.rows[0].n);
    sample = result.samp.rows;
  } catch (err) {
    // Likely permissions or a view that can't be scanned cheaply.
    return {
      columns: cols.rows, indexes: idx.rows,
      exact_count: null, sample: [],
      sample_error: err.message,
    };
  }
  return { columns: cols.rows, indexes: idx.rows, exact_count, sample };
}

// ─── roles ────────────────────────────────────────────────────────────────
async function listRoles() {
  const { rows } = await pgQuery(`
    SELECT
      rolname             AS name,
      rolsuper            AS is_superuser,
      rolcreatedb         AS can_createdb,
      rolcreaterole       AS can_createrole,
      rolcanlogin         AS can_login,
      rolreplication      AS can_replication,
      rolconnlimit        AS conn_limit,
      rolvaliduntil       AS valid_until,
      COALESCE(ARRAY(
        SELECT r2.rolname FROM pg_auth_members m
          JOIN pg_roles r2 ON r2.oid = m.roleid
         WHERE m.member = r.oid
      ), ARRAY[]::text[])::text[] AS member_of
    FROM pg_roles r
    WHERE rolname NOT LIKE 'pg\\_%'
    ORDER BY rolname
  `);
  return rows;
}

const ATTR_FLAGS = {
  is_superuser:    ['SUPERUSER', 'NOSUPERUSER'],
  can_createdb:    ['CREATEDB',  'NOCREATEDB'],
  can_createrole:  ['CREATEROLE','NOCREATEROLE'],
  can_login:       ['LOGIN',     'NOLOGIN'],
  can_replication: ['REPLICATION','NOREPLICATION'],
};

function attrSql(attrs) {
  const out = [];
  for (const [k, [yes, no]] of Object.entries(ATTR_FLAGS)) {
    if (k in attrs) out.push(attrs[k] ? yes : no);
  }
  return out.join(' ');
}

async function createRole({ name, password, attributes = {} }) {
  safeIdent(name);
  const attrs = attrSql(attributes);
  const pwClause = password ? ` PASSWORD ${pgString(password)}` : '';
  await pgQuery(`CREATE ROLE ${quoteIdent(name)}${attrs ? ' WITH ' + attrs : ''}${pwClause}`);
  return { ok: true, name };
}

async function updateRole(name, { password, attributes }) {
  safeIdent(name);
  if (attributes && Object.keys(attributes).length) {
    const attrs = attrSql(attributes);
    if (attrs) await pgQuery(`ALTER ROLE ${quoteIdent(name)} ${attrs}`);
  }
  if (password !== undefined) {
    await pgQuery(`ALTER ROLE ${quoteIdent(name)} WITH PASSWORD ${password === null ? 'NULL' : pgString(password)}`);
  }
  return { ok: true };
}

async function dropRole(name) {
  await pgQuery(`DROP ROLE ${quoteIdent(name)}`);
  return { ok: true };
}

// Quote a string literal for SQL. pg's parameter binding doesn't work in DDL
// for things like CREATE ROLE … PASSWORD '…', so we use literal escaping.
function pgString(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

// ─── activity ─────────────────────────────────────────────────────────────
async function listActivity() {
  const { rows } = await pgQuery(`
    SELECT pid, datname, usename, application_name, client_addr::text AS client_addr,
           state, wait_event_type, wait_event,
           query_start, xact_start, backend_start,
           EXTRACT(EPOCH FROM (now() - query_start))::int AS query_secs,
           query
    FROM pg_stat_activity
    WHERE pid <> pg_backend_pid()
    ORDER BY query_start NULLS LAST
  `);
  return rows;
}

async function activityAction(pid, action) {
  const fn = action === 'cancel' ? 'pg_cancel_backend'
           : action === 'terminate' ? 'pg_terminate_backend'
           : null;
  if (!fn) throw HttpError.badRequest(`unsupported action: ${action}`);
  const { rows } = await pgQuery(`SELECT ${fn}($1::int) AS ok`, [pid]);
  return { ok: rows[0]?.ok ?? false };
}

// ─── settings & WAL ───────────────────────────────────────────────────────
const INTERESTING_SETTINGS = [
  'max_connections', 'shared_buffers', 'work_mem', 'maintenance_work_mem',
  'effective_cache_size', 'random_page_cost', 'wal_level', 'max_wal_size',
  'min_wal_size', 'checkpoint_timeout', 'archive_mode', 'archive_command',
  'log_min_duration_statement', 'log_statement', 'autovacuum',
  'autovacuum_naptime', 'listen_addresses', 'port', 'data_directory',
  'hba_file', 'config_file', 'ident_file',
];

async function listSettings({ filter = '' } = {}) {
  const params = [];
  let where = `WHERE name = ANY($1::text[])`;
  params.push(INTERESTING_SETTINGS);
  if (filter) {
    where = `WHERE name ILIKE $1`;
    params[0] = `%${filter}%`;
  }
  const { rows } = await pgQuery(`
    SELECT name, setting AS value, unit, category, short_desc, vartype, source, pending_restart, boot_val
    FROM pg_settings
    ${where}
    ORDER BY category, name
  `, params);
  return rows;
}

async function reloadConfig() {
  await pgQuery('SELECT pg_reload_conf()');
  return { ok: true };
}

async function walInfo() {
  const cur = await pgQuery('SELECT pg_current_wal_lsn() AS lsn, pg_current_wal_insert_lsn() AS insert_lsn');
  // pg_ls_waldir is superuser-only on some setups. Try, fall back to nulls.
  let dirSummary = null;
  try {
    const { rows } = await pgQuery(`
      SELECT count(*)::int AS files, COALESCE(SUM(size), 0)::bigint AS bytes
      FROM pg_ls_waldir()
    `);
    dirSummary = rows[0];
  } catch (err) { dirSummary = { error: err.message }; }
  return { ...cur.rows[0], dir: dirSummary };
}

// ─── query runner ─────────────────────────────────────────────────────────
async function runQuery({ db = config.pg.adminDb, sql }) {
  if (!sql || !sql.trim()) throw HttpError.badRequest('sql required');
  const started = Date.now();
  const result = await pgPool(db).query(sql);
  const elapsed = Date.now() - started;
  if (Array.isArray(result)) {
    // multi-statement returned an array; flatten to last result
    return shapeResult(result[result.length - 1], elapsed);
  }
  return shapeResult(result, elapsed);
}

function shapeResult(r, elapsed) {
  return {
    command:  r.command || null,
    rowCount: r.rowCount,
    elapsedMs: elapsed,
    fields:   (r.fields || []).map((f) => ({ name: f.name, dataTypeID: f.dataTypeID })),
    rows:     r.rows || [],
  };
}

async function explainQuery({ db = config.pg.adminDb, sql, analyze = false }) {
  if (!sql || !sql.trim()) throw HttpError.badRequest('sql required');
  const stripped = sql.replace(/;[\s\n]*$/, '');
  const opts = analyze ? '(ANALYZE, BUFFERS, VERBOSE, FORMAT JSON)' : '(VERBOSE, FORMAT JSON)';
  const started = Date.now();
  const { rows } = await pgPool(db).query(`EXPLAIN ${opts} ${stripped}`);
  const elapsed = Date.now() - started;
  return { plan: rows?.[0]?.['QUERY PLAN'] || rows, elapsedMs: elapsed };
}

// ─── snippets ─────────────────────────────────────────────────────────────
const snippets = {
  list: () => snippetsRepo.list(),
  create: ({ name, sql, db }) => {
    if (!name || !sql) throw HttpError.badRequest('name + sql required');
    return snippetsRepo.insert({ name, sql, db });
  },
  update: (id, patch) => {
    const existing = snippetsRepo.get(id);
    if (!existing) throw HttpError.notFound('snippet not found');
    return snippetsRepo.update(id, patch);
  },
  remove: (id) => {
    if (!snippetsRepo.get(id)) throw HttpError.notFound('snippet not found');
    snippetsRepo.remove(id);
  },
};

// ─── public surface ───────────────────────────────────────────────────────
export const postgresService = {
  status,
  // databases
  listDatabases, createDatabase, renameDatabase, dropDatabase, runDatabaseAction,
  // tables
  listTables, describeTable,
  // roles
  listRoles, createRole, updateRole, dropRole,
  // activity
  listActivity, activityAction,
  // settings / wal
  listSettings, reloadConfig, walInfo,
  // queries
  runQuery, explainQuery,
  // snippets
  snippets,
};
