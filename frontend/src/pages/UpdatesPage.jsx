import React from 'react';
import { toast } from 'sonner';
import {
  Download, RefreshCw, Search, Package, Boxes, AlertCircle, FileCode,
  ShieldAlert, Terminal as TerminalIcon, ChevronRight, ChevronDown, RotateCw,
  Layers, CheckCircle2,
} from 'lucide-react';
import { updatesApi } from '../services/index.js';
import { EmptyState, ConfirmDialog } from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

// ─── helpers ──────────────────────────────────────────────────────────────
function fmtAge(epochSec) {
  if (!epochSec) return '—';
  const dt = Math.max(0, Math.floor(Date.now() / 1000 - epochSec));
  if (dt < 60)    return `${dt}s ago`;
  if (dt < 3600)  return `${Math.floor(dt/60)}m ago`;
  if (dt < 86400) return `${Math.floor(dt/3600)}h ago`;
  return `${Math.floor(dt/86400)}d ago`;
}

function runInTerminal(command) {
  window.dispatchEvent(new CustomEvent('homelab:run-in-terminal', { detail: { command } }));
}

// ─── page ─────────────────────────────────────────────────────────────────
export function UpdatesPage() {
  const [data, setData] = React.useState(null);
  const [err, setErr] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [openSection, setOpenSection] = React.useState({
    apt: true, containers: true, restart: true, stacks: true,
  });
  const [aptConfirm, setAptConfirm] = React.useState(false);

  const fetchOnce = React.useCallback(async () => {
    setLoading(true);
    try { setData(await updatesApi.overview()); setErr(null); }
    catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  }, []);

  React.useEffect(() => { fetchOnce(); }, [fetchOnce]);

  const apt        = data?.apt        || { total: 0, security: 0, packages: [] };
  const containers = Array.isArray(data?.containers) ? data.containers : [];
  const restart    = Array.isArray(data?.restartNeeded) ? data.restartNeeded : [];
  const stacks     = Array.isArray(data?.stacks) ? data.stacks : [];

  const q = query.trim().toLowerCase();
  const matches = (s) => !q || String(s ?? '').toLowerCase().includes(q);

  const aptFiltered = apt.packages.filter((p) =>
    matches(p.name) || matches(p.oldVer) || matches(p.newVer));
  const containersFiltered = containers.filter((c) =>
    matches(c.container) || matches(c.image));
  const restartFiltered = restart.filter((r) => matches(r.name) || matches(r.pid));
  const stacksFiltered = stacks.filter((s) =>
    matches(s.name) || s.services.some((sv) => matches(sv)));

  const behindContainers = containers.filter((c) => c.behindLocal).length;

  const toggle = (k) => setOpenSection((s) => ({ ...s, [k]: !s[k] }));

  return (
    <div className="flex flex-col gap-5 max-w-[1100px]">
      <header className="flex items-start gap-3 border-b border-border pb-4">
        <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
          <Download size={20} strokeWidth={1.6} />
        </div>
        <div className="min-w-0">
          <h1 className="font-mono text-xl text-text-bright tracking-tight">updates</h1>
          <p className="mt-1 text-sm text-text-dim">
            what's behind, what needs restarting, what to upgrade — across <span className="text-text">apt</span>,{' '}
            <span className="text-text">containers</span>, and <span className="text-text">compose stacks</span>.
          </p>
        </div>
        <button onClick={fetchOnce} disabled={loading} className="action-pill ml-auto" title="refresh">
          <RefreshCw size={11} className={cn(loading && 'animate-spin')} />
          refresh
        </button>
      </header>

      {err && (
        <div className="rounded-lg border border-down/25 bg-down/5 px-3.5 py-2.5 font-mono text-xs text-[#ffb4b4]">
          {err}
        </div>
      )}

      {/* Top counters */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <Counter
          label="apt"
          value={apt.total}
          hint={apt.security > 0 ? `${apt.security} security` : 'updates'}
          tone={apt.security > 0 ? 'warn' : apt.total > 0 ? 'info' : 'ok'}
          icon={Package}
          onClick={() => toggle('apt')}
        />
        <Counter
          label="containers"
          value={behindContainers}
          hint={`${containers.length} running`}
          tone={behindContainers > 0 ? 'warn' : 'ok'}
          icon={Boxes}
          onClick={() => toggle('containers')}
        />
        <Counter
          label="restart"
          value={restart.length}
          hint="stale libs"
          tone={restart.length > 0 ? 'warn' : 'ok'}
          icon={RotateCw}
          onClick={() => toggle('restart')}
        />
        <Counter
          label="stacks"
          value={stacks.length}
          hint="compose"
          tone="info"
          icon={FileCode}
          onClick={() => toggle('stacks')}
        />
      </div>

      {/* Single search box */}
      <div className="relative">
        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-dimmer pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="filter — package, container, stack, service…"
          className={cn(
            'w-full pl-10 pr-4 py-2.5 rounded-lg border border-border bg-surface',
            'font-mono text-[13px] text-text placeholder:text-text-dimmer outline-none',
            'focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all',
          )}
        />
      </div>

      {/* APT */}
      <Section
        title="apt"
        open={openSection.apt}
        onToggle={() => toggle('apt')}
        right={
          <>
            <span className="font-mono text-[10.5px] text-text-dimmer">
              {aptFiltered.length} of {apt.total}
            </span>
            {apt.total > 0 && (
              <button
                onClick={() => setAptConfirm(true)}
                className="action-pill action-primary"
                title="open apt upgrade in the global terminal"
              >
                <TerminalIcon size={11} /> upgrade…
              </button>
            )}
          </>
        }
      >
        {apt.error ? (
          <ErrorRow message={apt.error} />
        ) : apt.total === 0 ? (
          <OkRow label="system is up to date" />
        ) : (
          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            <div className="grid grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 px-3.5 py-2 border-b border-border font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer">
              <span></span>
              <span>package</span>
              <span>installed</span>
              <span>available</span>
            </div>
            <div className="max-h-[420px] overflow-y-auto">
              {aptFiltered.map((p) => (
                <div key={p.name} className="grid grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 px-3.5 py-1.5 border-b border-border/40 last:border-0 font-mono text-[11.5px]">
                  <span>
                    {p.security ? (
                      <ShieldAlert size={12} className="text-warn" title="security" />
                    ) : (
                      <Package size={11} className="text-text-dimmer" />
                    )}
                  </span>
                  <span className={cn('truncate', p.security && 'text-warn')}>{p.name}</span>
                  <span className="text-text-dim truncate">{p.oldVer}</span>
                  <span className="text-text-bright truncate">{p.newVer}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Section>

      {/* Containers */}
      <Section
        title="container images"
        open={openSection.containers}
        onToggle={() => toggle('containers')}
        right={<span className="font-mono text-[10.5px] text-text-dimmer">
          {containersFiltered.length} of {containers.length}
        </span>}
      >
        {containers.length === 0 ? (
          <OkRow label="no running containers" />
        ) : (
          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_140px_180px] gap-3 px-3.5 py-2 border-b border-border font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer">
              <span>container</span>
              <span>image</span>
              <span>status</span>
              <span className="text-right">action</span>
            </div>
            {containersFiltered.map((c) => (
              <ContainerRow key={c.container} c={c} onAfter={fetchOnce} />
            ))}
          </div>
        )}
      </Section>

      {/* Restart needed */}
      <Section
        title="restart needed"
        open={openSection.restart}
        onToggle={() => toggle('restart')}
        right={<span className="font-mono text-[10.5px] text-text-dimmer">
          {restartFiltered.length} of {restart.length}
        </span>}
      >
        {restart.length === 0 ? (
          <OkRow label="no processes are holding deleted libraries" />
        ) : (
          <>
            <p className="font-mono text-[11px] text-text-dim mb-2">
              these processes were started against library files that have since been replaced on disk (most often by an apt upgrade).
              restart them to pick up the new code.
            </p>
            <div className="rounded-lg border border-border bg-surface overflow-hidden">
              <div className="grid grid-cols-[70px_minmax(0,1fr)_80px_minmax(0,1.6fr)] gap-3 px-3.5 py-2 border-b border-border font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer">
                <span className="text-right">pid</span>
                <span>process</span>
                <span className="text-right">deleted</span>
                <span>libs</span>
              </div>
              <div className="max-h-[360px] overflow-y-auto">
                {restartFiltered.map((r) => (
                  <div key={r.pid} className="grid grid-cols-[70px_minmax(0,1fr)_80px_minmax(0,1.6fr)] gap-3 px-3.5 py-1.5 border-b border-border/40 last:border-0 font-mono text-[11.5px]">
                    <span className="text-right tabular-nums text-text-dimmer">{r.pid}</span>
                    <span className="text-text truncate">{r.name}</span>
                    <span className="text-right tabular-nums text-warn">{r.deletedCount}</span>
                    <span className="text-text-dim truncate" title={r.libs.join('\n')}>
                      {r.libs.slice(0, 3).map((l) => l.split('/').pop()).join(', ')}
                      {r.libs.length > 3 && ` +${r.libs.length - 3}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </Section>

      {/* Stacks */}
      <Section
        title="compose stacks"
        open={openSection.stacks}
        onToggle={() => toggle('stacks')}
        right={<span className="font-mono text-[10.5px] text-text-dimmer">
          {stacksFiltered.length} of {stacks.length}
        </span>}
      >
        {stacks.length === 0 ? (
          <EmptyState
            variant="dashed"
            title="no compose stacks discovered"
            description="looked in /opt/stacks, /srv, and /home/mohak/stacks for docker-compose.yml"
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {stacksFiltered.map((s) => (
              <StackCard key={s.path} stack={s} />
            ))}
          </div>
        )}
      </Section>

      <ConfirmDialog
        open={aptConfirm}
        onOpenChange={setAptConfirm}
        title="open apt upgrade in terminal?"
        description={`opens the host terminal with the apt command pre-filled (${apt.total} packages, ${apt.security} security). nothing runs until you press enter.`}
        confirmLabel="open terminal"
        variant="info"
        onConfirm={() => runInTerminal('sudo apt update && sudo apt upgrade')}
      />
    </div>
  );
}

// ─── building blocks ──────────────────────────────────────────────────────
function Counter({ label, value, hint, tone, icon: Icon, onClick }) {
  const toneCls = {
    warn: 'border-warn/35 bg-warn/5',
    down: 'border-down/35 bg-down/5',
    info: 'border-info/35 bg-info/5',
    ok:   'border-border bg-surface',
  }[tone || 'ok'];
  const valueTone = {
    warn: 'text-warn',
    down: 'text-down',
    info: 'text-info',
    ok:   'text-text-bright',
  }[tone || 'ok'];
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors hover:border-border-strong',
        toneCls,
      )}
    >
      <Icon size={14} className="text-text-dimmer shrink-0" strokeWidth={1.6} />
      <div className="min-w-0 flex-1">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-text-dimmer">{label}</div>
        <div className={cn('font-mono text-[18px] tabular-nums leading-tight', valueTone)}>
          {value}
          <span className="text-text-dimmer text-[10.5px] ml-2">{hint}</span>
        </div>
      </div>
    </button>
  );
}

function Section({ title, open, onToggle, right, children }) {
  return (
    <section className="space-y-3">
      <header className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.2em] text-text-dim">
        <button onClick={onToggle} className="inline-flex items-center gap-1 hover:text-text transition-colors">
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          {title}
        </button>
        <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
        {right}
      </header>
      {open && <div>{children}</div>}
    </section>
  );
}

function OkRow({ label }) {
  return (
    <div className="rounded-lg border border-up/20 bg-up/5 px-3.5 py-2.5 font-mono text-[11.5px] text-up inline-flex items-center gap-2">
      <CheckCircle2 size={13} strokeWidth={1.8} />
      {label}
    </div>
  );
}

function ErrorRow({ message }) {
  return (
    <div className="rounded-lg border border-down/25 bg-down/5 px-3.5 py-2 font-mono text-[11px] text-[#ffb4b4] inline-flex items-center gap-2">
      <AlertCircle size={12} />
      {message}
    </div>
  );
}

function ContainerRow({ c, onAfter }) {
  const [pulling, setPulling] = React.useState(false);
  const [restarting, setRestarting] = React.useState(false);

  const pull = async () => {
    setPulling(true);
    try {
      const r = await updatesApi.pullContainer(c.container);
      if (r.changed) toast.success(`${c.container}: new image pulled — restart to pick it up`);
      else toast.message(`${c.container}: already on latest`);
      onAfter?.();
    } catch (e) { toast.error(e.message); }
    finally { setPulling(false); }
  };

  const restart = async () => {
    setRestarting(true);
    try {
      await updatesApi.restartContainer(c.container);
      toast.success(`${c.container} restarted`);
      onAfter?.();
    } catch (e) { toast.error(e.message); }
    finally { setRestarting(false); }
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_140px_180px] gap-3 px-3.5 py-1.5 border-b border-border/40 last:border-0 font-mono text-[11.5px] items-center">
      <span className="text-text truncate">{c.container}</span>
      <span className="text-text-dim truncate" title={c.image}>{c.image}</span>
      <span>
        {c.behindLocal ? (
          <span className="inline-flex items-center gap-1 text-warn text-[10.5px]">
            <RotateCw size={10} /> behind ({c.runningId} → {c.latestLocalId})
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-up text-[10.5px]">
            <CheckCircle2 size={10} /> running latest
          </span>
        )}
      </span>
      <div className="flex justify-end gap-1">
        <button
          onClick={pull}
          disabled={pulling}
          className="rounded border border-border bg-surface text-text-dim hover:text-info hover:border-info/40 hover:bg-info/5 px-2 py-1 text-[10.5px] transition-colors disabled:opacity-50"
        >
          {pulling ? 'pulling…' : 'pull'}
        </button>
        <button
          onClick={restart}
          disabled={restarting}
          className={cn(
            'rounded border px-2 py-1 text-[10.5px] transition-colors disabled:opacity-50',
            c.behindLocal
              ? 'border-warn/40 bg-warn/5 text-warn hover:bg-warn/10'
              : 'border-border bg-surface text-text-dim hover:text-text hover:border-border-strong',
          )}
        >
          {restarting ? 'restarting…' : 'restart'}
        </button>
      </div>
    </div>
  );
}

function StackCard({ stack }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3 flex flex-col gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <FileCode size={13} className="text-text-dimmer shrink-0" />
        <span className="font-mono text-[13px] text-text-bright truncate">{stack.name}</span>
        <span className="font-mono text-[10px] text-text-dimmer ml-auto">{fmtAge(stack.modifiedSec)}</span>
      </div>
      <div className="font-mono text-[10.5px] text-text-dimmer truncate" title={stack.path}>{stack.path}</div>
      {stack.services.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-0.5">
          {stack.services.slice(0, 8).map((s) => (
            <span key={s} className="inline-flex items-center gap-1 rounded border border-border bg-bg px-1.5 py-[1px] font-mono text-[10px] text-text">
              <Layers size={9} className="text-text-dimmer" />
              {s}
            </span>
          ))}
          {stack.services.length > 8 && (
            <span className="font-mono text-[10px] text-text-dimmer">+{stack.services.length - 8}</span>
          )}
        </div>
      )}
      <div className="flex gap-1.5 mt-1">
        <button
          onClick={() => runInTerminal(`cd ${stack.path.replace(/\/[^/]+$/, '')} && docker compose pull && docker compose up -d`)}
          className="flex-1 rounded border border-border bg-surface text-text-dim hover:text-info hover:border-info/40 hover:bg-info/5 px-2 py-1 font-mono text-[10.5px] inline-flex items-center justify-center gap-1.5 transition-colors"
          title="open the global terminal with `cd … && docker compose pull && docker compose up -d` queued"
        >
          <TerminalIcon size={10} /> pull + up -d
        </button>
        <button
          onClick={() => runInTerminal(`cd ${stack.path.replace(/\/[^/]+$/, '')} && docker compose ps`)}
          className="rounded border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong px-2 py-1 font-mono text-[10.5px] inline-flex items-center gap-1.5 transition-colors"
          title="open terminal with `docker compose ps` queued"
        >
          <TerminalIcon size={10} /> ps
        </button>
      </div>
    </div>
  );
}
