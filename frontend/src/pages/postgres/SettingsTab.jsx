import React from 'react';
import { toast } from 'sonner';
import { RefreshCw, Search, RotateCw, AlertTriangle } from 'lucide-react';
import { postgresApi } from '../../services/index.js';
import { DataTable, Skeleton, Stat, Tag } from '../../components/ui/index.js';

export function SettingsTab() {
  const [rows, setRows] = React.useState(null);
  const [wal, setWal]   = React.useState(null);
  const [filter, setFilter] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);

  const load = React.useCallback((q) => {
    postgresApi.settings(q).then(setRows).catch((e) => setError(e.message));
    postgresApi.walInfo().then(setWal).catch(() => {});
  }, []);

  React.useEffect(() => { load(''); }, [load]);

  const reload = async () => {
    setBusy(true);
    try {
      await postgresApi.runAction('reload');
      toast.success('pg_reload_conf() ok');
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  if (error) return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;

  const columns = [
    { key: 'name', label: 'name', sortable: true,
      render: (r) => <code className="text-text-bright">{r.name}</code> },
    { key: 'value', label: 'value', sortable: true,
      render: (r) => <span className="font-mono text-info">{r.value}{r.unit ? ` ${r.unit}` : ''}</span> },
    { key: 'category', label: 'category', sortable: true, width: 'w-48',
      render: (r) => <span className="text-text-dim">{r.category}</span> },
    { key: 'source',   label: 'source',   sortable: true, width: 'w-32',
      render: (r) => <span className="text-text-dim">{r.source}</span> },
    {
      key: 'pending', label: '', width: 'w-32',
      render: (r) => r.pending_restart
        ? <Tag variant="warn"><AlertTriangle size={9} className="mr-0.5"/>restart pending</Tag>
        : null,
    },
  ];

  return (
    <div className="space-y-4">
      {wal && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Stat label="current WAL LSN" value={wal.lsn || '—'} tone="info" />
          <Stat label="insert LSN"      value={wal.insert_lsn || '—'} tone="info" />
          <Stat
            label="WAL dir"
            value={wal.dir?.files != null ? wal.dir.files : '—'}
            unit="files"
            sub={wal.dir?.bytes != null ? `${(Number(wal.dir.bytes) / (1024 * 1024)).toFixed(0)} MB` : (wal.dir?.error || '')}
            tone="default"
          />
        </div>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="relative">
          <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-dimmer" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') load(filter); }}
            placeholder="filter settings (Enter to search)…"
            className="pl-7 pr-3 py-1.5 min-w-[300px] rounded-full border border-border bg-surface font-mono text-xs text-text outline-none focus:border-info"
          />
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { setFilter(''); load(''); }} className="action-pill">interesting subset</button>
          <button onClick={reload} disabled={busy} className="action-pill action-primary">
            {busy ? <RefreshCw size={12} className="animate-spin" /> : <RotateCw size={12} />}
            pg_reload_conf
          </button>
        </div>
      </div>

      {!rows ? <Skeleton className="h-48 w-full" /> : (
        <DataTable
          data={rows}
          columns={columns}
          getRowId={(r) => r.name}
          dense
          defaultSort={{ key: 'category', dir: 'asc' }}
        />
      )}
    </div>
  );
}
