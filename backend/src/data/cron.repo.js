// Cron repository. Reads:
//   /etc/crontab                — system crontab (6-field: m h dom mon dow USER cmd)
//   /etc/cron.d/*               — drop-ins, same 6-field format
//   /var/spool/cron/crontabs/*  — per-user crontabs (5-field: no USER column)
// Writes:
//   /etc/cron.d/<name>          — only place we touch (mounted rw)
//
// All reads go through /host/rootfs so we always see the host's view, not the
// backend container's empty /etc.
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

const HOST = config.hostRootfs;
const SYSTEM_CRONTAB = `${HOST}/etc/crontab`;
const CRON_D_DIR     = `${HOST}/etc/cron.d`;
const USER_CRON_DIR  = `${HOST}/var/spool/cron/crontabs`;
// Write path is the rw bind mount (same dir, just not via /host/rootfs).
const CRON_D_WRITABLE = '/etc/cron.d';

const HOMELAB_FILE_RE = /^homelab-/;

// ─── parsing ───────────────────────────────────────────────────────────────
// One cron line. Comments + env-var assignments are kept as `lineType` !=
// 'job' so a round-trip writer can preserve formatting.
function parseLine(line, { hasUser }) {
  const trimmed = line.trim();
  if (!trimmed) return { lineType: 'blank', raw: line };
  if (trimmed.startsWith('#')) return { lineType: 'comment', raw: line };
  // FOO=bar style env line — most cron files start with PATH=… SHELL=…
  if (/^[A-Z_][A-Z0-9_]*\s*=/i.test(trimmed)) {
    return { lineType: 'env', raw: line };
  }

  // Pull the 5 schedule fields (or @yearly/@daily/…). Cron-parser accepts
  // both, but we still want the rest of the line.
  let m;
  if ((m = /^(@\w+)\s+(.+)$/.exec(trimmed))) {
    const rest = m[2];
    return splitJobRemainder(rest, m[1], hasUser, line);
  }
  m = /^(\S+\s+\S+\s+\S+\s+\S+\s+\S+)\s+(.+)$/.exec(trimmed);
  if (!m) return { lineType: 'unknown', raw: line };
  return splitJobRemainder(m[2], m[1], hasUser, line);
}

function splitJobRemainder(remainder, expression, hasUser, raw) {
  let user = null, command = remainder;
  if (hasUser) {
    const m = /^(\S+)\s+(.+)$/.exec(remainder);
    if (m) { user = m[1]; command = m[2]; }
  }
  return { lineType: 'job', raw, expression, user, command };
}

// ─── readers ───────────────────────────────────────────────────────────────
async function readSafe(p) {
  try { return await fs.readFile(p, 'utf8'); }
  catch { return null; }
}

function parseFile(text, source, hasUser) {
  if (text == null) return null;
  const lines = text.split('\n');
  // Drop trailing empty line that .split leaves behind for "foo\n".
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const entries = [];
  let lineNo = 0;
  for (const line of lines) {
    lineNo++;
    const parsed = parseLine(line, { hasUser });
    if (parsed.lineType === 'job') {
      entries.push({
        id:          `${source}:${lineNo}`,
        source,
        line:        lineNo,
        expression:  parsed.expression,
        user:        parsed.user,
        command:     parsed.command,
        raw:         parsed.raw,
      });
    }
  }
  return { source, hasUser, content: text, entries };
}

async function readSystemCrontab() {
  const text = await readSafe(SYSTEM_CRONTAB);
  return parseFile(text, '/etc/crontab', true);
}

async function readCronD() {
  let names;
  try { names = await fs.readdir(CRON_D_DIR); }
  catch { return []; }
  const files = [];
  for (const name of names.sort()) {
    if (name.startsWith('.')) continue;
    const text = await readSafe(`${CRON_D_DIR}/${name}`);
    const parsed = parseFile(text, `/etc/cron.d/${name}`, true);
    if (parsed) files.push(parsed);
  }
  return files;
}

async function readUserCrontabs() {
  let names;
  try { names = await fs.readdir(USER_CRON_DIR); }
  catch { return []; }
  const files = [];
  for (const name of names.sort()) {
    if (name.startsWith('.')) continue;
    const text = await readSafe(`${USER_CRON_DIR}/${name}`);
    const parsed = parseFile(text, `crontab:${name}`, false);
    if (parsed) {
      // user crontabs don't carry a user column — fill it from the file name.
      for (const e of parsed.entries) e.user = name;
      files.push({ ...parsed, owner: name });
    }
  }
  return files;
}

// ─── public api ────────────────────────────────────────────────────────────
export async function readAllCron() {
  const [system, dropIns, userCrons] = await Promise.all([
    readSystemCrontab(),
    readCronD(),
    readUserCrontabs(),
  ]);
  return { system, dropIns, userCrons };
}

// Only files under /etc/cron.d/homelab-* are considered "owned" by the
// dashboard and can be deleted via the API. Everything else is read-only
// from this layer — the user can still edit by hand on disk.
export function isOwnedDropIn(name) {
  return HOMELAB_FILE_RE.test(name);
}

const SAFE_NAME_RE = /^[a-zA-Z0-9._-]+$/;

export async function writeDropIn(name, content) {
  if (!SAFE_NAME_RE.test(name)) throw Object.assign(new Error('invalid file name'), { status: 400 });
  const dest = path.join(CRON_D_WRITABLE, name);
  // cron.d files must not have a trailing missing-newline.
  const final = content.endsWith('\n') ? content : content + '\n';
  await fs.writeFile(dest, final, { mode: 0o644 });
  return { path: `/etc/cron.d/${name}` };
}

export async function deleteDropIn(name) {
  if (!SAFE_NAME_RE.test(name)) throw Object.assign(new Error('invalid file name'), { status: 400 });
  const dest = path.join(CRON_D_WRITABLE, name);
  await fs.unlink(dest);
  return { path: `/etc/cron.d/${name}` };
}

// Writable cron file sources. We mount `/etc/crontab` and `/etc/cron.d/` as
// rw — anything else (user crontabs in /var/spool/cron/crontabs/*) needs the
// `crontab -u` tool and isn't supported here.
function resolveWritable(source) {
  if (source === '/etc/crontab') return '/etc/crontab';
  if (source.startsWith('/etc/cron.d/')) {
    const name = source.slice('/etc/cron.d/'.length);
    if (!SAFE_NAME_RE.test(name)) {
      throw Object.assign(new Error('invalid file name'), { status: 400 });
    }
    return path.join(CRON_D_WRITABLE, name);
  }
  const err = new Error(`source not writable through dashboard: ${source}`);
  err.status = 400;
  throw err;
}

// Replace the line at lineNo (1-indexed) with newLine. If expectedRaw is
// provided, abort if the on-disk line doesn't match — protects against TOCTOU.
export async function updateLineIn(source, lineNo, newLine, { expectedRaw } = {}) {
  const file  = resolveWritable(source);
  const text  = await fs.readFile(file, 'utf8');
  const lines = text.split('\n');
  if (lineNo < 1 || lineNo > lines.length) {
    throw Object.assign(new Error('line out of range'), { status: 409 });
  }
  if (expectedRaw != null && lines[lineNo - 1] !== expectedRaw) {
    const err = new Error('file changed since you loaded it — refresh and try again');
    err.status = 409;
    throw err;
  }
  lines[lineNo - 1] = newLine;
  await fs.writeFile(file, lines.join('\n'));
  return { path: source };
}

export async function deleteLineIn(source, lineNo, { expectedRaw } = {}) {
  const file  = resolveWritable(source);
  const text  = await fs.readFile(file, 'utf8');
  const lines = text.split('\n');
  if (lineNo < 1 || lineNo > lines.length) {
    throw Object.assign(new Error('line out of range'), { status: 409 });
  }
  if (expectedRaw != null && lines[lineNo - 1] !== expectedRaw) {
    const err = new Error('file changed since you loaded it — refresh and try again');
    err.status = 409;
    throw err;
  }
  lines.splice(lineNo - 1, 1);
  await fs.writeFile(file, lines.join('\n'));
  return { path: source };
}

// Whether a source is editable through the dashboard.
export function sourceIsEditable(source) {
  if (source === '/etc/crontab') return true;
  if (source.startsWith('/etc/cron.d/')) return true;
  return false;
}
