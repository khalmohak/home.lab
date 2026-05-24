import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import {
  BookMarked, Plus, Pencil, Trash2, X, RefreshCw, Tag as TagIcon,
} from 'lucide-react';
import { aiApi } from '../services/index.js';
import {
  DataTable, ConfirmDialog, Skeleton, Tag, EmptyState,
} from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

function fmtTime(epoch) {
  if (!epoch) return '—';
  const diff = (Date.now() / 1000) - epoch;
  if (diff < 60)    return `${diff | 0}s ago`;
  if (diff < 3600)  return `${(diff / 60) | 0}m ago`;
  if (diff < 86400) return `${(diff / 3600) | 0}h ago`;
  return new Date(epoch * 1000).toISOString().slice(0, 10);
}

export function MemoriesPage() {
  const [rows, setRows]         = React.useState(null);
  const [error, setError]       = React.useState(null);
  const [editing, setEditing]   = React.useState(null); // null | {} | row
  const [deleting, setDeleting] = React.useState(null);
  const [activeTag, setActiveTag] = React.useState(null);

  const load = React.useCallback(() => {
    setError(null);
    aiApi.memories.list({ limit: 500 })
      .then(setRows)
      .catch((e) => setError(e.message));
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const tagCounts = React.useMemo(() => {
    const m = new Map();
    for (const r of rows || []) {
      for (const t of (r.tags || [])) m.set(t, (m.get(t) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [rows]);

  const filtered = React.useMemo(() => {
    if (!rows) return null;
    if (!activeTag) return rows;
    return rows.filter((r) => (r.tags || []).includes(activeTag));
  }, [rows, activeTag]);

  const columns = [
    {
      key: 'key', label: 'key', sortable: true, width: 'w-56',
      render: (r) => (
        <button onClick={() => setEditing(r)} className="text-left">
          <code className="font-mono text-[11.5px] text-info bg-info/10 border border-info/30 px-1.5 py-px rounded hover:bg-info/15 transition-colors">
            {r.key}
          </code>
        </button>
      ),
    },
    {
      key: 'content', label: 'content',
      render: (r) => (
        <button
          onClick={() => setEditing(r)}
          className="text-left text-text-bright leading-relaxed line-clamp-2 hover:text-text transition-colors"
          title={r.content}
        >
          {r.content}
        </button>
      ),
    },
    {
      key: 'tags', label: 'tags', width: 'w-64',
      accessor: (r) => (r.tags || []).join(' '),
      render: (r) => {
        if (!r.tags?.length) return <span className="text-text-faint">—</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {r.tags.map((t) => (
              <button
                key={t}
                onClick={(e) => { e.stopPropagation(); setActiveTag(t === activeTag ? null : t); }}
                title={t === activeTag ? 'clear filter' : `filter by ${t}`}
              >
                <Tag>{t}</Tag>
              </button>
            ))}
          </div>
        );
      },
    },
    {
      key: 'updated_at', label: 'updated', sortable: true, width: 'w-28',
      render: (r) => <span className="text-text-dim tabular-nums">{fmtTime(r.updated_at)}</span>,
    },
    {
      key: 'actions', label: '', width: 'w-20',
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
            <BookMarked size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="font-mono text-xl text-text-bright tracking-tight">memories</h1>
            <p className="mt-1 text-sm text-text-dim">
              durable facts the agent has saved across conversations — your homelab's
              setup, gotchas, preferences. the agent writes these via{' '}
              <code className="text-text">memory_save</code>; you can add, edit, or
              delete them by hand here. stored in Neo4j.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="row-action" title="reload"><RefreshCw size={12} /></button>
          <button onClick={() => setEditing({})} className="action-pill action-primary">
            <Plus size={12} /> new memory
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">
          {error}
        </div>
      )}

      {tagCounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <TagFilterChip
            active={!activeTag}
            onClick={() => setActiveTag(null)}
            count={rows?.length || 0}
          >
            all
          </TagFilterChip>
          {tagCounts.map(([t, n]) => (
            <TagFilterChip
              key={t}
              active={t === activeTag}
              onClick={() => setActiveTag(t === activeTag ? null : t)}
              count={n}
              icon={TagIcon}
            >
              {t}
            </TagFilterChip>
          ))}
        </div>
      )}

      {!rows ? (
        <Skeleton className="h-64 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={BookMarked}
          title="no memories yet"
          description="the agent will save things here as you chat. you can also add memories manually."
        />
      ) : (
        <DataTable
          data={filtered}
          columns={columns}
          getRowId={(r) => r.id}
          searchKeys={['key', 'content', 'tags']}
          searchPlaceholder={`search ${activeTag ? `tag:${activeTag}` : 'memories'}…`}
          defaultSort={{ key: 'updated_at', dir: 'desc' }}
          empty={
            <EmptyState
              icon={BookMarked}
              title={activeTag ? `no memories tagged "${activeTag}"` : 'no matches'}
              description="try a different filter or clear the search."
            />
          }
          dense
        />
      )}

      <MemoryDialog
        spec={editing}
        existingTags={tagCounts.map(([t]) => t)}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete "${deleting?.key}"?`}
        description="Permanently removes this memory. The agent loses this fact for future conversations."
        confirmLabel="delete"
        variant="danger"
        onConfirm={async () => {
          await aiApi.memories.remove(deleting.id);
          toast.success(`deleted ${deleting.key}`);
          load();
        }}
      />
    </div>
  );
}

// ─── tag filter chip ──────────────────────────────────────────────────────
function TagFilterChip({ active, onClick, count, icon: Icon, children }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors',
        active
          ? 'border-info/40 bg-info/10 text-info'
          : 'border-border bg-surface text-text-dim hover:text-text',
      )}
    >
      {Icon && <Icon size={10} />}
      <span>{children}</span>
      <span className={cn(
        'tabular-nums text-[10px]',
        active ? 'text-info/70' : 'text-text-faint',
      )}>{count}</span>
    </button>
  );
}

// ─── add / edit dialog ────────────────────────────────────────────────────
function MemoryDialog({ spec, existingTags, onClose, onSaved }) {
  const open = spec != null;
  const isEdit = !!spec?.id;
  const [form, setForm] = React.useState({ key: '', content: '', tags: '' });
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setForm({
      key:     spec.key     || '',
      content: spec.content || '',
      tags:    (spec.tags || []).join(', '),
    });
    setBusy(false);
  }, [open, spec?.id]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const parsedTags = React.useMemo(
    () => form.tags.split(',').map((t) => t.trim()).filter(Boolean),
    [form.tags],
  );

  const addTag = (t) => {
    const current = new Set(parsedTags);
    if (current.has(t)) return;
    const next = [...parsedTags, t].join(', ');
    set({ tags: next });
  };

  const suggestions = (existingTags || []).filter((t) => !parsedTags.includes(t)).slice(0, 12);

  const submit = async () => {
    if (!form.key.trim() || !form.content.trim()) {
      toast.error('key + content required');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        key:     form.key.trim(),
        content: form.content.trim(),
        tags:    parsedTags,
      };
      if (isEdit) {
        await aiApi.memories.update(spec.id, payload);
        toast.success(`updated ${payload.key}`);
      } else {
        await aiApi.memories.create(payload);
        toast.success(`saved ${payload.key}`);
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
          className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-xl -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }}
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <Dialog.Title className="font-mono text-base text-text-bright tracking-tight">
                {isEdit ? `edit "${spec.key}"` : 'new memory'}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-text-dim">
                {isEdit
                  ? 'edit the fact the agent has stored. saved on ⌘/Ctrl-Enter.'
                  : 'a short, durable fact the agent should remember across conversations.'}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text"><X size={14} /></button>
            </Dialog.Close>
          </div>

          <div className="space-y-3">
            <Field label="key">
              <input
                autoFocus={!isEdit}
                value={form.key}
                onChange={(e) => set({ key: e.target.value })}
                placeholder="n8n-db"
                className={inputCls}
              />
              <p className="mt-1 font-mono text-[10.5px] text-text-faint">
                a short slug. used as a stable handle for this fact.
              </p>
            </Field>

            <Field label="content">
              <textarea
                rows={5}
                value={form.content}
                onChange={(e) => set({ content: e.target.value })}
                placeholder="n8n uses the postgres on host port 5433, database name 'n8n', user 'n8n_user'."
                className={cn(inputCls, 'resize-y leading-relaxed')}
              />
            </Field>

            <Field label="tags">
              <input
                value={form.tags}
                onChange={(e) => set({ tags: e.target.value })}
                placeholder="postgres, n8n"
                className={inputCls}
              />
              {parsedTags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {parsedTags.map((t) => <Tag key={t}>{t}</Tag>)}
                </div>
              )}
              {suggestions.length > 0 && (
                <div className="mt-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">
                    existing tags
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {suggestions.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => addTag(t)}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-text-dim hover:text-text hover:border-info/30 transition-colors"
                      >
                        <Plus size={9} /> {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}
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
              disabled={busy || !form.key.trim() || !form.content.trim()}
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
