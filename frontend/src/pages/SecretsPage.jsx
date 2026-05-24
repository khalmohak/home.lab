import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import {
  KeyRound, Plus, Eye, EyeOff, Copy, Trash2, Pencil, X, RefreshCw, Search,
  Lock, FileText, ShieldCheck,
} from 'lucide-react';
import { secretsApi } from '../services/index.js';
import {
  DataTable, ConfirmDialog, Skeleton, Tag,
} from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

const CATEGORY_META = {
  api:      { label: 'api',      icon: KeyRound,    variant: 'info' },
  password: { label: 'password', icon: Lock,        variant: 'warn' },
  token:    { label: 'token',    icon: ShieldCheck, variant: 'info' },
  note:     { label: 'note',     icon: FileText,    variant: 'default' },
};
const CATEGORY_OPTIONS = ['api', 'password', 'token', 'note', ''];

function mask(value) {
  if (!value) return '';
  return '•'.repeat(Math.min(20, Math.max(8, value.length)));
}

function fmtTime(epoch) {
  if (!epoch) return '—';
  const d = new Date(epoch * 1000);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60)   return `${diff | 0}s ago`;
  if (diff < 3600) return `${(diff / 60) | 0}m ago`;
  if (diff < 86400) return `${(diff / 3600) | 0}h ago`;
  return d.toISOString().slice(0, 10);
}

export function SecretsPage() {
  const [rows, setRows]       = React.useState(null);
  const [error, setError]     = React.useState(null);
  const [editing, setEditing] = React.useState(null); // null | {} | row
  const [deleting, setDeleting] = React.useState(null);
  const [revealed, setRevealed] = React.useState(new Set());

  const load = React.useCallback(() => {
    setError(null);
    secretsApi.list().then(setRows).catch((e) => setError(e.message));
  }, []);
  React.useEffect(() => { load(); }, [load]);

  // Auto-hide revealed values after 8s for a small dose of shoulder-surf protection.
  React.useEffect(() => {
    if (!revealed.size) return;
    const t = setTimeout(() => setRevealed(new Set()), 8000);
    return () => clearTimeout(t);
  }, [revealed]);

  const toggleReveal = (id) => {
    setRevealed((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const copy = async (s) => {
    try {
      await navigator.clipboard.writeText(s.value);
      toast.success(`copied "${s.name}"`);
    } catch { toast.error('clipboard blocked'); }
  };

  const columns = [
    {
      key: 'name', label: 'name', sortable: true,
      render: (r) => (
        <button onClick={() => setEditing(r)} className="text-text-bright hover:text-info text-left transition-colors">
          {r.name}
        </button>
      ),
    },
    {
      key: 'category', label: 'category', sortable: true, width: 'w-32',
      render: (r) => {
        const meta = CATEGORY_META[r.category];
        if (!meta) return r.category ? <Tag>{r.category}</Tag> : <span className="text-text-faint">—</span>;
        const Icon = meta.icon;
        return <Tag variant={meta.variant} icon={Icon}>{meta.label}</Tag>;
      },
    },
    {
      key: 'value', label: 'value',
      render: (r) => {
        const isRevealed = revealed.has(r.id);
        return (
          <div className="flex items-center gap-2">
            <code className={cn(
              'font-mono text-[11.5px] text-text break-all',
              !isRevealed && 'tracking-widest text-text-dim',
            )}>
              {isRevealed ? r.value : mask(r.value)}
            </code>
            <button
              onClick={(e) => { e.stopPropagation(); toggleReveal(r.id); }}
              title={isRevealed ? 'hide' : 'reveal (auto-hides in 8s)'}
              className="text-text-dimmer hover:text-text shrink-0"
            >
              {isRevealed ? <EyeOff size={11} /> : <Eye size={11} />}
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); copy(r); }}
              title="copy"
              className="text-text-dimmer hover:text-text shrink-0"
            >
              <Copy size={11} />
            </button>
          </div>
        );
      },
    },
    {
      key: 'notes', label: 'notes',
      render: (r) => r.notes
        ? <span className="text-text-dim truncate inline-block max-w-[320px]" title={r.notes}>{r.notes}</span>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'updated_at', label: 'updated', sortable: true, width: 'w-24',
      render: (r) => <span className="text-text-dim tabular-nums">{fmtTime(r.updated_at)}</span>,
    },
    {
      key: 'actions', label: '', width: 'w-24',
      render: (r) => (
        <div className="flex items-center gap-1 justify-end">
          <button
            onClick={(e) => { e.stopPropagation(); setEditing(r); }}
            className="grid h-6 w-6 place-items-center rounded text-text-dimmer hover:text-text hover:bg-surface-2"
            title="edit"
          >
            <Pencil size={11} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); setDeleting(r); }}
            className="grid h-6 w-6 place-items-center rounded text-text-dimmer hover:text-down hover:bg-down/10"
            title="delete"
          >
            <Trash2 size={11} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
            <KeyRound size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="font-mono text-xl text-text-bright tracking-tight">secrets</h1>
            <p className="mt-1 text-sm text-text-dim">
              passwords, API keys, tokens, notes. stored in the dashboard's SQLite
              (<code className="text-text">data/homelab.db</code>) as plain text — values
              are masked here by default with reveal-on-click that auto-hides after 8 seconds.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
          <button onClick={() => setEditing({})} className="action-pill action-primary">
            <Plus size={12} /> new secret
          </button>
        </div>
      </header>

      {error && <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>}

      {!rows ? <Skeleton className="h-64 w-full" /> : (
        <DataTable
          data={rows}
          columns={columns}
          getRowId={(r) => r.id}
          searchKeys={['name', 'category', 'notes']}
          searchPlaceholder="search secrets…"
          defaultSort={{ key: 'name', dir: 'asc' }}
          dense
        />
      )}

      <SecretDialog
        spec={editing}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete "${deleting?.name}"?`}
        description="Permanently removes the secret from the dashboard's SQLite."
        confirmLabel="delete"
        variant="danger"
        typedConfirmation={deleting?.name}
        onConfirm={async () => {
          await secretsApi.remove(deleting.id);
          toast.success(`deleted ${deleting.name}`);
          load();
        }}
      />
    </div>
  );
}

// ─── add / edit dialog ────────────────────────────────────────────────────
function SecretDialog({ spec, onClose, onSaved }) {
  const open = spec != null;
  const isEdit = !!spec?.id;
  const [form, setForm] = React.useState({ name: '', value: '', category: '', notes: '' });
  const [reveal, setReveal] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setForm({
      name:     spec.name     || '',
      value:    spec.value    || '',
      category: spec.category || '',
      notes:    spec.notes    || '',
    });
    setReveal(!isEdit);   // hide on edit, show on new (you're typing it)
    setBusy(false);
  }, [open, isEdit, spec?.id]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    if (!form.name || !form.value) { toast.error('name + value required'); return; }
    setBusy(true);
    try {
      const payload = {
        name: form.name, value: form.value,
        category: form.category || null,
        notes: form.notes || null,
      };
      if (isEdit) {
        await secretsApi.update(spec.id, payload);
        toast.success(`updated ${form.name}`);
      } else {
        await secretsApi.create(payload);
        toast.success(`saved ${form.name}`);
      }
      onSaved?.();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }}
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <Dialog.Title className="font-mono text-base text-text-bright tracking-tight">
                {isEdit ? `edit "${spec.name}"` : 'new secret'}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-text-dim">
                stored as plain text in <code className="text-text">data/homelab.db</code>.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text"><X size={14} /></button>
            </Dialog.Close>
          </div>

          <div className="space-y-3">
            <Field label="name">
              <input
                autoFocus={!isEdit}
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
                placeholder="github-deploy-token"
                className={inputCls}
              />
            </Field>

            <Field label="value">
              <div className="flex gap-2">
                <input
                  type={reveal ? 'text' : 'password'}
                  value={form.value}
                  onChange={(e) => set({ value: e.target.value })}
                  placeholder="ghp_…"
                  className={cn(inputCls, 'font-mono flex-1')}
                />
                <button
                  onClick={() => setReveal((r) => !r)}
                  className="grid h-[34px] w-[34px] place-items-center rounded-md border border-border bg-surface text-text-dim hover:text-text"
                  title={reveal ? 'hide' : 'show'}
                  type="button"
                >
                  {reveal ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
              </div>
            </Field>

            <Field label="category">
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_OPTIONS.map((c) => {
                  const active = form.category === c;
                  const meta = CATEGORY_META[c];
                  const Icon = meta?.icon;
                  return (
                    <button
                      key={c || '_none'}
                      onClick={() => set({ category: c })}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors',
                        active
                          ? 'border-info/40 bg-info/10 text-info'
                          : 'border-border bg-surface text-text-dim hover:text-text',
                      )}
                    >
                      {Icon && <Icon size={11} />}
                      {c || '(none)'}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label="notes (optional)">
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => set({ notes: e.target.value })}
                placeholder="where you use this, who issued it, when to rotate…"
                className={cn(inputCls, 'resize-y')}
              />
            </Field>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text">
                cancel
              </button>
            </Dialog.Close>
            <button
              onClick={submit}
              disabled={busy || !form.name || !form.value}
              className="rounded-md border border-info/40 bg-info/10 px-3.5 py-1.5 font-mono text-[12px] text-info hover:bg-info/15 transition-all disabled:opacity-50"
            >
              {busy ? '…' : isEdit ? 'save' : 'add'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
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

const inputCls = 'w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-sm text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none transition-all';
