import React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { BookMarked, Trash2, Search, Plus, X, ArrowUpRight } from 'lucide-react';
import { aiApi } from '../../services/index.js';
import { Sheet, Tag, ConfirmDialog, EmptyState } from '../ui/index.js';

function fmtAgo(epoch) {
  const diff = (Date.now() / 1000) - epoch;
  if (diff < 60)    return 'just now';
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function MemoryDrawer({ open, onClose }) {
  const [items, setItems]   = React.useState(null);
  const [search, setSearch] = React.useState('');
  const [deleting, setDeleting] = React.useState(null);
  const [creating, setCreating] = React.useState(false);

  const load = React.useCallback(() => {
    setItems(null);
    aiApi.memories.list({ search: search.trim() || undefined, limit: 100 })
      .then(setItems)
      .catch((e) => toast.error(`failed to load memories: ${e.message}`));
  }, [search]);

  React.useEffect(() => {
    if (open) load();
  }, [open, load]);

  const doDelete = async () => {
    if (!deleting) return;
    try {
      await aiApi.memories.remove(deleting.id);
      toast.success(`deleted "${deleting.key}"`);
      setDeleting(null);
      load();
    } catch (e) {
      toast.error(`delete failed: ${e.message}`);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose?.()}
      size="md"
      title="agent memories"
      description="things the agent has saved across conversations. you can edit or delete any of them."
      header={
        <header className="flex items-center justify-between px-6 py-3 border-b border-border">
          <div className="flex items-center gap-2.5">
            <BookMarked size={16} className="text-info" />
            <div>
              <div className="font-mono text-sm text-text-bright tracking-tight">memories</div>
              <div className="font-mono text-[10.5px] text-text-dimmer">
                {items === null ? 'loading…' : `${items.length} stored`}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/memories"
              onClick={onClose}
              className="action-pill"
              title="open the full memories page"
            >
              <ArrowUpRight size={13} /> full page
            </Link>
            <button onClick={() => setCreating(true)} className="action-pill">
              <Plus size={13} /> new
            </button>
            <button onClick={onClose} className="action-pill" aria-label="close">
              <X size={13} />
            </button>
          </div>
        </header>
      }
    >
      <div className="px-6 py-3 border-b border-border">
        <div className="flex items-center gap-2 px-2 py-1.5 rounded-md border border-border-strong bg-bg/60">
          <Search size={13} className="text-text-faint" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="search keys, content, tags…"
            className="flex-1 bg-transparent outline-none text-[12.5px] text-text font-mono placeholder:text-text-faint"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        {items === null ? (
          <div className="text-text-dimmer text-sm">loading…</div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={BookMarked}
            title="no memories yet"
            description="the agent will save things here as you chat. you can also add memories manually."
          />
        ) : (
          <div className="space-y-2">
            {items.map((m) => (
              <article key={m.id} className="rounded-md border border-border-strong bg-surface/60 px-3 py-2.5">
                <div className="flex items-start justify-between gap-3 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <code className="font-mono text-[11.5px] text-info bg-info/10 border border-info/30 px-1.5 py-px rounded">
                      {m.key}
                    </code>
                    <span className="text-[10.5px] font-mono text-text-faint">{fmtAgo(m.updated_at)}</span>
                  </div>
                  <button
                    onClick={() => setDeleting(m)}
                    className="text-text-dimmer hover:text-down transition"
                    aria-label="delete"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="text-[13px] text-text-bright leading-relaxed whitespace-pre-wrap">
                  {m.content}
                </div>
                {m.tags?.length > 0 && (
                  <div className="flex gap-1 flex-wrap mt-2">
                    {m.tags.map((t) => <Tag key={t}>{t}</Tag>)}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="delete memory?"
        description={deleting ? `"${deleting.key}" will be removed. this is irreversible.` : ''}
        confirmLabel="delete"
        onConfirm={doDelete}
      />

      <NewMemoryDialog
        open={creating}
        onOpenChange={(o) => { if (!o) { setCreating(false); load(); } }}
      />
    </Sheet>
  );
}

function NewMemoryDialog({ open, onOpenChange }) {
  const [key, setKey]         = React.useState('');
  const [content, setContent] = React.useState('');
  const [tags, setTags]       = React.useState('');

  React.useEffect(() => {
    if (open) { setKey(''); setContent(''); setTags(''); }
  }, [open]);

  if (!open) return null;

  const save = async () => {
    try {
      await aiApi.memories.create({
        key: key.trim(),
        content: content.trim(),
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
      });
      toast.success(`saved "${key}"`);
      onOpenChange(false);
    } catch (e) {
      toast.error(`save failed: ${e.message}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={() => onOpenChange(false)}>
      <div className="bg-surface border border-border-strong rounded-lg w-full max-w-md p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="text-sm font-mono text-text-bright">new memory</div>
        <input
          value={key} onChange={(e) => setKey(e.target.value)} placeholder="key (e.g. pg-port)"
          className="w-full bg-bg/60 border border-border-strong rounded-md px-2 py-1.5 text-[13px] font-mono outline-none focus:border-info/40"
        />
        <textarea
          value={content} onChange={(e) => setContent(e.target.value)} placeholder="content — one or two sentences"
          rows={3}
          className="w-full bg-bg/60 border border-border-strong rounded-md px-2 py-1.5 text-[13px] font-mono outline-none focus:border-info/40 resize-none"
        />
        <input
          value={tags} onChange={(e) => setTags(e.target.value)} placeholder="tags, comma-separated"
          className="w-full bg-bg/60 border border-border-strong rounded-md px-2 py-1.5 text-[13px] font-mono outline-none focus:border-info/40"
        />
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={() => onOpenChange(false)} className="action-pill">cancel</button>
          <button onClick={save} disabled={!key.trim() || !content.trim()}
                  className="action-pill border-info/40 bg-info/10 text-info hover:bg-info/20 disabled:opacity-50 disabled:cursor-not-allowed">save</button>
        </div>
      </div>
    </div>
  );
}
