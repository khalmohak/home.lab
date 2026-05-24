import React from 'react';
import { toast } from 'sonner';
import { Play, Square, RotateCw, Trash2, ScrollText, TerminalSquare, Pause, Eye } from 'lucide-react';
import { DataTable, StatusBadge, PageLoader } from '../../components/ui/index.js';
import { dockerApi } from '../../services/index.js';
import { cn } from '../../lib/cn.js';
import { formatBytes, usePoll, StateBadge } from './lib.jsx';
import { ContainerDrawer } from './ContainerDrawer.jsx';

export function ContainersTab() {
  const [containers] = usePoll(() => dockerApi.listContainers({ stats: true }), 4000);
  const [busy, setBusy] = React.useState(null);
  const [openId, setOpenId] = React.useState(null);
  const [openTab, setOpenTab] = React.useState('logs');
  const [selection, setSelection] = React.useState(() => new Set());
  const [filterState, setFilterState] = React.useState('all');

  const all = containers || [];
  const filtered = React.useMemo(() => {
    if (filterState === 'all') return all;
    if (filterState === 'running') return all.filter((c) => c.state === 'running');
    if (filterState === 'stopped') return all.filter((c) => c.state !== 'running');
    return all;
  }, [all, filterState]);

  const counts = React.useMemo(() => ({
    total:   all.length,
    running: all.filter((c) => c.state === 'running').length,
    stopped: all.filter((c) => c.state !== 'running').length,
  }), [all]);

  if (containers == null) return <PageLoader label="loading containers…" />;

  const doAction = async (id, action) => {
    setBusy(id + ':' + action);
    try {
      await dockerApi.containerAction(id, action);
      toast.success(`${action} → ${id.slice(0, 8)}`);
    } catch (e) {
      toast.error(`${action}: ${e.message}`);
    } finally {
      setBusy(null);
    }
  };

  const openContainer = (id, tab = 'inspect') => {
    setOpenId(id);
    setOpenTab(tab);
  };

  const columns = [
    {
      key: 'state', label: '', width: 'w-24', sortable: true,
      render: (c) => <StateBadge state={c.state} />,
    },
    {
      key: 'name', label: 'name', sortable: true,
      render: (c) => (
        <button
          onClick={(e) => { e.stopPropagation(); openContainer(c.id, 'inspect'); }}
          className="text-left text-text-bright hover:text-info transition-colors truncate font-medium"
        >
          {c.name}
        </button>
      ),
    },
    {
      key: 'image', label: 'image', sortable: true,
      render: (c) => (
        <span className="font-mono text-[11px] text-text-dim truncate inline-block max-w-[280px]" title={c.image}>
          {c.image}
        </span>
      ),
    },
    {
      key: 'stack', label: 'stack', sortable: true, width: 'w-36',
      render: (c) => c.stack
        ? <span className="font-mono text-[11px] text-info">{c.stack}</span>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'cpu', label: 'cpu %', sortable: true, align: 'right', width: 'w-20',
      accessor: (c) => c.stats?.cpuPct ?? -1,
      render: (c) => c.stats
        ? <span className={cn('font-mono text-[11px]', c.stats.cpuPct > 80 ? 'text-down' : c.stats.cpuPct > 40 ? 'text-warn' : 'text-text')}>
            {c.stats.cpuPct.toFixed(1)}
          </span>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'mem', label: 'mem', sortable: true, align: 'right', width: 'w-32',
      accessor: (c) => c.stats?.mem?.usage ?? -1,
      render: (c) => c.stats?.mem?.limit
        ? <span className="font-mono text-[11px] text-text">
            {formatBytes(c.stats.mem.usage)}
            <span className="text-text-dimmer"> / {formatBytes(c.stats.mem.limit)}</span>
          </span>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'net', label: 'net rx/tx', sortable: true, align: 'right', width: 'w-32',
      accessor: (c) => (c.stats?.net?.rx ?? 0) + (c.stats?.net?.tx ?? 0),
      render: (c) => c.stats
        ? <span className="font-mono text-[10.5px] text-text-dim">
            {formatBytes(c.stats.net.rx)} / {formatBytes(c.stats.net.tx)}
          </span>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'ports', label: 'ports', width: 'w-44',
      render: (c) => {
        const published = c.ports.filter((p) => p.public);
        if (!published.length) return <span className="text-text-faint">—</span>;
        const first = published[0];
        return (
          <span className="font-mono text-[11px] text-text-dim">
            {first.public}→{first.private}/{first.type}
            {published.length > 1 && <span className="text-text-faint"> +{published.length - 1}</span>}
          </span>
        );
      },
    },
    {
      key: 'actions', label: '', width: 'w-56',
      render: (c) => {
        const isRunning = c.state === 'running';
        const isPaused  = c.state === 'paused';
        return (
          <div className="flex items-center gap-0.5">
            {isRunning && !isPaused && (
              <RowBtn icon={Pause}   label="pause"   onClick={(e) => { e.stopPropagation(); doAction(c.id, 'pause'); }}   busy={busy === c.id + ':pause'} />
            )}
            {isPaused && (
              <RowBtn icon={Play}    label="unpause" onClick={(e) => { e.stopPropagation(); doAction(c.id, 'unpause'); }} busy={busy === c.id + ':unpause'} />
            )}
            {!isRunning && (
              <RowBtn icon={Play}    label="start"   onClick={(e) => { e.stopPropagation(); doAction(c.id, 'start');   }} busy={busy === c.id + ':start'} variant="up" />
            )}
            <RowBtn icon={RotateCw}  label="restart" onClick={(e) => { e.stopPropagation(); doAction(c.id, 'restart'); }} busy={busy === c.id + ':restart'} />
            {isRunning && (
              <RowBtn icon={Square}  label="stop"    onClick={(e) => { e.stopPropagation(); doAction(c.id, 'stop');    }} busy={busy === c.id + ':stop'} variant="warn" />
            )}
            <RowBtn icon={ScrollText}    label="logs"  onClick={(e) => { e.stopPropagation(); openContainer(c.id, 'logs');  }} />
            <RowBtn icon={TerminalSquare} label="exec" onClick={(e) => { e.stopPropagation(); openContainer(c.id, 'exec'); }} />
            <RowBtn icon={Eye}       label="inspect" onClick={(e) => { e.stopPropagation(); openContainer(c.id, 'inspect'); }} />
          </div>
        );
      },
    },
  ];

  const doBulk = async (action) => {
    if (!selection.size) return;
    if (!confirm(`${action} ${selection.size} containers?`)) return;
    let ok = 0, fail = 0;
    for (const id of selection) {
      try { await dockerApi.containerAction(id, action); ok++; }
      catch { fail++; }
    }
    toast[fail ? 'warning' : 'success'](`${action}: ${ok} ok${fail ? `, ${fail} failed` : ''}`);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 font-mono text-[11px] text-text-dim">
        <span><strong className="text-up">{counts.running}</strong> running</span>
        <span><strong className="text-down">{counts.stopped}</strong> stopped</span>
        <span><strong className="text-text">{counts.total}</strong> total</span>
        <span className="ml-auto text-text-dimmer">stats refresh every 4s</span>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r) => r.id}
        defaultSort={{ key: 'state', dir: 'asc' }}
        selectable
        selection={selection}
        onSelectionChange={setSelection}
        searchKeys={['name', 'image', 'stack', 'id']}
        onRowClick={(c) => openContainer(c.id, 'inspect')}
        toolbar={
          <Segmented value={filterState} onChange={setFilterState} options={[
            ['all', 'all'], ['running', 'running'], ['stopped', 'stopped'],
          ]} />
        }
        bulkActions={
          <>
            <BulkBtn icon={Play}    label="start"   onClick={() => doBulk('start')} />
            <BulkBtn icon={RotateCw} label="restart" onClick={() => doBulk('restart')} />
            <BulkBtn icon={Square}  label="stop"    onClick={() => doBulk('stop')} variant="warn" />
            <BulkBtn icon={Trash2}  label="remove"  onClick={() => doBulk('remove')} variant="danger" />
          </>
        }
      />

      <ContainerDrawer
        id={openId}
        open={!!openId}
        onClose={() => setOpenId(null)}
        initialTab={openTab}
      />
    </div>
  );
}

function RowBtn({ icon: Icon, label, onClick, busy, variant }) {
  const color = variant === 'warn' ? 'hover:text-warn'
              : variant === 'up'   ? 'hover:text-up'
              : 'hover:text-text-bright';
  return (
    <button
      onClick={onClick}
      disabled={busy}
      title={label}
      className={cn(
        'grid h-7 w-7 place-items-center rounded text-text-dim transition-colors',
        'hover:bg-surface-2 disabled:opacity-40',
        color,
      )}
    >
      <Icon size={12} strokeWidth={1.8} className={busy ? 'animate-spin' : ''} />
    </button>
  );
}

function BulkBtn({ icon: Icon, label, onClick, variant }) {
  const cls = variant === 'warn'   ? 'hover:border-warn/40 hover:text-warn'
            : variant === 'danger' ? 'hover:border-down/40 hover:text-down'
            : 'hover:text-text-bright';
  return (
    <button onClick={onClick} className={cn('action-pill', cls)}>
      <Icon size={11} /> {label}
    </button>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="inline-flex rounded-md border border-border bg-surface p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={cn(
            'px-3 py-1 font-mono text-[11px] rounded transition-colors',
            value === v ? 'bg-surface-2 text-text-bright' : 'text-text-dim hover:text-text',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
