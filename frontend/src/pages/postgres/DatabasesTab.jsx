import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { Trash2, Edit3, Plus, RefreshCw, Sparkles, Table as TableIcon, Database, X } from 'lucide-react';
import { postgresApi } from '../../services/index.js';
import {
  DataTable, ConfirmDialog, EmptyState, Sheet, Skeleton, Tag, CodeView,
} from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

function fmtBytes(n) {
  if (n == null) return '—';
  const u = ['B','K','M','G','T']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${i === 0 ? v : v.toFixed(1)}${u[i]}`;
}

export function DatabasesTab() {
  const [rows, setRows] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [busy, setBusy] = React.useState(null);
  const [showCreate, setShowCreate] = React.useState(false);
  const [dropTarget, setDropTarget] = React.useState(null);
  const [openTablesFor, setOpenTablesFor] = React.useState(null);

  const load = React.useCallback(() => {
    postgresApi.databases().then(setRows).catch((e) => setError(e.message));
  }, []);

  React.useEffect(() => { load(); }, [load]);

  const doAction = async (name, action) => {
    setBusy(`${name}:${action}`);
    try { await postgresApi.dbAction(name, action); toast.success(`${action} → ${name}`); load(); }
    catch (e) { toast.error(`${action} ${name}: ${e.message}`); }
    finally { setBusy(null); }
  };

  const columns = [
    {
      key: 'name', label: 'name', sortable: true,
      render: (r) => (
        <button
          onClick={() => setOpenTablesFor(r.name)}
          className="font-medium text-text-bright hover:text-info transition-colors"
        >
          {r.name}
        </button>
      ),
    },
    { key: 'owner',    label: 'owner',    sortable: true, width: 'w-32' },
    { key: 'encoding', label: 'encoding', sortable: true, width: 'w-24' },
    {
      key: 'size_bytes', label: 'size', sortable: true, align: 'right', width: 'w-24',
      render: (r) => <span className="tabular-nums">{fmtBytes(Number(r.size_bytes))}</span>,
    },
    {
      key: 'connections', label: 'conn', sortable: true, align: 'right', width: 'w-16',
      render: (r) => (
        <span className={cn('tabular-nums', r.connections > 0 ? 'text-up' : 'text-text-dimmer')}>
          {r.connections}
        </span>
      ),
    },
    {
      key: 'actions', label: '', width: 'w-64',
      render: (r) => (
        <div className="flex items-center gap-1">
          <SmallBtn label="vacuum"  busy={busy === `${r.name}:vacuum_analyze`} onClick={() => doAction(r.name, 'vacuum_analyze')} icon={Sparkles} />
          <SmallBtn label="dump"    busy={busy === `${r.name}:dump`} onClick={async () => {
            setBusy(`${r.name}:dump`);
            try {
              const j = await postgresApi.createBackup({ db: r.name });
              toast.success(`dumped → ${j.file} (${fmtBytes(j.size)})`);
            } catch (e) { toast.error(e.message); }
            finally { setBusy(null); }
          }} />
          <SmallBtn label="tables"  icon={TableIcon} onClick={() => setOpenTablesFor(r.name)} />
          <SmallBtn label="drop"    icon={Trash2} variant="danger" onClick={() => setDropTarget(r)} />
        </div>
      ),
    },
  ];

  if (error) return <ErrorBox error={error} />;
  if (!rows) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] text-text-dim">
          {rows.length} databases · total {fmtBytes(rows.reduce((a, b) => a + Number(b.size_bytes), 0))}
        </span>
        <div className="flex gap-2">
          <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
          <button onClick={() => setShowCreate(true)} className="action-pill action-primary">
            <Plus size={12} /> create database
          </button>
        </div>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.name}
        defaultSort={{ key: 'size_bytes', dir: 'desc' }}
      />

      <CreateDatabaseDialog open={showCreate} onClose={() => setShowCreate(false)} onCreated={load} />
      <ConfirmDialog
        open={!!dropTarget}
        onOpenChange={(o) => !o && setDropTarget(null)}
        title={`Drop database "${dropTarget?.name}"?`}
        description={`This terminates all connections and permanently deletes ${fmtBytes(Number(dropTarget?.size_bytes ?? 0))} of data.`}
        confirmLabel="drop"
        variant="danger"
        typedConfirmation={dropTarget?.name}
        onConfirm={async () => {
          try { await postgresApi.dropDb(dropTarget.name); toast.success(`dropped ${dropTarget.name}`); load(); }
          catch (e) { toast.error(e.message); throw e; }
        }}
      />
      <TablesSheet
        db={openTablesFor}
        onClose={() => setOpenTablesFor(null)}
      />
    </div>
  );
}

function SmallBtn({ icon: Icon, label, onClick, busy, variant = 'default' }) {
  const cls = {
    default: 'border-border bg-surface text-text-dim hover:text-text',
    danger:  'border-down/30 bg-down/5 text-down hover:bg-down/15',
  }[variant];
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
      disabled={busy}
      className={cn(
        'inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10.5px] transition-all disabled:opacity-50',
        cls,
      )}
    >
      {busy ? <RefreshCw size={10} className="animate-spin" /> : Icon ? <Icon size={10} /> : null}
      {label}
    </button>
  );
}

function ErrorBox({ error }) {
  return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;
}

function CreateDatabaseDialog({ open, onClose, onCreated }) {
  const [name, setName]   = React.useState('');
  const [owner, setOwner] = React.useState('');
  const [busy, setBusy]   = React.useState(false);
  React.useEffect(() => { if (open) { setName(''); setOwner(''); setBusy(false); } }, [open]);

  const submit = async () => {
    if (!name) { toast.error('name required'); return; }
    setBusy(true);
    try {
      await postgresApi.createDb({ name, owner: owner || undefined });
      toast.success(`created ${name}`);
      onCreated?.();
      onClose?.();
    } catch (e) {
      toast.error(e.message);
    } finally { setBusy(false); }
  };

  const inputCls = 'w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-sm text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none transition-all';

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none"
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <Dialog.Title className="font-mono text-base text-text-bright tracking-tight">Create database</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-text-dim">
                CREATE DATABASE runs against the current connection. Identifiers must be `[a-zA-Z_][a-zA-Z0-9_]*`.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text"><X size={14}/></button>
            </Dialog.Close>
          </div>

          <div className="space-y-3">
            <label className="block">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">name *</div>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="my_db" />
            </label>
            <label className="block">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">owner (optional)</div>
              <input value={owner} onChange={(e) => setOwner(e.target.value)} className={inputCls} placeholder="(current user)" />
            </label>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text">
                cancel
              </button>
            </Dialog.Close>
            <button
              disabled={busy || !name}
              onClick={submit}
              className="rounded-md border border-info/40 bg-info/10 px-3.5 py-1.5 font-mono text-[12px] text-info hover:bg-info/15 transition-all disabled:opacity-50"
            >
              {busy ? '…' : 'create'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// Right-side panel listing tables in a database, with click-to-describe.
function TablesSheet({ db, onClose }) {
  const [tables, setTables] = React.useState(null);
  const [error, setError]   = React.useState(null);
  const [openTable, setOpenTable] = React.useState(null);

  React.useEffect(() => {
    if (!db) return;
    setTables(null); setError(null);
    postgresApi.tables(db).then(setTables).catch((e) => setError(e.message));
  }, [db]);

  const columns = [
    { key: 'schema', label: 'schema', sortable: true, width: 'w-24' },
    {
      key: 'name', label: 'table', sortable: true,
      render: (r) => (
        <button
          onClick={() => setOpenTable(r)}
          className="text-text-bright hover:text-info transition-colors"
        >
          {r.name}
        </button>
      ),
    },
    { key: 'row_estimate', label: 'rows~', sortable: true, align: 'right', width: 'w-24',
      render: (r) => <span className="tabular-nums">{r.row_estimate < 0 ? '—' : r.row_estimate}</span> },
    { key: 'total_size_bytes', label: 'size', sortable: true, align: 'right', width: 'w-20',
      render: (r) => <span className="tabular-nums">{fmtBytes(Number(r.total_size_bytes))}</span> },
    { key: 'index_size_bytes', label: 'idx', sortable: true, align: 'right', width: 'w-20',
      render: (r) => <span className="tabular-nums text-text-dim">{fmtBytes(Number(r.index_size_bytes))}</span> },
    { key: 'owner', label: 'owner', sortable: true, width: 'w-24' },
  ];

  return (
    <Sheet
      open={!!db}
      onOpenChange={(o) => !o && onClose?.()}
      size="lg"
      header={
        <header className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-3">
            <Database size={20} className="text-info" />
            <div>
              <h2 className="font-mono text-base text-text-bright tracking-tight">{db}</h2>
              <div className="font-mono text-[10.5px] text-text-dim">{tables ? `${tables.length} relations` : 'loading…'}</div>
            </div>
          </div>
          <button onClick={onClose} className="row-action"><Plus className="rotate-45" size={14} /></button>
        </header>
      }
    >
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
        {error && <ErrorBox error={error} />}
        {!tables && !error && <Skeleton className="h-48 w-full" />}
        {tables && tables.length === 0 && <EmptyState variant="dashed" title="no user tables" />}
        {tables && tables.length > 0 && (
          <DataTable
            data={tables}
            columns={columns}
            getRowId={(r) => `${r.schema}.${r.name}`}
            dense
            defaultSort={{ key: 'total_size_bytes', dir: 'desc' }}
          />
        )}
      </div>

      <TableDetailSheet db={db} target={openTable} onClose={() => setOpenTable(null)} />
    </Sheet>
  );
}

function TableDetailSheet({ db, target, onClose }) {
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState(null);

  React.useEffect(() => {
    if (!target) return;
    setData(null); setError(null);
    postgresApi.describeTable(db, target.schema, target.name)
      .then(setData).catch((e) => setError(e.message));
  }, [db, target?.schema, target?.name]);

  return (
    <Sheet
      open={!!target}
      onOpenChange={(o) => !o && onClose?.()}
      size="lg"
      title={target ? `${target.schema}.${target.name}` : ''}
    >
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5">
        {error && <ErrorBox error={error} />}
        {!data && !error && <Skeleton className="h-48 w-full" />}
        {data && (
          <>
            <div className="flex items-center gap-3 font-mono text-[11px] text-text-dim">
              {data.exact_count != null
                ? <Tag variant="info">{data.exact_count.toLocaleString()} rows</Tag>
                : <Tag variant="muted">no count</Tag>}
              <Tag>{data.columns.length} columns</Tag>
              <Tag>{data.indexes.length} indexes</Tag>
            </div>

            <Section title="columns">
              <table className="w-full text-left font-mono text-[12px]">
                <thead className="text-[10px] uppercase tracking-[0.16em] text-text-dimmer">
                  <tr><th className="py-1.5 pr-3">name</th><th className="py-1.5 pr-3">type</th><th className="py-1.5 pr-3">nullable</th><th>default</th></tr>
                </thead>
                <tbody>
                  {data.columns.map((c) => (
                    <tr key={c.column_name} className="border-t border-border/60">
                      <td className="py-1.5 pr-3 text-text-bright">{c.column_name}</td>
                      <td className="py-1.5 pr-3 text-info">{c.data_type}{c.character_maximum_length ? `(${c.character_maximum_length})` : ''}</td>
                      <td className="py-1.5 pr-3 text-text-dim">{c.is_nullable}</td>
                      <td className="py-1.5 pr-3 text-text-dim truncate max-w-[260px]">{c.column_default || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section title="indexes">
              {data.indexes.length ? data.indexes.map((idx) => (
                <div key={idx.name} className="rounded-md border border-border bg-surface px-3 py-2 mb-2">
                  <div className="font-mono text-[12px] text-text-bright">{idx.name}</div>
                  <code className="font-mono text-[11px] text-text-dim break-all">{idx.definition}</code>
                </div>
              )) : <EmptyState variant="inline" title="no indexes" />}
            </Section>

            <Section title="sample (10 rows)">
              {data.sample_error ? <ErrorBox error={data.sample_error} />
                : data.sample.length === 0 ? <EmptyState variant="inline" title="empty table" />
                : <div className="rounded-lg border border-border overflow-x-auto bg-bg">
                    <table className="w-full text-left font-mono text-[11.5px]">
                      <thead className="bg-surface text-[10px] uppercase tracking-[0.16em] text-text-dimmer">
                        <tr>{Object.keys(data.sample[0]).map((k) => <th key={k} className="px-3 py-1.5">{k}</th>)}</tr>
                      </thead>
                      <tbody>
                        {data.sample.map((row, i) => (
                          <tr key={i} className="border-t border-border/60">
                            {Object.keys(data.sample[0]).map((k) => (
                              <td key={k} className="px-3 py-1.5 text-text whitespace-nowrap truncate max-w-[280px]">{formatCell(row[k])}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>}
            </Section>
          </>
        )}
      </div>
    </Sheet>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim mb-2 flex items-center gap-3 before:content-['//'] before:text-text-faint">
        <span>{title}</span>
        <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
      </div>
      {children}
    </section>
  );
}

function formatCell(v) {
  if (v == null) return <span className="text-text-faint">NULL</span>;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
