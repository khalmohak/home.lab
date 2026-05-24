import React from 'react';
import { toast } from 'sonner';
import {
  Database, RefreshCw, Search, Trash2, AlertTriangle, Boxes, Info,
} from 'lucide-react';
import { storageApi } from '../../services/index.js';
import { EmptyState, ConfirmDialog, Sheet } from '../../components/ui/index.js';
import * as Dialog from '@radix-ui/react-dialog';
import { cn } from '../../lib/cn.js';

function fmtBytes(bytes, fixed = 1) {
  if (bytes == null || bytes < 0) return '—';
  if (isNaN(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(fixed)} ${units[i]}`;
}

export function VolumesTab() {
  const [data, setData] = React.useState(null);
  const [err, setErr]   = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState('all'); // all | inUse | dangling
  const [inspectName, setInspectName] = React.useState(null);
  const [removeTarget, setRemoveTarget] = React.useState(null);
  const [pruneOpen, setPruneOpen]       = React.useState(false);

  const fetchOnce = React.useCallback(async () => {
    setLoading(true);
    try { setData(await storageApi.listVolumes()); setErr(null); }
    catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  }, []);

  React.useEffect(() => { fetchOnce(); }, [fetchOnce]);

  const volumes = data?.volumes || [];
  const summary = data?.summary || {};
  const q = query.trim().toLowerCase();

  const filtered = React.useMemo(() => {
    return volumes.filter((v) => {
      if (filter === 'inUse'    && v.dangling) return false;
      if (filter === 'dangling' && !v.dangling) return false;
      if (!q) return true;
      if (v.name.toLowerCase().includes(q)) return true;
      if (v.project?.toLowerCase().includes(q)) return true;
      if (v.containers.some((c) => c.container.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [volumes, filter, q]);

  const handleRemove = async () => {
    if (!removeTarget) return;
    try {
      await storageApi.removeVolume(removeTarget.name, { force: removeTarget.force });
      toast.success(`removed ${removeTarget.name}`);
      fetchOnce();
    } catch (e) { toast.error(e.message); }
    finally { setRemoveTarget(null); }
  };

  const handlePrune = async () => {
    try {
      const r = await storageApi.pruneVolumes();
      const n = r.deleted.length;
      toast.success(`pruned ${n} ${n === 1 ? 'volume' : 'volumes'} · reclaimed ${fmtBytes(r.reclaimedSpace, 1)}`);
      fetchOnce();
    } catch (e) { toast.error(e.message); }
    finally { setPruneOpen(false); }
  };

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Counters + actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <Counter label="volumes"     value={summary.count ?? '—'} hint="total" />
        <Counter label="total size"  value={fmtBytes(summary.totalSize, 1)} hint="resident" />
        <Counter label="dangling"    value={summary.dangling ?? 0}
          hint={`${fmtBytes(summary.danglingSize, 1)} freeable`}
          tone={summary.dangling > 0 ? 'warn' : 'ok'} />
        <button
          onClick={() => setPruneOpen(true)}
          disabled={!summary.dangling}
          className={cn(
            'flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors disabled:opacity-50',
            summary.dangling
              ? 'border-warn/35 bg-warn/5 hover:bg-warn/10 text-warn'
              : 'border-border bg-surface text-text-dimmer',
          )}
        >
          <Trash2 size={14} strokeWidth={1.6} />
          <div className="min-w-0 flex-1">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-text-dimmer">prune</div>
            <div className="font-mono text-[13px]">remove dangling…</div>
          </div>
        </button>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
          {[
            { id: 'all',      label: `all · ${volumes.length}` },
            { id: 'inUse',    label: `in use · ${volumes.length - (summary.dangling||0)}` },
            { id: 'dangling', label: `dangling · ${summary.dangling||0}` },
          ].map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={cn(
                'px-2.5 py-1.5 rounded-md font-mono text-[11px] transition-colors',
                filter === id
                  ? 'bg-bg text-text-bright shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
                  : 'text-text-dim hover:text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-dimmer pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="name / project / container…"
            className="pl-7 pr-3 py-1.5 min-w-[260px] rounded-full border border-border bg-surface font-mono text-xs text-text placeholder:text-text-dimmer outline-none focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all"
          />
        </div>
        <span className="font-mono text-[10.5px] text-text-dimmer ml-1">
          {filtered.length} of {volumes.length}
        </span>
        <button onClick={fetchOnce} disabled={loading} className="action-pill ml-auto" title="refresh">
          <RefreshCw size={11} className={cn(loading && 'animate-spin')} />
          refresh
        </button>
      </div>

      {err && (
        <div className="rounded-lg border border-down/25 bg-down/5 px-3.5 py-2.5 font-mono text-xs text-[#ffb4b4]">
          {err}
        </div>
      )}

      {/* Table */}
      <div className="flex-1 min-h-0 rounded-xl border border-border bg-surface/30 overflow-hidden">
        <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_90px_minmax(0,1fr)_100px_90px] gap-3 px-3.5 py-2 border-b border-border bg-surface font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer">
          <span>name</span>
          <span>project</span>
          <span className="text-right">size</span>
          <span>attached</span>
          <span>status</span>
          <span className="text-right">action</span>
        </div>
        <div className="overflow-y-auto max-h-[calc(100vh-440px)]">
          {filtered.length === 0 && !loading ? (
            <EmptyState
              variant="inline"
              title={query ? `no volumes match "${query}"` : 'no volumes'}
            />
          ) : filtered.map((v) => (
            <Row key={v.name}
              v={v}
              onInspect={() => setInspectName(v.name)}
              onRemove={(force) => setRemoveTarget({ name: v.name, force })}
            />
          ))}
        </div>
      </div>

      <InspectSheet
        name={inspectName}
        onClose={() => setInspectName(null)}
      />

      <ConfirmDialog
        open={!!removeTarget}
        onOpenChange={(o) => { if (!o) setRemoveTarget(null); }}
        title={removeTarget ? `remove volume ${removeTarget.name}?` : ''}
        description={removeTarget?.force
          ? 'force-removes the volume even if it is referenced by a container. data is unrecoverable.'
          : 'the volume must be unused. data is unrecoverable.'}
        confirmLabel={removeTarget?.force ? 'force remove' : 'remove'}
        variant="danger"
        onConfirm={handleRemove}
      />

      <ConfirmDialog
        open={pruneOpen}
        onOpenChange={setPruneOpen}
        title={`prune ${summary.dangling || 0} dangling volumes?`}
        description={`reclaims approximately ${fmtBytes(summary.danglingSize, 1)}. only unreferenced volumes are removed.`}
        confirmLabel="prune"
        variant="warn"
        onConfirm={handlePrune}
      />
    </div>
  );
}

function Counter({ label, value, hint, tone }) {
  const toneCls = {
    warn: 'border-warn/35 bg-warn/5',
    info: 'border-info/35 bg-info/5',
    ok:   'border-border bg-surface',
  }[tone || 'ok'];
  const valueTone = {
    warn: 'text-warn',
    info: 'text-info',
    ok:   'text-text-bright',
  }[tone || 'ok'];
  return (
    <div className={cn('flex items-center gap-3 rounded-lg border px-3.5 py-2.5', toneCls)}>
      <Database size={14} className="text-text-dimmer shrink-0" strokeWidth={1.6} />
      <div className="min-w-0 flex-1">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-text-dimmer">{label}</div>
        <div className={cn('font-mono text-[15px] tabular-nums leading-tight', valueTone)}>{value}</div>
        {hint && <div className="font-mono text-[10px] text-text-dimmer">{hint}</div>}
      </div>
    </div>
  );
}

function Row({ v, onInspect, onRemove }) {
  return (
    <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_90px_minmax(0,1fr)_100px_90px] gap-3 px-3.5 py-2 border-b border-border/40 last:border-0 font-mono text-[11.5px] items-center hover:bg-surface-2/40 transition-colors">
      <button onClick={onInspect} className="text-left min-w-0 hover:text-text-bright transition-colors">
        <div className="text-text truncate">{v.name}</div>
        <div className="text-[10px] text-text-dimmer truncate">{v.driver} · {v.scope}</div>
      </button>
      <span className="text-text-dim truncate">
        {v.project || <span className="text-text-faint">—</span>}
      </span>
      <span className="text-right text-text tabular-nums">{fmtBytes(v.size, 1)}</span>
      <div className="min-w-0">
        {v.containers.length === 0 ? (
          <span className="text-text-faint text-[10.5px]">—</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {v.containers.slice(0, 3).map((c) => (
              <span
                key={c.container}
                className={cn(
                  'inline-flex items-center gap-1 rounded border px-1.5 py-[1px] font-mono text-[10px]',
                  c.state === 'running'
                    ? 'border-up/30 bg-up/5 text-up'
                    : 'border-border bg-bg text-text-dim',
                )}
                title={`${c.container} · ${c.state}`}
              >
                <Boxes size={9} strokeWidth={2} />
                {c.container}
              </span>
            ))}
            {v.containers.length > 3 && (
              <span className="text-[10px] text-text-dimmer">+{v.containers.length - 3}</span>
            )}
          </div>
        )}
      </div>
      <span>
        {v.dangling ? (
          <span className="inline-flex items-center gap-1 text-warn text-[10.5px]">
            <AlertTriangle size={10} /> dangling
          </span>
        ) : (
          <span className="text-up text-[10.5px]">in use</span>
        )}
      </span>
      <div className="flex justify-end gap-1">
        <button
          onClick={onInspect}
          className="rounded border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong px-2 py-1 text-[10.5px] transition-colors"
          title="inspect"
        >
          <Info size={11} />
        </button>
        <button
          onClick={() => onRemove(!v.dangling)}
          className="rounded border border-border bg-surface text-text-dim hover:text-down hover:border-down/40 hover:bg-down/5 px-2 py-1 text-[10.5px] transition-colors"
          title={v.dangling ? 'remove' : 'force remove (in use)'}
        >
          <Trash2 size={11} />
        </button>
      </div>
    </div>
  );
}

function InspectSheet({ name, onClose }) {
  const [data, setData] = React.useState(null);
  const [err, setErr] = React.useState(null);

  React.useEffect(() => {
    if (!name) return;
    setData(null); setErr(null);
    storageApi.inspectVolume(name).then(setData).catch((e) => setErr(e.message));
  }, [name]);

  return (
    <Sheet
      open={!!name}
      onOpenChange={(o) => !o && onClose()}
      size="md"
      header={
        <header className="flex items-center gap-3 px-6 py-4 border-b border-border">
          <div className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-surface text-text-bright">
            <Database size={17} strokeWidth={1.6} />
          </div>
          <div className="min-w-0 flex-1">
            <Dialog.Title asChild>
              <h2 className="font-mono text-base text-text-bright tracking-tight truncate">{name}</h2>
            </Dialog.Title>
            <Dialog.Description asChild>
              <p className="font-mono text-[11px] text-text-dim mt-0.5 truncate">
                docker volume · {data?.Driver || '—'}
              </p>
            </Dialog.Description>
          </div>
        </header>
      }
    >
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {err && (
          <div className="rounded-lg border border-down/25 bg-down/5 px-3 py-2 font-mono text-[11px] text-[#ffb4b4]">
            {err}
          </div>
        )}
        {data && (
          <pre className="font-mono text-[11.5px] text-text whitespace-pre-wrap break-all bg-bg border border-border rounded-lg p-3 overflow-x-auto">
            {JSON.stringify(data, null, 2)}
          </pre>
        )}
      </div>
    </Sheet>
  );
}
