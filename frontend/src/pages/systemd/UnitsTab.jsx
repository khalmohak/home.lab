import React from 'react';
import { toast } from 'sonner';
import { Play, Square, RotateCw, RefreshCw, Lock } from 'lucide-react';
import { systemdApi } from '../../services/index.js';
import { DataTable, StatusBadge, Skeleton, Tag } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';
import { UnitDetailSheet } from './UnitDetailSheet.jsx';

const STATE_FILTERS = [
  ['all',     'all'],
  ['active',  'active'],
  ['failed',  'failed'],
  ['running', 'running'],
  ['inactive','inactive'],
  ['enabled', 'enabled'],
  ['disabled','disabled'],
  ['masked',  'masked'],
];

// Reusable units table. `kinds` is a string list ('service' | 'socket' | …).
export function UnitsTab({ kinds = ['service'] }) {
  const [rows, setRows] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [state, setState] = React.useState('active');
  const [busy, setBusy] = React.useState(null);
  const [open, setOpen] = React.useState(null);

  const load = React.useCallback(() => {
    setRows(null); setError(null);
    const states = state === 'all' ? null : [state];
    systemdApi.units({ kinds: kinds.join(','), states: states?.join(',') })
      .then(setRows).catch((e) => setError(e.message));
  }, [kinds, state]);
  React.useEffect(() => { load(); }, [load]);

  const doAction = async (unit, action) => {
    setBusy(`${unit}:${action}`);
    try { await systemdApi.unitAction(unit, action); toast.success(`${action} ${unit}`); load(); }
    catch (e) { toast.error(`${action} ${unit}: ${e.message}`); }
    finally { setBusy(null); }
  };

  const columns = [
    {
      key: 'status', label: '', width: 'w-8', sortable: true,
      accessor: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} variant="dot" />,
    },
    {
      key: 'name', label: 'unit', sortable: true,
      render: (r) => (
        <button onClick={() => setOpen(r.name)} className="text-text-bright hover:text-info transition-colors text-left">
          {r.name}
        </button>
      ),
    },
    { key: 'active', label: 'active', sortable: true, width: 'w-24' },
    { key: 'sub',    label: 'sub',    sortable: true, width: 'w-24' },
    { key: 'description', label: 'description',
      render: (r) => <span className="truncate inline-block max-w-[440px] text-text-dim" title={r.description}>{r.description}</span> },
    {
      key: 'actions', label: '', width: 'w-44',
      render: (r) => (
        <div className="flex items-center gap-1 justify-end">
          <RowAction icon={Play}     onClick={(e) => { e.stopPropagation(); doAction(r.name, 'start');   }} busy={busy === `${r.name}:start`} />
          <RowAction icon={RotateCw} onClick={(e) => { e.stopPropagation(); doAction(r.name, 'restart'); }} busy={busy === `${r.name}:restart`} />
          <RowAction icon={Square}   onClick={(e) => { e.stopPropagation(); doAction(r.name, 'stop');    }} busy={busy === `${r.name}:stop`} variant="warn" />
          <button
            onClick={(e) => { e.stopPropagation(); setOpen(r.name); }}
            className="ml-1 px-2 py-1 rounded text-[10.5px] text-text-dim hover:text-text-bright hover:bg-surface-2 transition-colors"
          >
            details →
          </button>
        </div>
      ),
    },
  ];

  if (error) return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex gap-1 p-[3px] rounded-full border border-border bg-bg">
          {STATE_FILTERS.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setState(id)}
              className={cn(
                'px-2.5 py-[5px] rounded-full font-mono text-[11px] tracking-[0.04em] lowercase transition-colors',
                state === id
                  ? 'bg-surface-3 text-text-bright shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
                  : 'text-text-dim hover:text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="font-mono text-[11px] text-text-dim ml-2">
          {rows ? `${rows.length} ${kinds.join('/')} units` : 'loading…'}
        </span>
        <div className="flex-1" />
        <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
      </div>

      {!rows ? <Skeleton className="h-64 w-full" /> : (
        <DataTable
          data={rows}
          columns={columns}
          getRowId={(r) => r.name}
          searchKeys={['name', 'description']}
          searchPlaceholder="search units…"
          defaultSort={{ key: 'name', dir: 'asc' }}
          onRowClick={(r) => setOpen(r.name)}
          dense
        />
      )}

      <UnitDetailSheet
        unit={open}
        open={!!open}
        onClose={() => setOpen(null)}
        onChanged={load}
      />
    </div>
  );
}

function RowAction({ icon: Icon, onClick, busy, variant = 'default' }) {
  const cls = {
    default: 'text-text-dim hover:text-text-bright hover:bg-surface-2',
    warn:    'text-text-dim hover:text-warn hover:bg-warn/10',
  }[variant];
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={cn('h-7 w-7 grid place-items-center rounded transition-colors disabled:opacity-40', cls)}
    >
      {busy ? <RefreshCw size={12} className="animate-spin" /> : <Icon size={12} strokeWidth={1.7} />}
    </button>
  );
}
