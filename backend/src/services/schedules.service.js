// Schedules service — combines cron entries (system + cron.d + user) with
// systemd timers into one unified list. Adds next-N-runs preview via
// cron-parser. Provides CRUD on /etc/cron.d/homelab-* drop-ins.
import cronParser from 'cron-parser';
import {
  readAllCron, writeDropIn, deleteDropIn, isOwnedDropIn,
  updateLineIn, deleteLineIn, sourceIsEditable,
} from '../data/cron.repo.js';
import { systemdService } from './systemd-mgmt.service.js';
import { HttpError } from '../lib/errors.js';

function nextRuns(expression, count = 5) {
  try {
    const it = cronParser.parseExpression(expression);
    const out = [];
    for (let i = 0; i < count; i++) out.push(it.next().toISOString());
    return { runs: out };
  } catch (err) {
    return { error: err.message };
  }
}

function describe(expression) {
  // Lightweight description for common shorthands. (Full natural-language
  // descriptions need a heavy npm package — skipped for now.)
  const SHORTS = {
    '@yearly':   'once a year (Jan 1 00:00)',
    '@annually': 'once a year (Jan 1 00:00)',
    '@monthly':  'first of every month at 00:00',
    '@weekly':   'every Sunday at 00:00',
    '@daily':    'every day at 00:00',
    '@midnight': 'every day at 00:00',
    '@hourly':   'top of every hour',
    '@reboot':   'on boot',
  };
  if (SHORTS[expression]) return SHORTS[expression];
  return null;
}

function flattenCron({ system, dropIns, userCrons }) {
  const out = [];
  const push = (file, e, hasUser) => out.push({
    kind:        'cron',
    id:          `${file}#${e.line}`,
    source:      e.source,
    file,
    lineNo:      e.line,
    expression:  e.expression,
    user:        e.user,
    command:     e.command,
    raw:         e.raw,
    description: describe(e.expression),
    ...nextRuns(e.expression, 5),
    // Anything in /etc/crontab or /etc/cron.d/* is fully editable. User
    // crontabs (hasUser=false, lives under /var/spool/...) stay read-only.
    editable:    sourceIsEditable(file),
    hasUser,
    owned:       e.source.startsWith('/etc/cron.d/') && isOwnedDropIn(e.source.split('/').pop()),
  });
  if (system?.entries)      for (const e of system.entries)  push('/etc/crontab', e, true);
  for (const file of dropIns)   for (const e of file.entries) push(file.source, e, true);
  for (const file of userCrons) for (const e of file.entries) push(file.source, e, false);
  return out;
}

// Format a cron line. System cron + drop-ins use 6-field (with USER); user
// crontabs use 5-field. The space-separated form is what cron actually wants.
function formatLine({ expression, user, command, hasUser }) {
  if (hasUser) return `${expression}\t${user || 'root'}\t${command}`;
  return `${expression}\t${command}`;
}

// Parse an entry id back into {source, lineNo}. Entries look like
// "/etc/crontab#7" or "/etc/cron.d/certbot#1".
function parseEntryId(id) {
  if (typeof id !== 'string') throw HttpError.badRequest('id required');
  const hash = id.lastIndexOf('#');
  if (hash < 1) throw HttpError.badRequest(`bad entry id: ${id}`);
  const source = id.slice(0, hash);
  const lineNo = Number(id.slice(hash + 1));
  if (!Number.isInteger(lineNo) || lineNo < 1) throw HttpError.badRequest(`bad line in id: ${id}`);
  return { source, lineNo };
}

function flattenTimers(timers) {
  return timers.map((t) => ({
    kind:        'timer',
    id:          `timer:${t.unit}`,
    source:      `systemd:${t.unit}`,
    expression:  t.calendar || (t.onBoot && `OnBootSec=${t.onBoot}`) || (t.onActive && `OnUnitActiveSec=${t.onActive}`) || null,
    command:     t.activates,
    activates:   t.activates,
    next:        t.next || null,
    left:        t.left || null,
    last:        t.last || null,
    persistent:  t.persistent,
    description: t.calendar ? null : (t.onBoot ? `${t.onBoot} after boot` : t.onActive ? `${t.onActive} after last run` : null),
  }));
}

export const schedulesService = {
  async list() {
    const [cron, timers] = await Promise.all([
      readAllCron(),
      systemdService.timers().catch(() => []),
    ]);
    return {
      cron:   flattenCron(cron),
      timers: flattenTimers(timers),
      // Raw file blobs so the UI can render them inline if it wants.
      files: {
        system: cron.system,
        dropIns: cron.dropIns.map((d) => ({ source: d.source, content: d.content })),
        userCrons: cron.userCrons.map((u) => ({ source: u.source, owner: u.owner, content: u.content })),
      },
    };
  },

  // Compute next-N-runs for an arbitrary expression — used by the form
  // preview while the user is typing.
  preview({ expression, count = 5 }) {
    if (!expression) throw HttpError.badRequest('expression required');
    return {
      expression,
      description: describe(expression),
      ...nextRuns(expression, Math.min(20, Math.max(1, Number(count) || 5))),
    };
  },

  // Create a new drop-in file under /etc/cron.d/homelab-<slug>. The body is
  // a single cron entry built from the form values; we always include a small
  // header so it's clear the file is dashboard-managed.
  async create({ slug, expression, user = 'root', command, description }) {
    if (!slug)       throw HttpError.badRequest('slug required');
    if (!expression) throw HttpError.badRequest('expression required');
    if (!command)    throw HttpError.badRequest('command required');
    const safeSlug = String(slug).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!safeSlug)   throw HttpError.badRequest('slug produced an empty name');

    // Validate the expression up-front so we don't write garbage.
    const r = nextRuns(expression, 1);
    if (r.error) throw HttpError.badRequest(`invalid cron expression: ${r.error}`);

    const name  = `homelab-${safeSlug}`;
    const lines = [
      '# Managed by home.lab dashboard — edit via the Schedules page.',
      description ? `# ${description}` : null,
      'SHELL=/bin/sh',
      'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
      '',
      `${expression}\t${user}\t${command}`,
      '',
    ].filter(Boolean).join('\n');
    await writeDropIn(name, lines);
    return { ok: true, path: `/etc/cron.d/${name}`, slug: safeSlug };
  },

  // Edit any entry in a writable file (/etc/crontab or /etc/cron.d/*) by id.
  // Pass `expectedRaw` from the listing so we can detect on-disk changes.
  async updateEntry(id, { expression, user, command, expectedRaw }) {
    const { source, lineNo } = parseEntryId(id);
    if (!sourceIsEditable(source)) {
      throw HttpError.badRequest(`${source} is read-only here — use \`crontab -u <user> -e\` in the terminal`);
    }
    if (!expression) throw HttpError.badRequest('expression required');
    if (!command)    throw HttpError.badRequest('command required');
    const r = nextRuns(expression, 1);
    if (r.error) throw HttpError.badRequest(`invalid cron expression: ${r.error}`);

    const hasUser = source === '/etc/crontab' || source.startsWith('/etc/cron.d/');
    const newLine = formatLine({ expression, user, command, hasUser });
    await updateLineIn(source, lineNo, newLine, { expectedRaw });
    return { ok: true, source, lineNo };
  },

  // Delete any entry in a writable file. If the drop-in becomes empty after
  // deletion, we leave the file in place (the user can delete it from the
  // file browser if they care). System crontab stays intact.
  async removeEntry(id, { expectedRaw } = {}) {
    const { source, lineNo } = parseEntryId(id);
    if (!sourceIsEditable(source)) {
      throw HttpError.badRequest(`${source} is read-only here`);
    }
    await deleteLineIn(source, lineNo, { expectedRaw });
    return { ok: true, source, lineNo };
  },

  // Drop an entire homelab-managed drop-in file (used by the "delete file"
  // affordance — distinct from removing a single entry).
  async removeOwnedDropIn(name) {
    if (!isOwnedDropIn(name)) throw HttpError.badRequest('only dashboard-managed drop-ins (homelab-*) are deletable as files');
    await deleteDropIn(name);
    return { ok: true };
  },
};
