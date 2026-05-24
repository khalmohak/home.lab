// Postgres backups — `pg_dump` invocation + listing dump files. Scheduled
// dumps are out of scope for v1 (placeholder API documented below).
import { spawn } from 'node:child_process';
import { readdir, stat, unlink, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';

async function ensureBackupDir() {
  await mkdir(config.backupsDir, { recursive: true });
}

function tsForFilename() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

// Trigger a dump. Format: `c` (custom), `t` (tar), `p` (plain SQL). Defaults to custom.
export async function dumpNow({ db, format = 'c' }) {
  if (!db) throw HttpError.badRequest('db required');
  if (!/^[a-zA-Z0-9_-]+$/.test(db)) throw HttpError.badRequest('invalid db name');
  if (!['c', 't', 'p'].includes(format)) throw HttpError.badRequest('format must be c|t|p');

  await ensureBackupDir();

  const ext = format === 'p' ? 'sql' : format === 't' ? 'tar' : 'dump';
  const file = path.join(config.backupsDir, `${db}-${tsForFilename()}.${ext}`);

  const args = [
    `-h`, config.pg.host,
    `-p`, String(config.pg.port),
    `-U`, config.pg.user,
    `-F`, format,
    `-f`, file,
    db,
  ];

  return new Promise((resolve, reject) => {
    const proc = spawn('pg_dump', args, {
      env: { ...process.env, PGPASSWORD: config.pg.password },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('exit', async (code) => {
      if (code !== 0) {
        reject(HttpError.upstream(`pg_dump exited ${code}: ${stderr.trim()}`));
        return;
      }
      try {
        const st = await stat(file);
        resolve({ file: path.basename(file), path: file, size: st.size, mtime: Math.floor(st.mtimeMs / 1000), db, format });
      } catch (e) { reject(e); }
    });
  });
}

export async function listBackups() {
  try { await ensureBackupDir(); } catch {}
  const names = await readdir(config.backupsDir).catch(() => []);
  const out = [];
  for (const name of names) {
    const full = path.join(config.backupsDir, name);
    let st;
    try { st = await stat(full); } catch { continue; }
    if (!st.isFile()) continue;
    // Match `<db>-<ts>.<ext>` to extract the db name.
    const m = /^(.+)-\d{8}-\d{6}\.(dump|sql|tar)$/.exec(name);
    out.push({
      name,
      path: full,
      size: st.size,
      mtime: Math.floor(st.mtimeMs / 1000),
      db: m?.[1] || null,
      format: m?.[2] || null,
    });
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

export async function deleteBackup(name) {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw HttpError.badRequest('invalid name');
  const full = path.join(config.backupsDir, name);
  if (path.dirname(full) !== path.resolve(config.backupsDir)) throw HttpError.badRequest('path traversal');
  await unlink(full);
  return { ok: true };
}

export const pgBackupService = { dumpNow, listBackups, deleteBackup };
