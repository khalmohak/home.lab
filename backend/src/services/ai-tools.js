// Tool registry for the AI agent. Single source of truth for what the agent
// can call. Each tool declares:
//   - description: shown to the model
//   - schema:      zod schema for arguments
//   - policy:      'auto'    → executes without confirmation
//                  'confirm' → UI must approve before invocation (slice 3)
//                  'deny'    → never exposed to the model
//   - handler:     async (args) => any-json-serializable value
//
// Slice 2 wires read-only inspection tools (services/logs/processes/pg/
// secrets/file-read) plus a denylisted read-only run_shell, plus memory
// tools so the agent can persist things across turns. All policy: 'auto'.

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { spawn } from 'node:child_process';
import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import net from 'node:net';
import { aiGraph }            from '../data/ai-graph.js';
import { aiToolErrorsRepo }   from '../data/ai-tool-errors.repo.js';
import { systemService }      from './system.service.js';
import { servicesService }    from './services.service.js';
import { postgresService }    from './postgres.service.js';
import { processesService }   from './processes.service.js';
import { secretsService }     from './secrets.service.js';
import { logsService }        from './logs.service.js';
import { actionsService }     from './actions.service.js';
import { dockerService }      from './docker.service.js';
import { composeService }     from './compose.service.js';
import { systemdService }     from './systemd-mgmt.service.js';

// ─── small helpers ────────────────────────────────────────────────────────
function truncate(text, max = 16_000) {
  if (typeof text !== 'string') return text;
  if (text.length <= max) return text;
  return text.slice(0, max) + `\n…[truncated ${text.length - max} bytes]`;
}

// ─── memory ───────────────────────────────────────────────────────────────
async function handleMemorySave({ key, content, tags }) {
  const created = await aiGraph.createMemory({ key, content, tags: tags || [] });
  return { saved: true, id: created.id, key: created.key };
}

async function handleMemorySearch({ query, tag, limit }) {
  const rows = await aiGraph.listMemories({ search: query, tag, limit: limit || 20 });
  return { count: rows.length, memories: rows };
}

// ─── system + services ───────────────────────────────────────────────────
async function handleSystemSnapshot() {
  return systemService.snapshot();
}

async function handleListServices() {
  const v = await servicesService.list();
  // Strip the bulky `meta` blob from each — tool output should be lean.
  const services = v.services.map((s) => ({
    id: s.id, kind: s.kind, ref: s.ref, name: s.name,
    status: s.status, category: s.category, url: s.url,
  }));
  return { counts: v.counts, services };
}

async function handleServiceStatus({ id }) {
  return servicesService.get(id);
}

async function handleReadLogs({ kind, ref, lines }) {
  const tail = Math.min(Math.max(1, lines || 200), 2000);
  return new Promise((resolve, reject) => {
    let proc;
    try {
      proc = logsService.stream(kind, ref, { tail, follow: false });
    } catch (err) {
      return reject(err);
    }
    let stdout = '';
    let stderr = '';
    const STDOUT_CAP = 32_000;
    const STDERR_CAP = 4_000;
    proc.stdout?.on('data', (chunk) => {
      if (stdout.length < STDOUT_CAP) stdout += chunk.toString();
    });
    proc.stderr?.on('data', (chunk) => {
      if (stderr.length < STDERR_CAP) stderr += chunk.toString();
    });
    const timer = setTimeout(() => {
      try { proc.kill(); } catch {}
    }, 10_000);
    proc.on('exit', (code) => {
      clearTimeout(timer);
      resolve({
        kind, ref, lines: tail,
        stdout: truncate(stdout, STDOUT_CAP),
        stderr: truncate(stderr, STDERR_CAP),
        exitCode: code,
      });
    });
  });
}

// ─── processes ────────────────────────────────────────────────────────────
async function handleTopProcesses({ limit, sortBy }) {
  // processesService.list returns { procs, summary } — not a flat array.
  const { procs = [], summary = {} } = await processesService.list();
  const sorted = [...procs].sort((a, b) => {
    if (sortBy === 'memory') return (b.memRss || 0) - (a.memRss || 0);
    return (b.cpu || 0) - (a.cpu || 0);
  });
  return {
    total:  procs.length,
    sortBy: sortBy || 'cpu',
    summary,
    processes: sorted.slice(0, Math.min(limit || 20, 100)).map((p) => ({
      pid: p.pid, name: p.name, user: p.user, cpu: p.cpu,
      memRss: p.memRss, threads: p.threads, container: p.container,
      cmdline: p.cmdline?.slice(0, 200),
    })),
  };
}

async function handleListeningPorts() {
  const result = await processesService.connections();
  // connections() may return either an array or { sockets, ... } depending
  // on the service version — normalise both shapes for the model.
  if (Array.isArray(result)) return { count: result.length, sockets: result };
  return result;
}

// ─── postgres ────────────────────────────────────────────────────────────
// Only SELECT/WITH/EXPLAIN/SHOW/TABLE/VALUES are allowed. Multi-statement
// queries (a stray ; in the middle) are rejected to prevent piggybacked
// writes. EXPLAIN ANALYZE on a write statement would still mutate, so we
// also reject EXPLAIN whose inner statement is not a read.
const PG_READ_RE = /^\s*(SELECT|WITH|SHOW|TABLE|VALUES|EXPLAIN)\b/i;
const PG_EXPLAIN_INNER_RE = /^\s*EXPLAIN\s+(\(.*?\)\s+)?(ANALYZE\s+)?(SELECT|WITH|TABLE|VALUES|SHOW)\b/i;

function validateReadOnlySql(sql) {
  const trimmed = sql.trim().replace(/;+\s*$/, ''); // strip trailing ;
  if (trimmed.includes(';')) {
    return 'sql contains a `;` in the middle — only a single read-only statement is allowed';
  }
  if (!PG_READ_RE.test(trimmed)) {
    return 'sql must start with SELECT / WITH / SHOW / TABLE / VALUES / EXPLAIN';
  }
  if (/^\s*EXPLAIN\b/i.test(trimmed) && !PG_EXPLAIN_INNER_RE.test(trimmed)) {
    return 'EXPLAIN target must be a read-only statement';
  }
  return null;
}

async function handlePgQuery({ sql, db }) {
  const reason = validateReadOnlySql(sql);
  if (reason) return { error: reason };
  const result = await postgresService.runQuery({ sql, db });
  // shapeResult in postgres.service.js returns { columns, rows, rowCount, elapsedMs }
  const rows = result.rows || [];
  const trimmedRows = rows.length > 500 ? rows.slice(0, 500) : rows;
  return {
    db: db || 'postgres',
    columns: result.columns,
    rowCount: result.rowCount,
    truncated: rows.length > 500,
    rows: trimmedRows,
    elapsedMs: result.elapsedMs,
  };
}

// ─── file read ───────────────────────────────────────────────────────────
async function handleReadFile({ path, max_bytes }) {
  const cap = Math.min(max_bytes || 32_768, 262_144); // hard ceiling 256KB
  const st = await stat(path).catch((e) => { throw new Error(`stat failed: ${e.message}`); });
  if (st.isDirectory()) return { error: `${path} is a directory; use run_shell with \`ls\` instead` };
  const fh = await readFile(path).catch((e) => { throw new Error(`read failed: ${e.message}`); });
  const truncated = fh.length > cap;
  const buf = truncated ? fh.subarray(0, cap) : fh;
  // Best-effort utf8 — if the file isn't text the model can still see the
  // bytes as escaped utf-8.
  return {
    path,
    sizeBytes: st.size,
    truncated,
    content: buf.toString('utf8'),
  };
}

// ─── secrets ─────────────────────────────────────────────────────────────
function handleListSecrets() {
  // Names + categories + tags only — no values. (secret_get returns plaintext
  // per the slice 1 policy decision.)
  return secretsService.list().map(({ value, ...rest }) => rest);
}

function handleSecretGet({ name }) {
  const all = secretsService.list();
  const hit = all.find((s) => s.name === name);
  if (!hit) return { error: `secret "${name}" not found` };
  return secretsService.get(hit.id);
}

// ─── read-only shell ─────────────────────────────────────────────────────
// Pragmatic: shell=true so pipes/redirects work, but reject anything that
// matches a destructive pattern. Tight timeout + output cap to keep things
// well-behaved.
const SHELL_DENY = [
  /\brm\b/i, /\bdd\s+(if|of)=/i, /\bmkfs\./i, /\bshred\b/i, /\bwipefs\b/i,
  /\bmv\s/i, /\bchmod\s/i, /\bchown\s/i, /\bchgrp\s/i,
  /\bmkdir\s/i, /\brmdir\s/i, /\bln\s/i, /\bunlink\s/i, /\btruncate\s/i,
  /\bkill\s/i, /\bpkill\s/i, /\bkillall\s/i,
  /\bsystemctl\s+(start|stop|restart|reload|enable|disable|mask|unmask|edit|kill)\b/i,
  /\bservice\s+\S+\s+(start|stop|restart|reload)\b/i,
  /\bdocker\s+(stop|start|kill|restart|rm\b|run\s|build|exec|pull|push|create|update|rename|tag|commit|save|load|import|attach|prune)/i,
  /\bdocker[- ]compose\s+(up|down|stop|start|restart|kill|rm\b|build|pull|exec|run|create)/i,
  /\b(apt|apt-get)\s+(install|remove|upgrade|update|purge|autoremove)\b/i,
  /\bnpm\s+(install|i\b|uninstall|publish|run\b)/i,
  /\bpip[3]?\s+(install|uninstall)\b/i,
  /\b(reboot|shutdown|halt|poweroff|init\s+[06])\b/i,
  /\bdrop\s+(database|table|role|schema|index|sequence|view)\b/i,
  /\btruncate\s+table\b/i,
  /\bmount\s/i, /\bumount\s/i,
  /\bcrontab\s+(-e|-r|-i\b)/i,
  /\b(iptables|nft)\s+/i,
  /\bufw\s+(allow|deny|delete|insert|reset|enable|disable)\b/i,
  /\b(curl|wget)\b[^|]*\s(-o|--output|-O|--output-document)\s/i,
  />\s*\/(?!tmp\/|dev\/null\b|dev\/stderr\b|dev\/stdout\b)/,
  />>\s*\/(?!tmp\/|dev\/null\b|dev\/stderr\b|dev\/stdout\b)/,
  /\btee\s+(?!-a\s+)?(?!\/tmp\/|\/dev\/null)/i,
  /\b(nc|ncat)\s.*\s-l\b/i,
];

function denyReason(cmd) {
  for (const re of SHELL_DENY) {
    if (re.test(cmd)) return `command matches destructive pattern ${re}`;
  }
  return null;
}

async function handleRunShell({ command, timeout_seconds, cwd }) {
  const reject = denyReason(command);
  if (reject) {
    return {
      error: 'rejected by read-only policy',
      detail: reject,
      hint:   'this is the read-only shell; use run_shell_mutate (which prompts for user approval) for mutations',
    };
  }
  return runShellRaw({ command, timeout_seconds, cwd });
}

async function handleRunShellMutate({ command, timeout_seconds, cwd }) {
  // No denylist here — approval is the gate. Caller (the agent loop) will
  // have already obtained the user's consent before reaching this handler.
  return runShellRaw({ command, timeout_seconds, cwd });
}

function runShellRaw({ command, timeout_seconds, cwd }) {
  const timeoutMs = Math.min(Math.max(1, timeout_seconds || 30), 120) * 1000;
  const workdir   = cwd || '/home/mohak';
  return new Promise((resolve) => {
    const proc = spawn('bash', ['-lc', command], {
      cwd: workdir,
      env: { ...process.env, PAGER: 'cat' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { proc.kill('SIGKILL'); } catch {}
    }, timeoutMs);
    proc.stdout.on('data', (d) => { if (stdout.length < 64_000) stdout += d.toString(); });
    proc.stderr.on('data', (d) => { if (stderr.length < 16_000) stderr += d.toString(); });
    proc.on('error', (e) => {
      clearTimeout(timer);
      resolve({ error: `spawn failed: ${e.message}`, command, cwd: workdir });
    });
    proc.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({
        command, cwd: workdir,
        exitCode: code,
        signal:   signal || null,
        timedOut,
        stdout: truncate(stdout, 16_000),
        stderr: truncate(stderr, 4_000),
      });
    });
  });
}

// ─── shared helper: spawn-with-timeout for direct argv calls ─────────────
// Used by grep_files, journalctl_search, disk_usage, git_*. Unlike
// runShellRaw above, this takes an exact argv (no shell interpolation) so
// the model can't accidentally inject metacharacters into a "safe" tool.
function runCmd(argv, { timeoutMs = 15_000, cwd, env, maxStdout = 32_000, maxStderr = 4_000 } = {}) {
  return new Promise((resolve) => {
    const [bin, ...args] = argv;
    let proc;
    try {
      proc = spawn(bin, args, {
        cwd: cwd || '/',
        env: env || { ...process.env, PAGER: 'cat' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      return resolve({ error: `spawn ${bin} failed: ${e.message}` });
    }
    let stdout = '', stderr = '', timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { proc.kill('SIGKILL'); } catch {}
    }, timeoutMs);
    proc.stdout.on('data', (d) => { if (stdout.length < maxStdout * 2) stdout += d.toString(); });
    proc.stderr.on('data', (d) => { if (stderr.length < maxStderr * 2) stderr += d.toString(); });
    proc.on('error', (e) => {
      clearTimeout(timer);
      resolve({ error: `spawn ${bin} failed: ${e.message}` });
    });
    proc.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({
        exitCode: code,
        signal:   signal || null,
        timedOut,
        stdout:   truncate(stdout, maxStdout),
        stderr:   truncate(stderr, maxStderr),
      });
    });
  });
}

// ─── postgres deep-dives ─────────────────────────────────────────────────
async function handlePgListDatabases() {
  const databases = await postgresService.listDatabases();
  return { count: databases.length, databases };
}

async function handlePgListTables({ db }) {
  if (!db) return { error: 'db required (database name from pg_list_databases)' };
  const rows = await postgresService.listTables(db);
  return { db, count: rows.length, tables: rows };
}

async function handlePgDescribeTable({ db, schema, name }) {
  if (!db || !name) return { error: 'db and name are required' };
  return postgresService.describeTable(db, schema || 'public', name);
}

// ─── docker ──────────────────────────────────────────────────────────────
async function handleDockerInspect({ ref }) {
  return dockerService.getContainer(ref);
}

async function handleDockerStats({ ref }) {
  const all = await dockerService.listContainers({ withStats: true });
  if (!ref) return { count: all.length, containers: all };
  const re = new RegExp(ref, 'i');
  const matched = all.filter((c) => re.test(c.name || '') || re.test(c.id || ''));
  return { count: matched.length, containers: matched };
}

// ─── compose ─────────────────────────────────────────────────────────────
async function handleComposeListStacks() {
  const stacks = await composeService.listStacks();
  return { count: stacks.length, stacks };
}

async function handleComposeGetStack({ id, include_file }) {
  const stack = await composeService.getStack(id);
  if (!include_file) return stack;
  try {
    const file = await composeService.readFile(id);
    return { ...stack, file };
  } catch (e) {
    return { ...stack, file_error: e.message };
  }
}

async function handleComposeAction({ id, action }) {
  const res = await composeService.runActionCapture(id, action, { timeoutMs: 120_000 });
  return res.result || res;
}

// ─── systemd ─────────────────────────────────────────────────────────────
async function handleSystemdListFailed() {
  const v = await systemdService.browse({ states: ['failed'] });
  const units = Array.isArray(v) ? v : (v.units || []);
  return { count: units.length, units };
}

async function handleSystemdUnitDetail({ unit }) {
  return systemdService.detail(unit);
}

// ─── filesystem deep ─────────────────────────────────────────────────────
async function handleListDir({ path, max_entries }) {
  const lim = Math.min(Math.max(1, max_entries || 200), 1000);
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch (e) {
    return { error: e.message, path };
  }
  const sliced = entries.slice(0, lim);
  const out = await Promise.all(sliced.map(async (e) => {
    const full = `${path.replace(/\/$/, '')}/${e.name}`;
    let st = null;
    try { st = await stat(full); } catch {}
    return {
      name:  e.name,
      type:  e.isSymbolicLink() ? 'symlink' : e.isDirectory() ? 'dir' : 'file',
      size:  st?.size ?? null,
      mtime: st?.mtimeMs ? Math.floor(st.mtimeMs / 1000) : null,
    };
  }));
  return { path, total: entries.length, returned: out.length, entries: out };
}

async function handleGrepFiles({ pattern, path, max_matches, case_sensitive, include_glob, exclude_glob }) {
  if (!pattern || !path) return { error: 'pattern and path are required' };
  const args = ['-RIn', '--color=never'];
  if (!case_sensitive) args.push('-i');
  if (include_glob)    args.push('--include', include_glob);
  if (exclude_glob)    args.push('--exclude', exclude_glob);
  args.push('-e', pattern, path);
  const r = await runCmd(['grep', ...args], { timeoutMs: 20_000, maxStdout: 48_000 });
  if (r.error)        return r;
  if (r.exitCode === 1) return { pattern, path, total: 0, matches: [] };
  if (r.exitCode != null && r.exitCode > 1) {
    return { error: `grep exit ${r.exitCode}`, stderr: r.stderr };
  }
  const lines = r.stdout.split('\n').filter(Boolean);
  const max   = Math.min(Math.max(1, max_matches || 200), 2000);
  return {
    pattern, path,
    total:     lines.length,
    matches:   lines.slice(0, max),
    truncated: lines.length > max,
  };
}

// ─── http ────────────────────────────────────────────────────────────────
async function handleHttpRequest({ url, method, headers, body, timeout_seconds }) {
  const m = (method || 'GET').toUpperCase();
  const timeoutMs = Math.min(Math.max(1, timeout_seconds || 15), 60) * 1000;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const reqHeaders = { ...(headers || {}) };
    const opts = { method: m, headers: reqHeaders, signal: ctrl.signal };
    if (body != null && m !== 'GET' && m !== 'HEAD') {
      opts.body = typeof body === 'string' ? body : JSON.stringify(body);
      const hasCT = Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'content-type');
      if (!hasCT) reqHeaders['Content-Type'] = 'application/json';
    }
    const res  = await fetch(url, opts);
    const ct   = res.headers.get('content-type') || '';
    const text = await res.text();
    let parsedBody;
    if (ct.includes('application/json')) {
      try { parsedBody = JSON.parse(text); } catch { parsedBody = text; }
    } else {
      parsedBody = truncate(text, 32_000);
    }
    return {
      url, method: m,
      status:     res.status,
      statusText: res.statusText,
      headers:    Object.fromEntries(res.headers),
      body:       parsedBody,
    };
  } catch (e) {
    return { error: e.name === 'AbortError' ? `timeout after ${timeoutMs}ms` : e.message, url, method: m };
  } finally {
    clearTimeout(t);
  }
}

// ─── network reachability ────────────────────────────────────────────────
function handleNetworkCheck({ host, port, timeout_seconds }) {
  if (!host || !port) return Promise.resolve({ error: 'host and port required' });
  const timeoutMs = Math.min(Math.max(1, timeout_seconds || 3), 30) * 1000;
  return new Promise((resolve) => {
    const start = Date.now();
    const sock  = net.createConnection({ host, port: Number(port) });
    const timer = setTimeout(() => {
      try { sock.destroy(); } catch {}
      resolve({ ok: false, host, port, error: `timeout after ${timeoutMs}ms` });
    }, timeoutMs);
    sock.once('connect', () => {
      clearTimeout(timer);
      const ms = Date.now() - start;
      try { sock.end(); } catch {}
      resolve({ ok: true, host, port, latency_ms: ms });
    });
    sock.once('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, host, port, error: e.message });
    });
  });
}

// ─── journalctl ──────────────────────────────────────────────────────────
async function handleJournalctlSearch({ unit, since, until, priority, grep, lines }) {
  const args = ['--no-pager', '-o', 'short-iso'];
  if (unit)     args.push('-u', unit);
  if (since)    args.push('--since', since);
  if (until)    args.push('--until', until);
  if (priority != null) args.push('-p', String(priority));
  if (grep)     args.push('-g', grep);
  args.push('-n', String(Math.min(Math.max(1, lines || 200), 2000)));
  const r = await runCmd(['journalctl', ...args], { timeoutMs: 25_000, maxStdout: 64_000 });
  if (r.error) return r;
  if (r.exitCode !== 0 && r.exitCode != null) {
    return { error: `journalctl exit ${r.exitCode}`, stderr: r.stderr };
  }
  const out = r.stdout.split('\n').filter(Boolean);
  return { count: out.length, lines: out };
}

// ─── disk usage ──────────────────────────────────────────────────────────
async function handleDiskUsage({ path, depth }) {
  if (!path) return { error: 'path required' };
  const d = Math.min(Math.max(0, depth ?? 1), 4);
  const r = await runCmd(['du', '-h', `--max-depth=${d}`, '-x', path], { timeoutMs: 30_000, maxStdout: 64_000 });
  if (r.error) return r;
  if (r.exitCode !== 0 && !r.stdout) {
    return { error: `du exit ${r.exitCode}`, stderr: r.stderr };
  }
  const rows = r.stdout.split('\n').filter(Boolean).map((line) => {
    const tab = line.indexOf('\t');
    if (tab < 0) return { raw: line };
    return { size: line.slice(0, tab), path: line.slice(tab + 1) };
  });
  return { root: path, depth: d, entries: rows };
}

// ─── git ─────────────────────────────────────────────────────────────────
async function handleGitStatus({ repo }) {
  if (!repo) return { error: 'repo path required' };
  const r = await runCmd(['git', '-C', repo, 'status', '--porcelain=v2', '--branch'], { timeoutMs: 10_000 });
  if (r.error) return r;
  if (r.exitCode !== 0) return { error: `git exit ${r.exitCode}`, stderr: r.stderr };
  const lines    = r.stdout.split('\n').filter(Boolean);
  const branch   = lines.find((l) => l.startsWith('# branch.head'))?.split(' ').pop() || null;
  const upstream = lines.find((l) => l.startsWith('# branch.upstream'))?.split(' ').pop() || null;
  const ab       = lines.find((l) => l.startsWith('# branch.ab'))?.match(/\+(\d+) -(\d+)/);
  const changed  = lines.filter((l) => !l.startsWith('#'));
  return {
    repo,
    branch,
    upstream,
    ahead:   ab ? Number(ab[1]) : 0,
    behind:  ab ? Number(ab[2]) : 0,
    clean:   changed.length === 0,
    changed,
  };
}

async function handleGitLog({ repo, limit, since, until, pattern }) {
  if (!repo) return { error: 'repo path required' };
  const args = ['-C', repo, 'log', `-n${Math.min(Math.max(1, limit || 20), 200)}`, '--pretty=format:%H|%cI|%an|%s'];
  if (since)   args.push(`--since=${since}`);
  if (until)   args.push(`--until=${until}`);
  if (pattern) args.push(`--grep=${pattern}`);
  const r = await runCmd(['git', ...args], { timeoutMs: 15_000, maxStdout: 48_000 });
  if (r.error) return r;
  if (r.exitCode !== 0) return { error: `git exit ${r.exitCode}`, stderr: r.stderr };
  const commits = r.stdout.split('\n').filter(Boolean).map((line) => {
    const [hash, date, author, ...subj] = line.split('|');
    return { hash: hash.slice(0, 10), date, author, subject: subj.join('|') };
  });
  return { repo, count: commits.length, commits };
}

// ─── registry ────────────────────────────────────────────────────────────
export const toolRegistry = {
  get_server_time: {
    description:
      "Return the dashboard server's current time as ISO 8601 and unix seconds. " +
      'Cheap; use to ground anything time-sensitive.',
    schema: z.object({}),
    policy: 'auto',
    handler: async () => ({ iso: new Date().toISOString(), unix: Math.floor(Date.now() / 1000) }),
  },

  // ── memory
  memory_save: {
    description:
      'Save a short fact you want to remember across conversations. Use when ' +
      "you learn something durable about the user's setup (e.g. \"n8n uses " +
      'the postgres on host port 5433"). The user reviews/edits memories in the UI.',
    schema: z.object({
      key:     z.string().min(1).describe('short slug for the memory, e.g. "n8n-db"'),
      content: z.string().min(1).describe('the fact itself, one or two sentences'),
      tags:    z.array(z.string()).optional().describe('optional tags for filtering'),
    }),
    policy: 'auto',
    handler: handleMemorySave,
  },

  memory_search: {
    description:
      'Search previously-saved memories. Returns memories matching a substring ' +
      'in key/content or a tag. Call this when the user asks something you might ' +
      'have notes on, or at the start of a new conversation if the topic is familiar.',
    schema: z.object({
      query: z.string().optional().describe('substring to match in key or content'),
      tag:   z.string().optional().describe('return only memories with this tag'),
      limit: z.number().int().positive().max(50).optional(),
    }),
    policy: 'auto',
    handler: handleMemorySearch,
  },

  // ── system + services
  system_snapshot: {
    description:
      'Return the full live host snapshot: cpu, ram, disks, network, top procs. ' +
      'Heavier than the live-state block in the system prompt — call when you ' +
      'need a fresh, deeper read.',
    schema: z.object({}),
    policy: 'auto',
    handler: handleSystemSnapshot,
  },

  list_services: {
    description:
      'List all discovered services (docker containers + systemd units) with ' +
      'status and category. Lean output (no meta blob).',
    schema: z.object({}),
    policy: 'auto',
    handler: handleListServices,
  },

  service_status: {
    description:
      'Get detailed live status for one service by id (usually "<kind>:<ref>", ' +
      'e.g. "docker:n8n" or "systemd:postgresql.service"). Use after list_services ' +
      'when the user asks about a specific service.',
    schema: z.object({
      id: z.string().min(1).describe('service id as returned by list_services'),
    }),
    policy: 'auto',
    handler: handleServiceStatus,
  },

  read_logs: {
    description:
      'Read the last N lines of logs from a docker container or systemd unit. ' +
      'kind: "docker" → ref is container name. kind: "systemd" → ref is unit ' +
      "name (e.g. \"postgresql.service\"). Doesn't follow — returns a snapshot.",
    schema: z.object({
      kind:  z.enum(['docker', 'systemd']),
      ref:   z.string().min(1),
      lines: z.number().int().positive().max(2000).optional().describe('default 200'),
    }),
    policy: 'auto',
    handler: handleReadLogs,
  },

  docker_inspect: {
    description:
      'Full live config of a single docker container — image, env, mounts, ' +
      'networks, healthcheck, restart policy, command, labels. Use when ' +
      "list_services / service_status isn't enough (e.g. \"what env vars does " +
      'n8n have?", "what volume is jellyfin using?").',
    schema: z.object({
      ref: z.string().min(1).describe('container name or id (e.g. "n8n" or "homelab-backend")'),
    }),
    policy: 'auto',
    handler: handleDockerInspect,
  },

  docker_stats: {
    description:
      'Point-in-time CPU / memory / network / block I/O stats for docker ' +
      'containers. Pass `ref` to filter (case-insensitive regex on name + id); ' +
      'omit to get all. Heavier than list_services — call when you need actual ' +
      'numbers, not just up/down state.',
    schema: z.object({
      ref: z.string().optional().describe('regex matched against container name + id; omit for all'),
    }),
    policy: 'auto',
    handler: handleDockerStats,
  },

  compose_list_stacks: {
    description:
      'List every docker-compose stack discovered on the host (under /opt/stacks, ' +
      '/home/mohak, /srv, etc) — name, compose-file path, running state, service ' +
      'count, and the constituent containers. Call before compose_get_stack / ' +
      'compose_action.',
    schema: z.object({}),
    policy: 'auto',
    handler: handleComposeListStacks,
  },

  compose_get_stack: {
    description:
      'Get details for one compose stack by id (from compose_list_stacks). Pass ' +
      '`include_file=true` to also return the verbatim compose-file text (handy ' +
      'before suggesting an edit).',
    schema: z.object({
      id:           z.string().min(1).describe('stack id from compose_list_stacks'),
      include_file: z.boolean().optional().describe('include the compose YAML body'),
    }),
    policy: 'auto',
    handler: handleComposeGetStack,
  },

  top_processes: {
    description:
      'List top processes by CPU or memory. Maps host pids → container (via ' +
      'cgroup) when applicable.',
    schema: z.object({
      limit:  z.number().int().positive().max(100).optional().describe('default 20'),
      sortBy: z.enum(['cpu', 'memory']).optional().describe('default cpu'),
    }),
    policy: 'auto',
    handler: handleTopProcesses,
  },

  listening_ports: {
    description:
      'List every TCP listening socket on the host, mapped to the owning pid + ' +
      'container when known. Useful for "what is on port X?" questions.',
    schema: z.object({}),
    policy: 'auto',
    handler: handleListeningPorts,
  },

  // ── postgres deep-dives
  pg_list_databases: {
    description:
      'List every database on the postgres instance with size, owner, encoding ' +
      'and connection counts. Cheap. Call before pg_list_tables when you need ' +
      "to know what databases exist; you can't `\\l` from pg_query.",
    schema: z.object({}),
    policy: 'auto',
    handler: handlePgListDatabases,
  },

  pg_list_tables: {
    description:
      'List every table / view / matview in a database with schema, kind, ' +
      'row-estimate (from pg_class.reltuples — not exact), and total/index sizes. ' +
      'Use this instead of crafting information_schema queries. Returns all ' +
      'user-schemas (excludes pg_catalog/information_schema).',
    schema: z.object({
      db: z.string().min(1).describe('database name (from pg_list_databases)'),
    }),
    policy: 'auto',
    handler: handlePgListTables,
  },

  pg_describe_table: {
    description:
      'Describe a postgres table — columns (name, type, nullability, default), ' +
      'indexes, and (where cheap) an exact row count. Use after pg_list_tables ' +
      'when you need column-level detail before writing a pg_query.',
    schema: z.object({
      db:     z.string().min(1).describe('database name'),
      schema: z.string().optional().describe('schema name; defaults to "public"'),
      name:   z.string().min(1).describe('table name'),
    }),
    policy: 'auto',
    handler: handlePgDescribeTable,
  },

  pg_query: {
    description:
      'Run a read-only SQL query against postgres. SELECT/WITH/SHOW/TABLE/VALUES/' +
      'EXPLAIN only. Multi-statement is rejected. Defaults to the admin db; pass ' +
      '`db` to target another. Use this before suggesting any pg debugging steps.',
    schema: z.object({
      sql: z.string().min(1),
      db:  z.string().optional().describe('database name; defaults to the admin db'),
    }),
    policy: 'auto',
    handler: handlePgQuery,
  },

  // ── filesystem
  read_file: {
    description:
      'Read a text file from the filesystem (host root mounted at /host/rootfs, ' +
      "container fs at /). Capped at 256 KB; pass `max_bytes` to lower. Don't " +
      'use on binaries.',
    schema: z.object({
      path:      z.string().min(1),
      max_bytes: z.number().int().positive().max(262144).optional().describe('default 32 KB'),
    }),
    policy: 'auto',
    handler: handleReadFile,
  },

  list_dir: {
    description:
      'List the entries of a directory with type (file/dir/symlink), size in ' +
      'bytes, and mtime (unix seconds). Host root is mounted at /host/rootfs; ' +
      "the container fs is at /. Cheap, doesn't recurse.",
    schema: z.object({
      path:        z.string().min(1).describe('absolute directory path'),
      max_entries: z.number().int().positive().max(1000).optional().describe('default 200'),
    }),
    policy: 'auto',
    handler: handleListDir,
  },

  grep_files: {
    description:
      'Recursively grep for a regex across a directory tree. Uses GNU grep ' +
      '(-RIn): line numbers + filenames, skips binaries. Use `include_glob` ' +
      "(e.g. \"*.yml\") to restrict file types. Prefer this over run_shell when " +
      "all you want is text search.",
    schema: z.object({
      pattern:        z.string().min(1).describe('regex (basic POSIX) to search for'),
      path:           z.string().min(1).describe('root directory to search'),
      case_sensitive: z.boolean().optional().describe('default false'),
      include_glob:   z.string().optional().describe('shell glob, e.g. "*.conf"'),
      exclude_glob:   z.string().optional().describe('shell glob to exclude'),
      max_matches:    z.number().int().positive().max(2000).optional().describe('default 200'),
    }),
    policy: 'auto',
    handler: handleGrepFiles,
  },

  // ── systemd deep
  systemd_list_failed: {
    description:
      'List all systemd units currently in the failed state. Great quick triage ' +
      'tool — call this when the user says "something is broken" or "why is X down".',
    schema: z.object({}),
    policy: 'auto',
    handler: handleSystemdListFailed,
  },

  systemd_unit_detail: {
    description:
      "Get the full per-unit detail (ExecStart, Restart policy, fragment path, " +
      "WorkingDirectory, dependencies, current state). Use after systemd_list_failed " +
      "or list_services when you need to know how a unit is wired up.",
    schema: z.object({
      unit: z.string().min(1).describe('unit name, e.g. "postgresql.service"'),
    }),
    policy: 'auto',
    handler: handleSystemdUnitDetail,
  },

  // ── network
  network_check: {
    description:
      'TCP-dial a host:port from inside the dashboard backend container to test ' +
      'reachability + latency. Returns ok + latency_ms or an error. Use when ' +
      'the user asks "is X up?" / "can we reach Y?" / "is the port open?". For ' +
      'HTTP-level checks use http_get instead.',
    schema: z.object({
      host:            z.string().min(1).describe('hostname or IP'),
      port:            z.number().int().min(1).max(65535),
      timeout_seconds: z.number().int().positive().max(30).optional().describe('default 3'),
    }),
    policy: 'auto',
    handler: handleNetworkCheck,
  },

  http_get: {
    description:
      'GET an HTTP(S) URL and return status, headers, and body. JSON bodies are ' +
      'parsed; other content-types come back as text (truncated at 32 KB). Use ' +
      'this to inspect local service APIs (n8n /healthz, jellyfin /System/Info, ' +
      "etc.). For non-GET methods use http_request (which prompts the user).",
    schema: z.object({
      url:             z.string().url(),
      headers:         z.record(z.string()).optional().describe('extra request headers'),
      timeout_seconds: z.number().int().positive().max(60).optional().describe('default 15'),
    }),
    policy: 'auto',
    handler: ({ url, headers, timeout_seconds }) =>
      handleHttpRequest({ url, method: 'GET', headers, timeout_seconds }),
  },

  // ── logs / journal
  journalctl_search: {
    description:
      'Search systemd journal logs with filters: unit, time window (since/until ' +
      'in journalctl-friendly form like "1 hour ago" or "2026-05-24"), priority ' +
      '(0=emerg…7=debug, or "err"/"warning"), and a grep pattern. Returns ' +
      'matching lines as ISO-timestamped strings. Prefer over read_logs when ' +
      'you need to scope by time or pattern.',
    schema: z.object({
      unit:     z.string().optional().describe('systemd unit, e.g. "nginx.service"'),
      since:    z.string().optional().describe('e.g. "1 hour ago", "2026-05-24"'),
      until:    z.string().optional(),
      priority: z.union([z.number(), z.string()]).optional().describe('"err", "warning", or 0-7'),
      grep:     z.string().optional().describe('regex (PCRE) to filter messages'),
      lines:    z.number().int().positive().max(2000).optional().describe('default 200'),
    }),
    policy: 'auto',
    handler: handleJournalctlSearch,
  },

  // ── disk usage
  disk_usage: {
    description:
      "Run `du -h --max-depth=<d> -x <path>` to find what's taking space. Stays " +
      'on one filesystem (-x). Default depth is 1 (top-level directories). Use ' +
      'when the user asks "what is filling /var?" / "why is the disk full?".',
    schema: z.object({
      path:  z.string().min(1).describe('absolute path to measure'),
      depth: z.number().int().min(0).max(4).optional().describe('0..4; default 1'),
    }),
    policy: 'auto',
    handler: handleDiskUsage,
  },

  // ── git
  git_status: {
    description:
      'Read git status for a working tree — current branch, upstream, ' +
      'ahead/behind counts, and a list of changed paths (porcelain v2 format). ' +
      'Use when the user asks "is this repo clean?" / "what have I changed?".',
    schema: z.object({
      repo: z.string().min(1).describe('absolute path to a git working tree'),
    }),
    policy: 'auto',
    handler: handleGitStatus,
  },

  git_log: {
    description:
      'Recent commits in a git repo — hash, ISO date, author, subject. ' +
      'Filter with `since` / `until` (git-friendly: "1 week ago", "2026-05-24") ' +
      'or a `pattern` matched against subject lines.',
    schema: z.object({
      repo:    z.string().min(1).describe('absolute path to a git working tree'),
      limit:   z.number().int().positive().max(200).optional().describe('default 20'),
      since:   z.string().optional(),
      until:   z.string().optional(),
      pattern: z.string().optional().describe('subject-line regex (git --grep)'),
    }),
    policy: 'auto',
    handler: handleGitLog,
  },

  // ── secrets
  list_secrets: {
    description:
      "List secrets stored in the dashboard's vault. Returns name, category, " +
      "tags, and notes — but NOT the value. Call secret_get to retrieve a value.",
    schema: z.object({}),
    policy: 'auto',
    handler: handleListSecrets,
  },

  secret_get: {
    description:
      'Get the plaintext value of a stored secret by name. Be deliberate — ' +
      'the value will appear in the conversation log. The user has consented ' +
      'to this access pattern.',
    schema: z.object({
      name: z.string().min(1).describe('exact secret name from list_secrets'),
    }),
    policy: 'auto',
    handler: handleSecretGet,
  },

  // ── shell
  run_shell: {
    description:
      'Run a read-only shell command via bash -lc. cwd defaults to /home/mohak. ' +
      'Destructive commands (rm, mv, chmod, kill, systemctl start/stop/restart, ' +
      'docker run/exec/rm, apt install, reboot, …) are rejected by policy — use ' +
      'this for inspection only (ls, cat, grep, ps, ss, journalctl, docker ps, ' +
      'systemctl status, df, du, free, find, etc.). Pipes and redirects to ' +
      '/tmp or /dev/null are allowed.',
    schema: z.object({
      command:         z.string().min(1),
      timeout_seconds: z.number().int().positive().max(60).optional().describe('default 15'),
      cwd:             z.string().optional().describe('working directory; default /home/mohak'),
    }),
    policy: 'auto',
    handler: handleRunShell,
  },

  // ─── write tools (policy: 'confirm') ─────────────────────────────────
  // Each requires per-call user approval in the UI before it runs.

  run_shell_mutate: {
    description:
      'Run any shell command (including destructive ones) via bash -lc. The user ' +
      'will be prompted to approve or deny BEFORE the command executes. Use this ' +
      'whenever you need to mutate state: restart a container, edit a file, run ' +
      'apt, kill a process, etc. Keep the command tight and explain in chat what ' +
      'it will do; the user reads both before deciding.',
    schema: z.object({
      command:         z.string().min(1),
      timeout_seconds: z.number().int().positive().max(120).optional().describe('default 30'),
      cwd:             z.string().optional().describe('working directory; default /home/mohak'),
    }),
    policy: 'confirm',
    handler: handleRunShellMutate,
  },

  service_action: {
    description:
      'Start / stop / restart / pause / unpause / kill a docker container, OR ' +
      'start / stop / restart / reload / enable / disable a systemd unit. Requires ' +
      'user approval. id is "<kind>:<ref>" e.g. "docker:n8n" or "systemd:postgresql.service".',
    schema: z.object({
      id:     z.string().min(1).describe('"<kind>:<ref>" — same id as list_services returns'),
      action: z.enum(['start', 'stop', 'restart', 'pause', 'unpause', 'kill', 'reload', 'enable', 'disable']),
    }),
    policy: 'confirm',
    handler: async ({ id, action }) => {
      const [kind, ...rest] = id.split(':');
      const ref = rest.join(':');
      if (!kind || !ref) return { error: `bad id "${id}"; expected "<kind>:<ref>"` };
      return actionsService.run(kind, ref, action);
    },
  },

  compose_action: {
    description:
      'Run a docker-compose action on a stack: up | down | pull | restart | ' +
      'recreate | stop | start | build | config. Requires user approval. ' +
      "Captures stdout/stderr (120s timeout). For inspection-only use " +
      'compose_get_stack instead.',
    schema: z.object({
      id:     z.string().min(1).describe('stack id from compose_list_stacks'),
      action: z.enum(['up', 'down', 'pull', 'restart', 'recreate', 'stop', 'start', 'build', 'config']),
    }),
    policy: 'confirm',
    handler: handleComposeAction,
  },

  http_request: {
    description:
      'Make an HTTP(S) request with any method (GET/HEAD/POST/PUT/PATCH/DELETE). ' +
      'Requires user approval for every call. Use for talking to local service ' +
      'APIs that mutate state (POST a webhook, create a record, restart a service ' +
      'via API). For read-only GETs use http_get (no approval needed).',
    schema: z.object({
      url:             z.string().url(),
      method:          z.enum(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']),
      headers:         z.record(z.string()).optional(),
      body:            z.union([z.string(), z.record(z.any()), z.array(z.any())]).optional()
                        .describe('string sent as-is; objects/arrays are JSON-encoded'),
      timeout_seconds: z.number().int().positive().max(60).optional().describe('default 15'),
    }),
    policy: 'confirm',
    handler: handleHttpRequest,
  },

  secret_update: {
    description:
      "Update an existing entry in the dashboard's secrets vault — change the " +
      'value, category, notes, tags, or name. Requires user approval. Use when ' +
      'the user explicitly asks to rotate / rename / annotate a secret.',
    schema: z.object({
      id:       z.number().int().positive().describe('secret id from list_secrets'),
      name:     z.string().optional(),
      value:    z.string().optional(),
      category: z.enum(['api', 'password', 'token', 'note']).optional(),
      notes:    z.string().optional(),
      tags:     z.array(z.string()).optional(),
    }),
    policy: 'confirm',
    handler: async ({ id, name, value, category, notes, tags }) => {
      const updated = secretsService.update(id, { name, value, category, notes, tags });
      // Don't echo the value back into chat history — only confirm metadata.
      return { id: updated.id, name: updated.name, category: updated.category };
    },
  },

  pg_exec: {
    description:
      'Run a *write* SQL statement (INSERT / UPDATE / DELETE / CREATE / ALTER / ' +
      'DROP / TRUNCATE / GRANT / REVOKE / VACUUM, etc) against postgres. Requires ' +
      'user approval. For SELECT/EXPLAIN use pg_query instead. Multi-statement is ' +
      'rejected.',
    schema: z.object({
      sql: z.string().min(1),
      db:  z.string().optional(),
    }),
    policy: 'confirm',
    handler: async ({ sql, db }) => {
      const trimmed = sql.trim().replace(/;+\s*$/, '');
      if (trimmed.includes(';')) {
        return { error: 'sql contains `;` in the middle — only one statement per call' };
      }
      if (PG_READ_RE.test(trimmed)) {
        return { error: 'this looks like a read-only statement — use pg_query for SELECT/EXPLAIN/SHOW' };
      }
      return postgresService.runQuery({ sql, db });
    },
  },

  secret_create: {
    description:
      "Create a new entry in the dashboard's secrets vault. Requires user approval. " +
      "Use only when the user explicitly asked you to store a value (e.g. 'remember " +
      "this API key as PERPLEXITY_API_KEY').",
    schema: z.object({
      name:     z.string().min(1).describe('unique secret name'),
      value:    z.string().min(1),
      category: z.enum(['api', 'password', 'token', 'note']).optional(),
      notes:    z.string().optional(),
      tags:     z.array(z.string()).optional(),
    }),
    policy: 'confirm',
    handler: async ({ name, value, category, notes, tags }) => {
      const created = secretsService.create({ name, value, category, notes, tags });
      // Don't echo the value back into chat history — only confirm the id+name.
      return { id: created.id, name: created.name, category: created.category };
    },
  },

  write_file: {
    description:
      'Write text content to a file path on the host. The parent directory is ' +
      "created if missing. Overwrites existing files. Requires user approval. " +
      "Don't use for binary content.",
    schema: z.object({
      path:    z.string().min(1),
      content: z.string(),
    }),
    policy: 'confirm',
    handler: async ({ path, content }) => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content, 'utf8');
      const st = await stat(path);
      return { path, bytes: st.size, mtime: Math.floor(st.mtimeMs / 1000) };
    },
  },

  // ─── self-improvement: write a remediation note for a past tool error ─
  tool_pitfall_set_hint: {
    description:
      "Attach a one-line remediation hint to a previously-recorded tool error. " +
      "Call this after the user (or a successful retry) reveals how to avoid " +
      "the error — the hint is shown alongside the error in that tool's " +
      "description on future turns so the model self-corrects. " +
      "`error_substring` matches against the most recent error for `tool` " +
      "whose stored message contains the substring (case-sensitive).",
    schema: z.object({
      tool:            z.string().min(1).describe('the tool name that erred, e.g. "pg_query"'),
      error_substring: z.string().min(3).describe('distinctive piece of the error message'),
      hint:            z.string().min(1).max(280).describe('one sentence of remediation; what to do instead'),
    }),
    policy: 'auto',
    handler: async ({ tool, error_substring, hint }) => {
      const row = aiToolErrorsRepo.setHintByMatch({ tool, errorSubstring: error_substring, hint });
      if (!row) return { error: `no recorded error for "${tool}" matching "${error_substring}"` };
      return { saved: true, id: row.id, tool: row.tool, hint: row.hint };
    },
  },

  // ─── interactive: ask the user for information ───────────────────────
  ask_user: {
    description:
      "Pose a question to the user via a UI text input. CALL THIS instead of " +
      'asking in chat whenever you need information from the user: a password ' +
      "to set, a path they haven't given, a name, a yes/no clarifier, a value " +
      'to record, etc. Also call this whenever the user explicitly tells you ' +
      "to use ask_user — they're driving the interaction surface, do what " +
      "they ask. Set secret=true for passwords / API keys (input is masked). " +
      "The user's typed answer comes back as the tool result on the next step.",
    schema: z.object({
      question: z.string().min(1).describe('the question to ask, phrased naturally'),
      hint:     z.string().optional().describe('placeholder text shown in the input'),
      secret:   z.boolean().optional().describe('mask input (for passwords / API keys)'),
    }),
    policy: 'ask',
    // Never invoked directly — the custom tools node consumes the answer from
    // the interrupt response. Kept for symmetry with the rest of the registry.
    handler: () => { throw new Error('ask_user handler should not be called directly'); },
  },
};

// Pull the recent unmuted pitfalls for a tool and format them as a short
// trailing block. Designed to be cheap (sync sqlite read) — called on every
// agent invocation so the model sees the freshest set without graph rebuild.
function describeWithPitfalls(name, baseDescription) {
  // Don't recurse: the hint-writer's own description shouldn't list its
  // own failures (would just be noise to the model).
  if (name === 'tool_pitfall_set_hint') return baseDescription;
  let rows = [];
  try {
    rows = aiToolErrorsRepo.recent({ tool: name, limit: 3, sinceDays: 14 });
  } catch {
    return baseDescription;
  }
  if (!rows.length) return baseDescription;
  const lines = rows.map((r) => {
    const err  = r.error.length > 200 ? r.error.slice(0, 200) + '…' : r.error;
    const head = `- "${err}" (seen ${r.count}×)`;
    return r.hint ? `${head} → ${r.hint}` : head;
  });
  return (
    baseDescription +
    `\n\nRecent pitfalls to avoid (last 14d, dedup):\n${lines.join('\n')}\n` +
    `After you successfully recover from one of these (or the user corrects you), ` +
    `call tool_pitfall_set_hint to record a one-line fix so future calls benefit.`
  );
}

export function getLangGraphTools() {
  return Object.entries(toolRegistry)
    .filter(([, spec]) => spec.policy !== 'deny')
    .map(([name, spec]) =>
      tool(
        async (args) => {
          // Tool message content must be string. Stringify structured results
          // so the model gets predictable JSON back.
          const result = await spec.handler(args || {});
          return JSON.stringify(result);
        },
        {
          name,
          description: describeWithPitfalls(name, spec.description),
          schema: spec.schema,
        }
      )
    );
}

export function getToolPolicy(name) {
  return toolRegistry[name]?.policy ?? 'deny';
}
