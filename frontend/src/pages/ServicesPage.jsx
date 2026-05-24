import React from 'react';
import { toast } from 'sonner';
import {
  ArrowUpRight, Layers, Play, Square, RotateCw, RefreshCw, Pin, Cog,
} from 'lucide-react';
import { useServices, useHost } from '../api.jsx';
import { servicesApi } from '../services/index.js';
import { ServiceDrawer } from '../components/ServiceDrawer.jsx';
import { DataTable, StatusBadge, DockerIcon } from '../components/ui/index.js';
import { rewriteUrl } from '../lib/hosts.js';
import { cn } from '../lib/cn.js';

const STATUS_ORDER = { up: 0, unhealthy: 1, idle: 2, static: 3, down: 4, missing: 5 };

export function ServicesPage() {
  const [svcResp] = useServices();
  const { activeHost } = useHost();
  const [openId, setOpenId] = React.useState(null);
  const [busyId, setBusyId] = React.useState(null);
  const [bulkRunning, setBulkRunning] = React.useState(false);
  const [selection, setSelection] = React.useState(() => new Set());
  const [filterKind, setFilterKind] = React.useState('all');
  const [filterStatus, setFilterStatus] = React.useState('all');

  const services = svcResp?.services || [];
  const counts = svcResp?.counts || {};

  React.useEffect(() => {
    const onOpen = (e) => setOpenId(e.detail?.id || null);
    window.addEventListener('homelab:open-service', onOpen);
    return () => window.removeEventListener('homelab:open-service', onOpen);
  }, []);

  const filtered = React.useMemo(() => {
    let r = services.slice();
    if (filterKind   !== 'all') r = r.filter((s) => s.kind === filterKind);
    if (filterStatus !== 'all') {
      if (filterStatus === 'unhealthy') r = r.filter((s) => ['down','unhealthy'].includes(s.status));
      else                              r = r.filter((s) => s.status === filterStatus);
    }
    return r;
  }, [services, filterKind, filterStatus]);

  const doAction = async (id, action) => {
    setBusyId(id);
    try { await servicesApi.runAction(id, action); toast.success(`${action} → ok`); }
    catch (err) { toast.error(`${action}: ${err.message}`); }
    finally { setBusyId(null); }
  };

  const doBulk = async (action) => {
    if (!selection.size) return;
    if (!confirm(`${action} ${selection.size} services?`)) return;
    setBulkRunning(true);
    let ok = 0, fail = 0;
    for (const id of selection) {
      try { await servicesApi.runAction(id, action); ok++; }
      catch { fail++; }
    }
    setBulkRunning(false);
    toast[fail ? 'warning' : 'success'](`${action}: ${ok} ok${fail ? `, ${fail} failed` : ''}`);
  };

  const columns = [
    {
      key: 'status', label: '', width: 'w-8', sortable: true,
      accessor: (s) => STATUS_ORDER[s.status] ?? 9,
      render: (s) => <StatusBadge status={s.status} variant="dot" />,
    },
    {
      key: 'name', label: 'name', sortable: true,
      render: (s) => (
        <button
          onClick={(e) => { e.stopPropagation(); setOpenId(s.id); }}
          className="inline-flex items-center gap-1.5 text-text-bright hover:text-info transition-colors text-left"
        >
          <span className="truncate font-medium">{s.name}</span>
          {s.pinned ? <Pin size={11} className="text-info shrink-0" /> : null}
        </button>
      ),
    },
    {
      key: 'kind', label: 'kind', sortable: true, width: 'w-24',
      render: (s) => (
        <span className="inline-flex items-center gap-1.5">
          {s.kind === 'docker'
            ? <DockerIcon size={11} className="text-info" />
            : s.kind === 'systemd'
              ? <Cog size={11} strokeWidth={1.7} className="text-text-dim" />
              : null}
          <span>{s.kind}</span>
        </span>
      ),
    },
    { key: 'category', label: 'category', sortable: true, width: 'w-28' },
    {
      key: 'ref', label: 'ref', sortable: true,
      render: (s) => <span title={s.ref} className="truncate inline-block max-w-[220px]">{s.ref}</span>,
    },
    {
      key: 'url', label: 'url',
      render: (s) => {
        const href = s.url ? rewriteUrl(s.url, activeHost?.base) : null;
        return href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-info hover:underline truncate max-w-[260px]"
            title={href}
          >
            <ArrowUpRight size={11} />
            <span className="truncate">{href.replace(/^https?:\/\//, '')}</span>
          </a>
        ) : <span className="text-text-faint">—</span>;
      },
    },
    {
      key: 'actions', label: '', width: 'w-44',
      render: (s) => (
        <div className="flex items-center gap-1">
          <RowAction icon={Play}    onClick={(e) => { e.stopPropagation(); doAction(s.id, 'start');   }} busy={busyId === s.id} label="start" />
          <RowAction icon={RotateCw} onClick={(e) => { e.stopPropagation(); doAction(s.id, 'restart'); }} busy={busyId === s.id} label="restart" />
          <RowAction icon={Square}  onClick={(e) => { e.stopPropagation(); doAction(s.id, 'stop');    }} busy={busyId === s.id} label="stop" variant="warn" />
          <button
            onClick={(e) => { e.stopPropagation(); setOpenId(s.id); }}
            className="ml-1 px-2 py-1 rounded text-[10.5px] text-text-dim hover:text-text-bright hover:bg-surface-2 transition-colors"
          >
            details →
          </button>
        </div>
      ),
    },
  ];

  const openService = services.find((s) => s.id === openId) || null;

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
            <Layers size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="font-mono text-xl text-text-bright tracking-tight">services</h1>
            <p className="mt-1 text-sm text-text-dim">
              fleet table — sort, filter, bulk-control every docker container and systemd unit
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-text-dim">
          <span><strong className="text-up">{counts.up ?? 0}</strong> up</span>
          <span><strong className="text-warn">{(counts.unhealthy ?? 0) + (counts.idle ?? 0)}</strong> warn</span>
          <span><strong className="text-down">{counts.down ?? 0}</strong> down</span>
          <span><strong className="text-text">{filtered.length}</strong> shown</span>
        </div>
      </header>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r) => r.id}
        defaultSort={{ key: 'status', dir: 'asc' }}
        selectable
        selection={selection}
        onSelectionChange={setSelection}
        searchKeys={['name', 'kind', 'category', 'ref']}
        onRowClick={(s) => setOpenId(s.id)}
        rowClassName={(s) => s.status === 'down' && 'opacity-60'}
        toolbar={
          <>
            <Segmented value={filterKind} onChange={setFilterKind} options={[
              ['all','all'],['docker','docker'],['systemd','systemd'],
            ]} />
            <Segmented value={filterStatus} onChange={setFilterStatus} options={[
              ['all','all'],['up','up'],['unhealthy','issues'],['down','down'],['idle','idle'],
            ]} />
          </>
        }
        bulkActions={
          <>
            <BulkButton icon={RotateCw} label="restart" onClick={() => doBulk('restart')} loading={bulkRunning} />
            <BulkButton icon={Square}  label="stop"    onClick={() => doBulk('stop')}    loading={bulkRunning} variant="warn" />
            <BulkButton icon={Play}    label="start"   onClick={() => doBulk('start')}   loading={bulkRunning} variant="primary" />
          </>
        }
      />

      <div className="flex items-center justify-between gap-3 text-[10.5px] font-mono text-text-dimmer">
        <span>{svcResp?.hiddenCount ? `${svcResp.hiddenCount} hidden via DB metadata` : 'no hidden services'}</span>
        <span>click name or row → drawer · click column → sort · ⌘K palette</span>
      </div>

      <ServiceDrawer
        svc={openService}
        open={!!openId && !!openService}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="flex gap-1 p-[3px] rounded-full border border-border bg-bg">
      {options.map(([id, label]) => {
        const selected = id === value;
        return (
          <button
            key={id}
            onClick={() => onChange(id)}
            className={cn(
              'px-2.5 py-[5px] rounded-full font-mono text-[11px] tracking-[0.04em] lowercase transition-colors',
              selected
                ? 'bg-surface-3 text-text-bright shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
                : 'text-text-dim hover:text-text',
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function RowAction({ icon: Icon, label, onClick, busy, variant = 'default' }) {
  const cls = {
    default: 'text-text-dim hover:text-text-bright hover:bg-surface-2',
    warn:    'text-text-dim hover:text-warn hover:bg-warn/10',
  }[variant];
  return (
    <button
      onClick={onClick}
      disabled={busy}
      title={label}
      className={cn(
        'h-7 w-7 grid place-items-center rounded transition-colors disabled:opacity-40',
        cls,
      )}
    >
      {busy ? <RefreshCw size={12} className="animate-spin" /> : <Icon size={12} strokeWidth={1.7} />}
    </button>
  );
}

function BulkButton({ icon: Icon, label, onClick, loading, variant = 'default' }) {
  const cls = {
    default: 'border-border bg-surface text-text hover:border-border-strong',
    primary: 'border-info/40 bg-info/10 text-info hover:bg-info/15',
    warn:    'border-warn/40 bg-warn/10 text-warn hover:bg-warn/15',
  }[variant];
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-all disabled:opacity-50',
        cls,
      )}
    >
      {loading ? <RefreshCw size={11} className="animate-spin" /> : <Icon size={11} />}
      {label}
    </button>
  );
}
