import React from 'react';
import { toast } from 'sonner';
import { RefreshCw, X, Square } from 'lucide-react';
import { postgresApi } from '../../services/index.js';
import { DataTable, ConfirmDialog, Skeleton, Tag } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

const LONG_QUERY_SECS = 30;

export function ActivityTab() {
  const [rows, setRows] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [confirmAction, setConfirmAction] = React.useState(null); // {pid, action}

  const load = React.useCallback(() => {
    postgresApi.activity().then(setRows).catch((e) => setError(e.message));
  }, []);

  React.useEffect(() => {
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, [load]);

  const doAction = async (pid, action) => {
    try {
      const r = await postgresApi.activityAction(pid, action);
      toast.success(`${action} pid ${pid} ${r.ok ? '✓' : '(no effect)'}`);
      load();
    } catch (e) { toast.error(`${action} ${pid}: ${e.message}`); }
  };

  if (error) return <ErrorBox error={error} />;
  if (!rows)  return <Skeleton className="h-64 w-full" />;

  const columns = [
    { key: 'pid', label: 'pid', sortable: true, width: 'w-20',
      render: (r) => <span className="tabular-nums text-text-bright">{r.pid}</span> },
    { key: 'datname',          label: 'db',          sortable: true, width: 'w-32',
      render: (r) => r.datname || <span className="text-text-faint">—</span> },
    { key: 'usename',          label: 'user',        sortable: true, width: 'w-28' },
    { key: 'application_name', label: 'app',         sortable: true, width: 'w-32' },
    { key: 'client_addr',      label: 'client',      sortable: true, width: 'w-32',
      render: (r) => r.client_addr || <span className="text-text-faint">—</span> },
    {
      key: 'state', label: 'state', sortable: true, width: 'w-24',
      render: (r) => r.state
        ? <Tag variant={r.state === 'active' ? 'up' : r.state === 'idle in transaction' ? 'warn' : 'muted'}>{r.state}</Tag>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'query_secs', label: 'sec', sortable: true, align: 'right', width: 'w-20',
      render: (r) => r.query_secs == null
        ? <span className="text-text-faint">—</span>
        : <span className={cn('tabular-nums', r.query_secs >= LONG_QUERY_SECS && 'text-warn font-medium')}>{r.query_secs}</span>,
    },
    {
      key: 'query', label: 'query',
      render: (r) => (
        <code className="font-mono text-[11px] text-text-dim whitespace-nowrap truncate max-w-[420px] block" title={r.query}>
          {r.query || <span className="text-text-faint">—</span>}
        </code>
      ),
    },
    {
      key: 'actions', label: '', width: 'w-44',
      render: (r) => (
        <div className="flex items-center gap-1 justify-end">
          <button
            onClick={(e) => { e.stopPropagation(); setConfirmAction({ pid: r.pid, action: 'cancel' }); }}
            className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 font-mono text-[10.5px] text-text-dim hover:text-text"
          >
            <X size={10} /> cancel
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); setConfirmAction({ pid: r.pid, action: 'terminate' }); }}
            className="inline-flex items-center gap-1 rounded border border-down/30 bg-down/5 px-2 py-1 font-mono text-[10.5px] text-down hover:bg-down/15"
          >
            <Square size={10} /> kill
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] text-text-dim">
          {rows.length} backends · auto-refresh every 4s · queries ≥ {LONG_QUERY_SECS}s highlighted
        </span>
        <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.pid}
        dense
        defaultSort={{ key: 'query_secs', dir: 'desc' }}
        rowClassName={(r) => r.query_secs >= LONG_QUERY_SECS && 'bg-warn/5'}
      />

      <ConfirmDialog
        open={!!confirmAction}
        onOpenChange={(o) => !o && setConfirmAction(null)}
        title={`${confirmAction?.action} backend pid ${confirmAction?.pid}?`}
        description={confirmAction?.action === 'cancel'
          ? 'pg_cancel_backend sends a polite cancel signal — the query gets a chance to clean up.'
          : 'pg_terminate_backend disconnects the client immediately. Use when cancel didn\'t work.'}
        confirmLabel={confirmAction?.action}
        variant={confirmAction?.action === 'terminate' ? 'danger' : 'warn'}
        onConfirm={async () => { await doAction(confirmAction.pid, confirmAction.action); }}
      />
    </div>
  );
}

function ErrorBox({ error }) {
  return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;
}
