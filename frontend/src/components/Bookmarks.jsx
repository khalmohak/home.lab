import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import {
  Bookmark, Globe, SquareTerminal, Database, Folder, Server, Cog, Code2,
  ScrollText, Mail, FileText, Music, Film, Image as ImageIcon, Box, Star,
  Plus, X, Pencil, Trash2, ExternalLink, Copy, StickyNote, HardDrive, KeyRound,
} from 'lucide-react';
import { bookmarksApi } from '../services/index.js';
import { useHost } from '../api.jsx';
import { rewriteUrl } from '../lib/hosts.js';
import { Skeleton } from './ui/index.js';
import { cn } from '../lib/cn.js';

// Icon registry — what the user can pick from. The bookmark stores the name
// as a string in the DB; we resolve to a component at render time.
const ICONS = {
  bookmark: Bookmark, globe: Globe, terminal: SquareTerminal, database: Database,
  folder: Folder, server: Server, cog: Cog, code: Code2, log: ScrollText,
  mail: Mail, file: FileText, music: Music, film: Film, image: ImageIcon,
  box: Box, star: Star, note: StickyNote, disk: HardDrive, key: KeyRound,
};

const COLORS = [
  { id: null,   label: 'default', cls: 'border-border  text-text-bright',  accent: 'bg-text-dim' },
  { id: 'info', label: 'info',    cls: 'border-info/40 text-info',         accent: 'bg-info'  },
  { id: 'up',   label: 'green',   cls: 'border-up/40   text-up',           accent: 'bg-up'    },
  { id: 'warn', label: 'amber',   cls: 'border-warn/40 text-warn',         accent: 'bg-warn'  },
  { id: 'down', label: 'red',     cls: 'border-down/40 text-down',         accent: 'bg-down'  },
];

const KINDS = [
  { id: 'url',     label: 'URL',     icon: Globe,          placeholder: 'http://localhost:8080  (host gets rewritten)' },
  { id: 'path',    label: 'path',    icon: Folder,         placeholder: '/opt/stacks/something  (click to copy)' },
  { id: 'command', label: 'command', icon: SquareTerminal, placeholder: 'docker logs n8n -f  (click → run in terminal)' },
  { id: 'note',    label: 'note',    icon: StickyNote,     placeholder: 'any free-form text' },
];

function getIcon(name) {
  return ICONS[String(name || '').toLowerCase()] || Bookmark;
}
function getColor(id) {
  return COLORS.find((c) => c.id === id) || COLORS[0];
}

export function Bookmarks() {
  const [rows, setRows] = React.useState(null);
  const [editing, setEditing] = React.useState(null); // null | {} for new | row for edit
  const { activeHost } = useHost();

  const load = React.useCallback(() => {
    bookmarksApi.list().then(setRows).catch(() => setRows([]));
  }, []);
  React.useEffect(() => { load(); }, [load]);

  if (rows == null) {
    return (
      <div className="mb-6">
        <SectionHeader />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[78px] w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mb-6">
      <SectionHeader rightSlot={
        rows.length > 0 && (
          <button
            onClick={() => setEditing({})}
            className="font-mono text-[10.5px] text-text-dimmer hover:text-text inline-flex items-center gap-1"
          >
            <Plus size={11} /> add
          </button>
        )
      }/>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {rows.map((b) => (
          <Tile
            key={b.id}
            bookmark={b}
            activeHost={activeHost}
            onEdit={() => setEditing(b)}
            onDelete={async () => {
              if (!confirm(`Delete bookmark "${b.title}"?`)) return;
              await bookmarksApi.remove(b.id);
              toast.success(`removed ${b.title}`);
              load();
            }}
          />
        ))}
        <AddTile onClick={() => setEditing({})} />
      </div>

      <BookmarkDialog
        spec={editing}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); }}
      />
    </div>
  );
}

function SectionHeader({ rightSlot }) {
  return (
    <div className="mb-3 flex items-center gap-3 font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim before:content-['//'] before:text-text-faint">
      <span>pinned</span>
      <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
      {rightSlot}
    </div>
  );
}

// ─── tile rendering & click behavior ──────────────────────────────────────
function Tile({ bookmark, activeHost, onEdit, onDelete }) {
  const Icon = getIcon(bookmark.icon);
  const color = getColor(bookmark.color);

  const onActivate = (e) => {
    e?.preventDefault();
    if (bookmark.kind === 'url') {
      const href = rewriteUrl(bookmark.value, activeHost?.base);
      window.open(href, '_blank', 'noreferrer');
    } else if (bookmark.kind === 'command') {
      window.dispatchEvent(new CustomEvent('homelab:run-in-terminal', { detail: { command: bookmark.value } }));
      toast.success(`queued in terminal`);
    } else if (bookmark.kind === 'path') {
      navigator.clipboard?.writeText(bookmark.value).then(() => toast.success(`copied ${bookmark.value}`))
        .catch(() => toast.error('clipboard blocked'));
    } else {
      // note — copy to clipboard
      navigator.clipboard?.writeText(bookmark.value).then(() => toast.success('copied to clipboard'))
        .catch(() => toast.error('clipboard blocked'));
    }
  };

  return (
    <div
      onClick={onActivate}
      className={cn(
        'group relative cursor-pointer rounded-xl border surface-card px-3.5 py-3 transition-all',
        'hover:border-border-strong hover:surface-card-hover hover:-translate-y-px',
        'hover:shadow-[0_0_0_1px_rgba(120,200,255,0.18),0_12px_40px_-20px_rgba(0,0,0,0.6)]',
        color.cls,
      )}
    >
      {/* hover edit/delete row */}
      <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <IconBtn onClick={(e) => { e.stopPropagation(); onEdit(); }}   icon={Pencil} />
        <IconBtn onClick={(e) => { e.stopPropagation(); onDelete(); }} icon={Trash2} variant="danger" />
      </div>

      <div className="flex items-start gap-2.5 min-w-0">
        <div className={cn(
          'mt-0.5 grid h-7 w-7 place-items-center rounded-md shrink-0',
          color.id ? '' : 'bg-surface-2',
        )}>
          <Icon size={14} strokeWidth={1.7} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[12.5px] text-text-bright truncate">
            {bookmark.title}
          </div>
          <div className="font-mono text-[10.5px] text-text-dim truncate" title={bookmark.value}>
            {bookmark.value}
          </div>
        </div>
      </div>
    </div>
  );
}

function AddTile({ onClick }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'rounded-xl border border-dashed border-border bg-surface/30 px-3.5 py-3 text-left transition-colors',
        'hover:border-info/40 hover:bg-info/5 hover:text-info text-text-dimmer',
        'min-h-[78px] flex items-center justify-center gap-2 font-mono text-[11px]',
      )}
    >
      <Plus size={12} /> add bookmark
    </button>
  );
}

function IconBtn({ icon: Icon, onClick, variant = 'default' }) {
  const cls = variant === 'danger'
    ? 'text-text-dimmer hover:text-down hover:bg-down/10'
    : 'text-text-dimmer hover:text-text hover:bg-surface-2';
  return (
    <button
      onClick={onClick}
      className={cn('grid h-6 w-6 place-items-center rounded transition-colors', cls)}
    >
      <Icon size={11} />
    </button>
  );
}

// ─── add/edit dialog ─────────────────────────────────────────────────────
function BookmarkDialog({ spec, onClose, onSaved }) {
  const open = spec != null;
  const isEdit = !!spec?.id;
  const [form, setForm] = React.useState({
    title: '', kind: 'url', value: '', description: '', icon: 'bookmark', color: null,
  });
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (isEdit) {
      setForm({
        title: spec.title || '',
        kind:  spec.kind  || 'url',
        value: spec.value || '',
        description: spec.description || '',
        icon: spec.icon || 'bookmark',
        color: spec.color ?? null,
      });
    } else {
      setForm({ title: '', kind: 'url', value: '', description: '', icon: 'bookmark', color: null });
    }
    setBusy(false);
  }, [open, isEdit, spec?.id]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    if (!form.title || !form.value) { toast.error('title + value required'); return; }
    setBusy(true);
    try {
      if (isEdit) {
        await bookmarksApi.update(spec.id, form);
        toast.success(`updated ${form.title}`);
      } else {
        await bookmarksApi.create(form);
        toast.success(`added ${form.title}`);
      }
      onSaved?.();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  const kindMeta = KINDS.find((k) => k.id === form.kind) || KINDS[0];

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
                {isEdit ? `edit "${spec.title}"` : 'new bookmark'}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-text-dim">
                pinned tiles show on the overview page. click behavior depends on `kind`.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text"><X size={14} /></button>
            </Dialog.Close>
          </div>

          <div className="space-y-3">
            <Field label="kind">
              <div className="flex flex-wrap gap-1.5">
                {KINDS.map((k) => {
                  const Icon = k.icon;
                  const active = k.id === form.kind;
                  return (
                    <button
                      key={k.id}
                      onClick={() => set({ kind: k.id })}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors',
                        active
                          ? 'border-info/40 bg-info/10 text-info'
                          : 'border-border bg-surface text-text-dim hover:text-text',
                      )}
                    >
                      <Icon size={11} /> {k.label}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label="title">
              <input
                autoFocus={!isEdit}
                value={form.title}
                onChange={(e) => set({ title: e.target.value })}
                placeholder="Plex"
                className={inputCls}
              />
            </Field>

            <Field label={form.kind === 'url' ? 'url' : form.kind === 'path' ? 'path' : form.kind === 'command' ? 'command' : 'text'}>
              <input
                value={form.value}
                onChange={(e) => set({ value: e.target.value })}
                placeholder={kindMeta.placeholder}
                className={cn(inputCls, 'font-mono')}
              />
            </Field>

            <Field label="icon">
              <IconPicker value={form.icon} onChange={(icon) => set({ icon })} />
            </Field>

            <Field label="color">
              <ColorPicker value={form.color} onChange={(color) => set({ color })} />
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
              disabled={busy || !form.title || !form.value}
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

function IconPicker({ value, onChange }) {
  return (
    <div className="grid grid-cols-10 gap-1">
      {Object.entries(ICONS).map(([id, Icon]) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          title={id}
          className={cn(
            'grid h-7 w-7 place-items-center rounded border transition-colors',
            value === id
              ? 'border-info/40 bg-info/10 text-info'
              : 'border-border bg-surface text-text-dim hover:text-text',
          )}
        >
          <Icon size={12} />
        </button>
      ))}
    </div>
  );
}

function ColorPicker({ value, onChange }) {
  return (
    <div className="flex gap-1.5">
      {COLORS.map((c) => (
        <button
          key={c.id || 'default'}
          onClick={() => onChange(c.id)}
          title={c.label}
          className={cn(
            'h-7 w-7 grid place-items-center rounded border transition-all',
            value === c.id ? 'border-info/40 ring-2 ring-info/30' : 'border-border',
          )}
        >
          <span className={cn('h-3.5 w-3.5 rounded-full', c.accent)} />
        </button>
      ))}
    </div>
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
