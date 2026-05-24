import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import {
  Clock, Plus, RefreshCw, Trash2, Edit3, X, Calendar, Sparkles,
} from 'lucide-react';
import { schedulesApi } from '../services/index.js';
import {
  DataTable, ConfirmDialog, Skeleton, EmptyState, Tag, Sheet,
} from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

const COMMON_PRESETS = [
  { label: 'every 5 minutes',  value: '*/5 * * * *' },
  { label: 'every hour',       value: '0 * * * *' },
  { label: 'every 6 hours',    value: '0 */6 * * *' },
  { label: 'daily 03:30',      value: '30 3 * * *' },
  { label: 'weekly (Mon 06:00)', value: '0 6 * * 1' },
  { label: '@hourly',          value: '@hourly' },
  { label: '@daily',           value: '@daily' },
  { label: '@weekly',          value: '@weekly' },
  { label: '@monthly',         value: '@monthly' },
  { label: '@reboot',          value: '@reboot' },
];

function fmtNext(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const diff = (d.getTime() - Date.now()) / 1000;
  if (diff < 0)       return d.toISOString().slice(0, 16).replace('T', ' ');
  if (diff < 60)      return `in ${Math.round(diff)}s`;
  if (diff < 3600)    return `in ${Math.round(diff / 60)}m`;
  if (diff < 86400)   return `in ${Math.round(diff / 3600)}h`;
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

export function SchedulesPage() {
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [editing, setEditing] = React.useState(null);   // null | {mode, target}
  const [deleting, setDeleting] = React.useState(null);

  const load = React.useCallback(() => {
    setError(null);
    schedulesApi.list().then(setData).catch((e) => setError(e.message));
  }, []);
  React.useEffect(() => { load(); }, [load]);

  if (error) return <ErrorBox error={error} />;

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
            <Clock size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="font-mono text-xl text-text-bright tracking-tight">schedules</h1>
            <p className="mt-1 text-sm text-text-dim">
              every recurring task on the host — cron entries in <code className="text-text">/etc/crontab</code>,
              drop-ins under <code className="text-text">/etc/cron.d/</code>, user crontabs, plus systemd timers.
              add new jobs that land in <code className="text-text">/etc/cron.d/homelab-*</code>.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
          <button onClick={() => setEditing({ mode: 'create' })} className="action-pill action-primary">
            <Plus size={12} /> new cron job
          </button>
        </div>
      </header>

      {!data ? <Skeleton className="h-64 w-full" /> : (
        <>
          <Section title={`cron · ${data.cron.length} entries`}>
            {data.cron.length === 0
              ? <EmptyState variant="dashed" title="no cron entries" />
              : <CronTable rows={data.cron}
                  onEdit={(r) => setEditing({ mode: 'edit', target: r })}
                  onDelete={(r) => setDeleting(r)}
                />
            }
          </Section>

          <Section title={`systemd timers · ${data.timers.length}`}>
            {data.timers.length === 0
              ? <EmptyState variant="dashed" title="no timers" />
              : <TimersTable rows={data.timers} />
            }
          </Section>
        </>
      )}

      <CronEditor
        spec={editing}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete cron entry?`}
        description={
          deleting
            ? `Removes line ${deleting.lineNo} from ${deleting.file}. The schedule stops immediately.`
            : ''
        }
        confirmLabel="delete"
        variant="danger"
        onConfirm={async () => {
          await schedulesApi.deleteEntry(deleting.id, deleting.raw);
          toast.success(`deleted entry in ${deleting.file}`);
          load();
        }}
      />
    </div>
  );
}

// ─── cron table ───────────────────────────────────────────────────────────
function CronTable({ rows, onEdit, onDelete }) {
  const columns = [
    {
      key: 'expression', label: 'schedule', sortable: true, width: 'w-44',
      render: (r) => (
        <code className="font-mono text-info bg-info/10 px-1.5 py-0.5 rounded text-[11.5px]">
          {r.expression}
        </code>
      ),
    },
    {
      key: 'next', label: 'next run', sortable: true, width: 'w-32',
      accessor: (r) => r.runs?.[0] || '',
      render: (r) => r.runs?.length
        ? <span className="tabular-nums text-text">{fmtNext(r.runs[0])}</span>
        : r.error
        ? <Tag variant="down">{r.error}</Tag>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'user', label: 'user', width: 'w-24',
      render: (r) => r.user ? <Tag variant="muted">{r.user}</Tag> : <span className="text-text-faint">—</span>,
    },
    {
      key: 'command', label: 'command',
      render: (r) => (
        <code className="font-mono text-[11.5px] text-text whitespace-nowrap truncate max-w-[420px] block" title={r.command}>
          {r.command}
        </code>
      ),
    },
    {
      key: 'source', label: 'source', sortable: true, width: 'w-56',
      render: (r) => (
        <span className="font-mono text-[10.5px] text-text-dim truncate inline-block max-w-[200px]" title={r.source}>
          {r.source.replace('/etc/cron.d/', 'cron.d/').replace('crontab:', 'user:')}
          {r.lineNo && <span className="text-text-faint">:{r.lineNo}</span>}
        </span>
      ),
    },
    {
      key: 'actions', label: '', width: 'w-32',
      render: (r) => r.editable
        ? <div className="flex gap-1 justify-end">
            <button onClick={(e) => { e.stopPropagation(); onEdit(r); }}
              className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 font-mono text-[10.5px] text-text-dim hover:text-text">
              <Edit3 size={10} /> edit
            </button>
            <button onClick={(e) => { e.stopPropagation(); onDelete(r); }}
              className="inline-flex items-center gap-1 rounded border border-down/30 bg-down/5 px-2 py-1 font-mono text-[10.5px] text-down hover:bg-down/15">
              <Trash2 size={10} />
            </button>
          </div>
        : <span
            className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-text-faint"
            title="user crontab — edit via `crontab -u USER -e` in the terminal"
          >read-only</span>,
    },
  ];
  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(r) => r.id}
      defaultSort={{ key: 'next', dir: 'asc' }}
      searchKeys={['command', 'user', 'expression', 'source']}
      searchPlaceholder="search cron entries…"
      dense
    />
  );
}

// ─── timers table (compact, less control here — full mgmt lives in /systemd) ─
function TimersTable({ rows }) {
  const columns = [
    { key: 'expression', label: 'schedule', width: 'w-56',
      render: (r) => r.expression
        ? <Tag variant="info"><Calendar size={9} className="mr-0.5" />{r.expression}</Tag>
        : <span className="text-text-faint">—</span> },
    { key: 'next', label: 'next', width: 'w-44',
      render: (r) => <span className="tabular-nums text-text-dim">{r.next || '—'}</span> },
    { key: 'left', label: 'in', width: 'w-28',
      render: (r) => <span className="tabular-nums text-text-dim">{r.left || '—'}</span> },
    { key: 'last', label: 'last', width: 'w-44',
      render: (r) => <span className="tabular-nums text-text-dim">{r.last || '—'}</span> },
    { key: 'command', label: 'activates',
      render: (r) => <code className="font-mono text-[11.5px] text-text">{r.activates}</code> },
    { key: 'source', label: 'unit', width: 'w-64',
      render: (r) => <code className="font-mono text-[10.5px] text-text-dim">{r.source.replace('systemd:', '')}</code> },
  ];
  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchKeys={['activates', 'expression', 'source']}
      searchPlaceholder="search timers…"
      dense
    />
  );
}

function Section({ title, children }) {
  return (
    <section>
      <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim mb-3 flex items-center gap-3 before:content-['//'] before:text-text-faint">
        <span>{title}</span>
        <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
      </div>
      {children}
    </section>
  );
}

function ErrorBox({ error }) {
  return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;
}

// ─── editor (create / edit) ────────────────────────────────────────────────
function CronEditor({ spec, onClose, onSaved }) {
  const mode = spec?.mode;
  const target = spec?.target;
  const [slug, setSlug]              = React.useState('');
  const [expression, setExpression]  = React.useState('*/15 * * * *');
  const [user, setUser]              = React.useState('mohak');
  const [command, setCommand]        = React.useState('');
  const [description, setDescription]= React.useState('');
  const [preview, setPreview]        = React.useState(null);
  const [previewErr, setPreviewErr]  = React.useState(null);
  const [busy, setBusy]              = React.useState(false);

  React.useEffect(() => {
    if (!spec) return;
    if (mode === 'edit') {
      const file = target.file.split('/').pop();
      setSlug(file.replace(/^homelab-/, ''));
      setExpression(target.expression);
      setUser(target.user || 'root');
      setCommand(target.command);
      setDescription('');
    } else {
      setSlug(''); setExpression('*/15 * * * *'); setUser('mohak'); setCommand(''); setDescription('');
    }
    setPreviewErr(null);
    setPreview(null);
    setBusy(false);
  }, [spec, mode, target]);

  // Debounced live preview as the user types.
  React.useEffect(() => {
    if (!expression || !spec) return;
    const t = setTimeout(() => {
      schedulesApi.preview(expression, 5)
        .then((r) => {
          if (r.error) { setPreview(null); setPreviewErr(r.error); }
          else         { setPreview(r); setPreviewErr(null); }
        })
        .catch((e) => { setPreview(null); setPreviewErr(e.message); });
    }, 200);
    return () => clearTimeout(t);
  }, [expression, spec]);

  const submit = async () => {
    setBusy(true);
    try {
      if (mode === 'create') {
        await schedulesApi.create({ slug, expression, user, command, description });
        toast.success('schedule created');
      } else {
        await schedulesApi.updateEntry(target.id, {
          expression, user, command,
          expectedRaw: target.raw,
        });
        toast.success(`updated ${target.file}#${target.lineNo}`);
      }
      onSaved?.();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <Sheet
      open={!!spec}
      onOpenChange={(o) => !o && onClose?.()}
      size="md"
      title={mode === 'create' ? 'New cron job' : `Edit ${target?.file}`}
      header={
        <header className="flex items-center justify-between px-6 py-3 border-b border-border">
          <div className="flex items-center gap-2.5">
            <Clock size={16} className="text-info" />
            <span className="font-mono text-sm text-text-bright tracking-tight">
              {mode === 'create' ? 'new cron job' : `edit ${target?.file?.split('/').pop()}`}
            </span>
          </div>
          <button onClick={onClose} className="row-action"><X size={14} /></button>
        </header>
      }
    >
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
        {mode === 'create' && (
          <Field label="name">
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="my-backup-job"
              className={inputCls}
            />
            <p className="mt-1 font-mono text-[10.5px] text-text-dimmer">
              writes to <code className="text-text">/etc/cron.d/homelab-{slug || '<name>'}</code>
            </p>
          </Field>
        )}

        <Field label="cron expression">
          <input
            value={expression}
            onChange={(e) => setExpression(e.target.value)}
            placeholder="m h dom mon dow"
            className={cn(inputCls, 'font-mono')}
          />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {COMMON_PRESETS.map((p) => (
              <button
                key={p.value}
                onClick={() => setExpression(p.value)}
                className="font-mono text-[10px] rounded border border-border bg-surface px-1.5 py-0.5 text-text-dim hover:text-text hover:border-border-strong"
                title={p.value}
              >
                {p.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="user">
          <input value={user} onChange={(e) => setUser(e.target.value)} className={inputCls} />
        </Field>

        <Field label="command">
          <input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="/usr/local/bin/backup.sh"
            className={cn(inputCls, 'font-mono')}
          />
        </Field>

        <Field label="description (optional)">
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="what this job does"
            className={inputCls}
          />
        </Field>

        <section className="rounded-lg border border-border bg-surface/30 p-3">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-text-dimmer mb-2 inline-flex items-center gap-1.5">
            <Sparkles size={11} /> preview · next 5 runs
          </div>
          {previewErr && (
            <div className="font-mono text-[11.5px] text-down">{previewErr}</div>
          )}
          {preview?.description && (
            <p className="mb-2 text-[11.5px] text-text-dim">{preview.description}</p>
          )}
          {preview?.runs?.length > 0 && (
            <ul className="font-mono text-[11.5px] text-text-dim space-y-1">
              {preview.runs.map((r, i) => (
                <li key={i} className="tabular-nums">
                  <span className="text-text-faint">{String(i + 1).padStart(2, '0')}.</span>{' '}
                  <span className="text-text">{r.replace('T', ' ').slice(0, 19)}</span>
                  <span className="ml-2 text-text-dimmer">{fmtNext(r)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <footer className="border-t border-border px-6 py-3 flex justify-end gap-2">
        <button onClick={onClose} className="action-pill">cancel</button>
        <button
          onClick={submit}
          disabled={busy || !expression || !command || (mode === 'create' && !slug)}
          className="action-pill action-primary disabled:opacity-40"
        >
          {busy ? 'saving…' : mode === 'create' ? 'create' : 'save'}
        </button>
      </footer>
    </Sheet>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">{label}</div>
      {children}
    </label>
  );
}

const inputCls = 'w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-xs text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none transition-all';
