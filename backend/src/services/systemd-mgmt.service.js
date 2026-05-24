// Systemd management — orchestrates the repo into page-shaped operations.
//
// Highlights:
//   - browse(): paginated unit list with normalized status
//   - createUnit(): generates a unit file from a form spec, writes it, daemon-reload, optionally enable + start
//   - timers(): list-timers + per-timer last/next/calendar
//   - detail(): one-stop "what does the page need to render this unit"
import {
  listUnits, showUnit, showProperties, listTimers,
  runUnitAction, daemonReload, readUnitFile, writeUnitFile, deleteUnitFile, safeUnitName,
} from '../data/systemd.repo.js';
import { HttpError } from '../lib/errors.js';

const ALL_KINDS = ['service', 'timer', 'socket', 'mount', 'path', 'target'];

function normalizeStatus(u) {
  if (u.active === 'active' && (u.sub === 'running' || u.sub === 'waiting' || u.sub === 'listening' || u.sub === 'mounted' || u.sub === 'active')) return 'up';
  if (u.active === 'failed') return 'down';
  if (u.active === 'activating' || u.active === 'reloading') return 'idle';
  if (u.sub === 'exited' && u.active === 'active') return 'up'; // oneshot succeeded
  if (u.active === 'inactive') return 'inactive';
  return 'unknown';
}

export const systemdService = {
  // List units. Supports filtering by kind(s) and state(s). `state` accepts
  // a comma list ("running,failed") to keep the URL parse trivial.
  async browse({ kinds, states } = {}) {
    const kindList   = kinds && kinds.length ? kinds : ['service'];
    const stateList  = states && states.length ? states : null;
    const units = await listUnits({ kinds: kindList, states: stateList });
    return units.map((u) => ({
      ...u,
      status: normalizeStatus(u),
    }));
  },

  async detail(unit) {
    safeUnitName(unit);
    const props = await showUnit(unit);
    const file = await readUnitFile(unit).catch(() => null);
    return {
      name: unit,
      load:        props.LoadState,
      active:      props.ActiveState,
      sub:         props.SubState,
      unitFile:    props.UnitFileState,
      fragmentPath: props.FragmentPath || null,
      description: props.Description || null,
      mainPID:     props.MainPID && props.MainPID !== '0' ? Number(props.MainPID) : null,
      execMainStartTimestamp: props.ExecMainStartTimestamp || null,
      restart:     props.Restart || null,
      type:        props.Type || null,
      user:        props.User || null,
      workingDirectory: props.WorkingDirectory || null,
      execStart:   props.ExecStart || null,
      wants:       (props.Wants || '').split(/\s+/).filter(Boolean),
      wantedBy:    (props.WantedBy || '').split(/\s+/).filter(Boolean),
      after:       (props.After || '').split(/\s+/).filter(Boolean),
      file,
      status:      normalizeStatus({ active: props.ActiveState, sub: props.SubState }),
      raw:         props,
    };
  },

  async runAction(unit, action) {
    safeUnitName(unit);
    try { await runUnitAction(unit, action); }
    catch (err) { throw HttpError.upstream(err.stderr?.toString().trim() || err.message); }
    return { ok: true };
  },

  async daemonReload() {
    await daemonReload();
    return { ok: true };
  },

  // Read unit + drop-ins for the file viewer.
  async file(unit) {
    safeUnitName(unit);
    return readUnitFile(unit);
  },

  // Write the unit file then daemon-reload. Caller can optionally pass
  // `restart: true` to also bounce the unit after the change.
  async saveFile(unit, content, { restart = false } = {}) {
    safeUnitName(unit);
    if (!content || !content.trim()) throw HttpError.badRequest('content required');
    await writeUnitFile(unit, content);
    await daemonReload();
    if (restart) {
      try { await runUnitAction(unit, 'restart'); } catch { /* unit may not exist yet */ }
    }
    return { ok: true };
  },

  async deleteFile(unit) {
    safeUnitName(unit);
    // Try to stop + disable first; ignore errors (unit may already be gone).
    try { await runUnitAction(unit, 'stop'); }    catch {}
    try { await runUnitAction(unit, 'disable'); } catch {}
    await deleteUnitFile(unit);
    await daemonReload();
    return { ok: true };
  },

  // Form-based unit creation. Spec shape:
  //   {
  //     name: 'myjob.service' | 'myjob.timer',
  //     description, after, wants, requires,
  //     // service-only:
  //     type, user, workingDirectory, execStart, environment (k/v array), restart, restartSec,
  //     // timer-only:
  //     onCalendar, onBootSec, onUnitActiveSec, persistent, activates,
  //     // common:
  //     wantedBy, enable, start
  //   }
  async createUnit(spec) {
    const { name } = spec || {};
    if (!name) throw HttpError.badRequest('name required');
    safeUnitName(name);
    const content = generateUnitFile(spec);
    await writeUnitFile(name, content);
    await daemonReload();
    if (spec.enable) {
      try { await runUnitAction(name, 'enable'); }
      catch (err) { throw HttpError.upstream(`enable: ${err.stderr?.toString().trim() || err.message}`); }
    }
    if (spec.start) {
      try { await runUnitAction(name, 'start'); }
      catch (err) { throw HttpError.upstream(`start: ${err.stderr?.toString().trim() || err.message}`); }
    }
    return { ok: true, name, content };
  },

  // Build a unit file from a spec WITHOUT writing it. Used by the New Unit
  // form so the user can see the rendered file before saving.
  preview(spec) {
    if (!spec?.name) throw HttpError.badRequest('name required');
    safeUnitName(spec.name);
    return { name: spec.name, content: generateUnitFile(spec) };
  },

  // Timers, with the unit-file Type / Schedule sourced from `show` so we can
  // render the calendar/interval spec.
  async timers() {
    const rows = await listTimers();
    const enriched = await Promise.all(rows.map(async (r) => {
      let calendar = null, onBoot = null, onActive = null, persistent = null;
      try {
        const p = await showProperties(r.unit, ['NextElapseUSecRealtime', 'LastTriggerUSec', 'Persistent', 'TimersCalendar', 'TimersMonotonic']);
        // TimersCalendar = "{ OnCalendar=daily ; next_elapse=... }"
        const cal = p.TimersCalendar || '';
        const calMatch = /OnCalendar=([^;]+)/.exec(cal);
        calendar = calMatch ? calMatch[1].trim() : null;
        const mono = p.TimersMonotonic || '';
        const ob = /OnBootSec=([^;]+)/.exec(mono);
        const oa = /OnUnitActiveSec=([^;]+)/.exec(mono);
        onBoot   = ob ? ob[1].trim() : null;
        onActive = oa ? oa[1].trim() : null;
        persistent = p.Persistent === 'yes';
      } catch { /* timer may be transient */ }
      return { ...r, calendar, onBoot, onActive, persistent };
    }));
    return enriched;
  },

  // ALL_KINDS surface so the UI can show a "kinds" filter chip group.
  kinds() { return ALL_KINDS; },
};

// ─── unit-file generator ──────────────────────────────────────────────────
function generateUnitFile(spec) {
  const isTimer = spec.name.endsWith('.timer');
  const isService = spec.name.endsWith('.service');

  const lines = [];
  const push = (s) => lines.push(s);
  const pushIf = (cond, s) => { if (cond) lines.push(s); };

  push('# Generated by home.lab dashboard');
  push('# Edit via the systemd page or `systemctl edit ' + spec.name + '`');
  push('');
  push('[Unit]');
  pushIf(spec.description, `Description=${spec.description}`);
  pushIf(spec.after,    `After=${normalizeList(spec.after)}`);
  pushIf(spec.wants,    `Wants=${normalizeList(spec.wants)}`);
  pushIf(spec.requires, `Requires=${normalizeList(spec.requires)}`);
  push('');

  if (isService) {
    push('[Service]');
    pushIf(spec.type,             `Type=${spec.type}`);
    pushIf(spec.user,             `User=${spec.user}`);
    pushIf(spec.workingDirectory, `WorkingDirectory=${spec.workingDirectory}`);
    pushIf(spec.execStart,        `ExecStart=${spec.execStart}`);
    pushIf(spec.execStop,         `ExecStop=${spec.execStop}`);
    pushIf(spec.restart,          `Restart=${spec.restart}`);
    pushIf(spec.restartSec,       `RestartSec=${spec.restartSec}`);
    if (Array.isArray(spec.environment)) {
      for (const e of spec.environment) {
        if (e?.key && !e.disabled) {
          push(`Environment="${e.key}=${(e.value || '').replace(/"/g, '\\"')}"`);
        }
      }
    }
    push('');
  } else if (isTimer) {
    push('[Timer]');
    pushIf(spec.onCalendar,      `OnCalendar=${spec.onCalendar}`);
    pushIf(spec.onBootSec,       `OnBootSec=${spec.onBootSec}`);
    pushIf(spec.onUnitActiveSec, `OnUnitActiveSec=${spec.onUnitActiveSec}`);
    pushIf(spec.persistent,      `Persistent=true`);
    pushIf(spec.activates,       `Unit=${spec.activates}`);
    push('');
  }

  push('[Install]');
  push(`WantedBy=${spec.wantedBy || (isTimer ? 'timers.target' : 'multi-user.target')}`);
  push('');
  return lines.join('\n');
}

function normalizeList(v) {
  if (Array.isArray(v)) return v.filter(Boolean).join(' ');
  return String(v).trim();
}
