// systemctl adapter. The backend container talks to host PID 1 over the
// mounted /var/run/dbus socket. Also writes unit files into the mounted
// /etc/systemd/system on the host.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';

const execFileP = promisify(execFile);

const HOST_UNIT_DIR = '/etc/systemd/system';     // rw bind mount

// ─── listing ──────────────────────────────────────────────────────────────
// `kinds` is an array of unit kinds (service, timer, socket, mount, path…).
// `states` filters by ActiveState (active, failed, inactive, …). Empty array
// = no filter (returns ALL units, can be hundreds — caller's responsibility).
export async function listUnits({ kinds = ['service'], states = null } = {}) {
  const args = ['list-units', '--all', '--no-pager', '--no-legend', '--plain'];
  args.push('--type=' + kinds.join(','));
  if (states?.length) args.push('--state=' + states.join(','));
  let stdout = '';
  try { ({ stdout } = await execFileP('systemctl', args, { timeout: 8000 })); }
  catch { return []; }
  const out = [];
  for (const line of stdout.split('\n')) {
    const m = line.trim().match(/^(\S+\.(\w+))\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$/);
    if (!m) continue;
    const [, name, kind, load, active, sub, desc] = m;
    // `unit` is the legacy field name still read by discovery.service.js; keep
    // both so existing consumers and the dashboard's `unit:<name>` ids work.
    out.push({ name, unit: name, kind, load, active, sub, description: desc.trim() });
  }
  return out;
}

export async function listAllUnits() {
  // Back-compat for discovery.service.js.
  return listUnits({ kinds: ['service'] });
}

// ─── per-unit details ─────────────────────────────────────────────────────
// Returns every property `systemctl show` emits as a plain object.
export async function showUnit(unit) {
  let stdout = '';
  try { ({ stdout } = await execFileP('systemctl', ['show', '--no-pager', unit], { timeout: 4000 })); }
  catch (err) { throw new Error(err.stderr?.toString().trim() || err.message); }
  const fields = {};
  for (const line of stdout.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) fields[line.slice(0, i)] = line.slice(i + 1);
  }
  return fields;
}

export async function showProperties(unit, properties) {
  const { stdout } = await execFileP(
    'systemctl', ['show', '--no-pager', '--property=' + properties.join(','), unit],
    { timeout: 4000 }
  );
  const fields = {};
  for (const line of stdout.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) fields[line.slice(0, i)] = line.slice(i + 1);
  }
  return fields;
}

// ─── timers (list-timers parses cleaner than show output) ────────────────
export async function listTimers() {
  // `systemctl list-timers --all --no-pager --no-legend` columns:
  //   NEXT  LEFT  LAST  PASSED  UNIT  ACTIVATES
  // The first two and middle two columns each contain spaces, so we use a
  // best-effort split on multiple spaces.
  let stdout = '';
  try { ({ stdout } = await execFileP(
    'systemctl', ['list-timers', '--all', '--no-pager', '--no-legend'],
    { timeout: 5000 }
  )); } catch { return []; }
  // Parse: split into columns by 2+ spaces.
  const out = [];
  for (const line of stdout.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split(/\s{2,}/);
    if (parts.length < 5) continue;
    // Some entries lack a NEXT/LEFT (one-shot already-passed), padding the
    // array with empty strings. Take the last two as activates+unit, prev
    // two as last/passed, then remainder is next/left.
    const activates = parts[parts.length - 1] || null;
    const unit      = parts[parts.length - 2] || null;
    const passed    = parts[parts.length - 3] || null;
    const last      = parts[parts.length - 4] || null;
    const left      = parts.length >= 6 ? parts[1] : (parts.length >= 5 ? parts[0] : null);
    const next      = parts.length >= 6 ? parts[0] : null;
    out.push({ unit, activates, next, left, last, passed });
  }
  return out;
}

// ─── unit-level actions ───────────────────────────────────────────────────
const ALLOWED = new Set([
  'start', 'stop', 'restart', 'reload', 'reload-or-restart',
  'enable', 'disable',
  'mask', 'unmask',
]);

export async function runUnitAction(unit, action) {
  if (!ALLOWED.has(action)) throw new Error(`unsupported action: ${action}`);
  await execFileP('systemctl', [action, unit], { timeout: 8000 });
}

// Back-compat alias for actions.service.js (per-service drawer).
export const runAction = runUnitAction;

export async function daemonReload() {
  await execFileP('systemctl', ['daemon-reload'], { timeout: 8000 });
}

// ─── unit file IO ─────────────────────────────────────────────────────────
const SAFE_UNIT_RE = /^[a-zA-Z0-9._@-]+\.(service|timer|socket|mount|path|target)$/;

export function safeUnitName(name) {
  if (!SAFE_UNIT_RE.test(name)) {
    const err = new Error(`invalid unit name: ${name}`);
    err.status = 400;
    throw err;
  }
  return name;
}

export async function readUnitFile(unit) {
  const { FragmentPath, DropInPaths } = await showProperties(unit, ['FragmentPath', 'DropInPaths']);
  if (!FragmentPath) {
    const err = new Error(`no FragmentPath for ${unit}`);
    err.status = 404;
    throw err;
  }
  const drops = (DropInPaths || '').split(/\s+/).filter(Boolean);
  // Read through /host/rootfs — works for /lib units and /etc units alike.
  const HOST_ROOTFS = process.env.HOST_ROOTFS || '/host/rootfs';
  let content;
  try { content = await fs.readFile(HOST_ROOTFS + FragmentPath, 'utf8'); }
  catch (err) {
    const e = new Error(`cannot read ${FragmentPath}: ${err.message}`);
    e.status = 500;
    throw e;
  }
  const dropContents = [];
  for (const d of drops) {
    try { dropContents.push({ path: d, content: await fs.readFile(HOST_ROOTFS + d, 'utf8') }); }
    catch { /* skip unreadable drop-ins */ }
  }
  return { fragmentPath: FragmentPath, content, dropIns: dropContents };
}

// Write a unit file under /etc/systemd/system. If the file already exists in
// /lib/systemd/system, this creates an override copy in /etc.
export async function writeUnitFile(unit, content) {
  safeUnitName(unit);
  const dest = path.join(HOST_UNIT_DIR, unit);
  await fs.writeFile(dest, content, 'utf8');
  return { path: dest };
}

export async function deleteUnitFile(unit) {
  safeUnitName(unit);
  // Only allow deletion under /etc/systemd/system — never touch /lib.
  const dest = path.join(HOST_UNIT_DIR, unit);
  await fs.unlink(dest);
  return { path: dest };
}
