import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { Archive, RefreshCw, Plus, Trash2, X, Calendar } from 'lucide-react';
import { postgresApi } from '../../services/index.js';
import { DataTable, ConfirmDialog, Skeleton, EmptyState, Tag } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

function fmtBytes(n) {
  if (n == null) return '—';
  const u = ['B','K','M','G','T']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${i === 0 ? v : v.toFixed(1)}${u[i]}`;
}
function fmtTime(epoch) {
  if (!epoch) return '—';
  const d = new Date(epoch * 1000);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60)         return `${diff|0}s ago`;
  if (diff < 3600)       return `${(diff/60)|0}m ago`;
  if (diff < 86400)      return `${(diff/3600)|0}h ago`;
  if (diff < 86400 * 7)  return `${(diff/86400)|0}d ago`;
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

export function BackupsTab({ databases }) {
  const [rows, setRows] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [showDump, setShowDump] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState(null);

  const load = React.useCallback(() => {
    postgresApi.backups().then(setRows).catch((e) => setError(e.message));
  }, []);
  React.useEffect(() => { load(); }, [load]);

  if (error) return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;

  const columns = [
    { key: 'name', label: 'file', sortable: true,
      render: (r) => <code className="text-text-bright">{r.name}</code> },
    { key: 'db', label: 'db', sortable: true, width: 'w-32',
      render: (r) => r.db ? <Tag>{r.db}</Tag> : <span className="text-text-faint">—</span> },
    { key: 'format', label: 'format', width: 'w-16',
      render: (r) => r.format ? <span className="font-mono text-[10.5px] text-text-dim">{r.format}</span> : <span className="text-text-faint">—</span> },
    { key: 'size', label: 'size', sortable: true, align: 'right', width: 'w-20',
      render: (r) => <span className="tabular-nums">{fmtBytes(r.size)}</span> },
    { key: 'mtime', label: 'created', sortable: true, align: 'right', width: 'w-32',
      accessor: (r) => r.mtime,
      render: (r) => <span className="tabular-nums text-text-dim" title={new Date(r.mtime * 1000).toISOString()}>{fmtTime(r.mtime)}</span> },
    {
      key: 'actions', label: '', width: 'w-24',
      render: (r) => (
        <button
          onClick={(e) => { e.stopPropagation(); setDeleteTarget(r); }}
          className="inline-flex items-center gap-1 rounded border border-down/30 bg-down/5 px-2 py-1 font-mono text-[10.5px] text-down hover:bg-down/15"
        >
          <Trash2 size={10} /> delete
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="font-mono text-[11px] text-text-dim">
          {rows ? `${rows.length} dumps · total ${fmtBytes(rows.reduce((a, b) => a + b.size, 0))}` : 'loading…'}
          <span className="text-text-faint ml-2">stored in /var/backups/postgres</span>
        </span>
        <div className="flex gap-2">
          <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
          <button onClick={() => setShowDump(true)} className="action-pill action-primary">
            <Plus size={12} /> dump now
          </button>
        </div>
      </div>

      {!rows ? <Skeleton className="h-48 w-full" />
        : rows.length === 0
        ? <EmptyState variant="dashed" title="no backups yet" description="click “dump now” above" icon={Archive} />
        : <DataTable
            data={rows}
            columns={columns}
            getRowId={(r) => r.name}
            defaultSort={{ key: 'mtime', dir: 'desc' }}
          />}

      <ScheduledNote />

      <DumpDialog
        open={showDump}
        onClose={() => setShowDump(false)}
        databases={databases}
        onDumped={load}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name}"?`}
        description="Removes the dump file from disk. Cannot be undone."
        confirmLabel="delete"
        variant="danger"
        onConfirm={async () => {
          await postgresApi.deleteBackup(deleteTarget.name);
          toast.success(`deleted ${deleteTarget.name}`);
          load();
        }}
      />
    </div>
  );
}

function ScheduledNote() {
  return (
    <div className="rounded-lg border border-dashed border-border bg-surface/40 p-3.5 font-mono text-[11px] text-text-dim leading-relaxed flex items-start gap-2">
      <Calendar size={12} className="text-text-faint mt-0.5" />
      <div>
        <strong className="text-text">scheduled dumps:</strong> not yet wired through the UI. The intended setup is a per-DB
        <code className="text-info"> homelab-pg-backup@&lt;db&gt;.timer</code> in /etc/systemd/system. Ask if you want me to
        scaffold a job here that lets you pick interval + retention.
      </div>
    </div>
  );
}

function DumpDialog({ open, onClose, databases, onDumped }) {
  const [db, setDb] = React.useState('');
  const [format, setFormat] = React.useState('c');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) { setDb(databases?.[0]?.name || ''); setFormat('c'); setBusy(false); }
  }, [open, databases]);

  const submit = async () => {
    if (!db) { toast.error('pick a database'); return; }
    setBusy(true);
    try {
      const j = await postgresApi.createBackup({ db, format });
      toast.success(`dumped → ${j.file} (${fmtBytes(j.size)})`);
      onDumped?.();
      onClose?.();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  const inputCls = 'w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-sm text-text outline-none focus:border-info';

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <Dialog.Title className="font-mono text-base text-text-bright tracking-tight">Dump database</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-text-dim">
                Runs pg_dump with PGPASSWORD set. Output lands in /var/backups/postgres.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text"><X size={14}/></button>
            </Dialog.Close>
          </div>

          <div className="space-y-3">
            <label className="block">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">database</div>
              <select value={db} onChange={(e) => setDb(e.target.value)} className={inputCls}>
                {(databases || []).map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
              </select>
            </label>
            <label className="block">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">format</div>
              <select value={format} onChange={(e) => setFormat(e.target.value)} className={inputCls}>
                <option value="c">custom (.dump) — recommended</option>
                <option value="p">plain SQL (.sql)</option>
                <option value="t">tar (.tar)</option>
              </select>
            </label>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text">cancel</button>
            </Dialog.Close>
            <button onClick={submit} disabled={busy || !db} className="rounded-md border border-info/40 bg-info/10 px-3.5 py-1.5 font-mono text-[12px] text-info hover:bg-info/15 disabled:opacity-50">
              {busy ? '…' : 'dump'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
