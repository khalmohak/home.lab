import React from 'react';
import { toast } from 'sonner';
import { Play, RefreshCw, Calendar } from 'lucide-react';
import { systemdApi } from '../../services/index.js';
import { DataTable, Skeleton, Tag } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';
import { UnitDetailSheet } from './UnitDetailSheet.jsx';

export function TimersTab() {
  const [rows, setRows] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [busy, setBusy] = React.useState(null);
  const [open, setOpen] = React.useState(null);

  const load = React.useCallback(() => {
    setRows(null); setError(null);
    systemdApi.timers().then(setRows).catch((e) => setError(e.message));
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const runNow = async (unit) => {
    // systemctl start <timer> doesn't actually fire the activated unit — we
    // need to start the unit the timer activates.
    const target = rows?.find((r) => r.unit === unit)?.activates || unit;
    setBusy(unit);
    try { await systemdApi.unitAction(target, 'start'); toast.success(`triggered ${target}`); load(); }
    catch (e) { toast.error(`run-now failed: ${e.message}`); }
    finally { setBusy(null); }
  };

  const columns = [
    {
      key: 'unit', label: 'timer', sortable: true,
      render: (r) => (
        <button onClick={() => setOpen(r.unit)} className="text-text-bright hover:text-info transition-colors text-left">
          {r.unit}
        </button>
      ),
    },
    {
      key: 'activates', label: 'activates', sortable: true,
      render: (r) => r.activates
        ? <button onClick={() => setOpen(r.activates)} className="text-info hover:underline text-left">{r.activates}</button>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'calendar', label: 'schedule', width: 'w-44',
      render: (r) => {
        if (r.calendar) return <Tag variant="info"><Calendar size={9} className="mr-0.5" />{r.calendar}</Tag>;
        if (r.onBoot)   return <Tag>OnBootSec={r.onBoot}</Tag>;
        if (r.onActive) return <Tag>OnActive={r.onActive}</Tag>;
        return <span className="text-text-faint">—</span>;
      },
    },
    { key: 'next', label: 'next', width: 'w-44',
      render: (r) => <span className="text-text-dim tabular-nums">{r.next || '—'}</span> },
    { key: 'left', label: 'in', width: 'w-28',
      render: (r) => <span className="text-text-dim tabular-nums">{r.left || '—'}</span> },
    { key: 'last', label: 'last', width: 'w-44',
      render: (r) => <span className="text-text-dim tabular-nums">{r.last || '—'}</span> },
    {
      key: 'actions', label: '', width: 'w-32',
      render: (r) => (
        <button
          onClick={(e) => { e.stopPropagation(); runNow(r.unit); }}
          disabled={busy === r.unit}
          className="inline-flex items-center gap-1 rounded border border-info/30 bg-info/5 px-2 py-1 font-mono text-[10.5px] text-info hover:bg-info/15 transition-all disabled:opacity-40"
        >
          {busy === r.unit ? <RefreshCw size={10} className="animate-spin" /> : <Play size={10} />}
          run now
        </button>
      ),
    },
  ];

  if (error) return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] text-text-dim">
          {rows ? `${rows.length} timers` : 'loading…'}
        </span>
        <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
      </div>

      {!rows ? <Skeleton className="h-64 w-full" /> : (
        <DataTable
          data={rows}
          columns={columns}
          getRowId={(r) => r.unit}
          searchKeys={['unit', 'activates', 'calendar']}
          searchPlaceholder="search timers…"
          defaultSort={{ key: 'next', dir: 'asc' }}
          onRowClick={(r) => setOpen(r.unit)}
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
