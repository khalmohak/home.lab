import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import {
  AlertTriangle, Plus, Trash2, X, RefreshCw, VolumeX, Volume2, Sparkles,
  Wrench, Eraser,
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

function parseArgsSample(s) {
  if (!s) return null;
  try { return JSON.parse(s); } catch { return s; }
}

export function PitfallsPage() {
  const [rows, setRows]         = React.useState(null);
  const [error, setError]       = React.useState(null);
  const [editing, setEditing]   = React.useState(null); // row being edited
  const [deleting, setDeleting] = React.useState(null);
  const [clearing, setClearing] = React.useState(null); // null | 'all' | toolName
  const [activeTool, setActiveTool] = React.useState(null);

  const load = React.useCallback(() => {
    setError(null);
    aiApi.toolErrors.list({ limit: 500 })
      .then((res) => setRows(res?.rows || []))
      .catch((e) => setError(e.message));
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const toolCounts = React.useMemo(() => {
    const m = new Map();
    for (const r of rows || []) m.set(r.tool, (m.get(r.tool) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [rows]);

  const filtered = React.useMemo(() => {
    if (!rows) return null;
    if (!activeTool) return rows;
    return rows.filter((r) => r.tool === activeTool);
  }, [rows, activeTool]);

  const totals = React.useMemo(() => {
    if (!rows) return { total: 0, hinted: 0, muted: 0 };
    return rows.reduce((a, r) => ({
      total:  a.total + 1,
      hinted: a.hinted + (r.hint ? 1 : 0),
      muted:  a.muted  + (r.muted ? 1 : 0),
    }), { total: 0, hinted: 0, muted: 0 });
  }, [rows]);

  const toggleMute = async (r) => {
    try {
      await aiApi.toolErrors.update(r.id, { muted: !r.muted });
      toast.success(`${!r.muted ? 'muted' : 'unmuted'} ${r.tool}`);
      load();
    } catch (e) { toast.error(e.message); }
  };

  const columns = [
    {
      key: 'tool', label: 'tool', sortable: true, width: 'w-44',
      render: (r) => (
        <button
          onClick={(e) => { e.stopPropagation(); setActiveTool(r.tool === activeTool ? null : r.tool); }}
          className="text-left"
          title={r.tool === activeTool ? 'clear filter' : `filter by ${r.tool}`}
        >
          <code className="font-mono text-[11.5px] text-warn bg-warn/10 border border-warn/30 px-1.5 py-px rounded hover:bg-warn/15">
            {r.tool}
          </code>
        </button>
      ),
    },
    {
      key: 'error', label: 'error',
      render: (r) => (
        <button
          onClick={() => setEditing(r)}
          className={cn(
            'text-left leading-relaxed line-clamp-2 transition-colors',
            r.muted ? 'text-text-dimmer' : 'text-text-bright hover:text-text',
          )}
          title={r.error}
        >
          {r.error}
        </button>
      ),
    },
    {
      key: 'hint', label: 'hint',
      render: (r) => r.hint ? (
        <button
          onClick={() => setEditing(r)}
          className="inline-flex items-start gap-1.5 text-left max-w-[360px] hover:text-text transition-colors"
          title="edit hint"
        >
          <Sparkles size={11} className="text-up mt-0.5 shrink-0" />
          <span className="text-up text-[12px] line-clamp-2">{r.hint}</span>
        </button>
      ) : (
        <button
          onClick={() => setEditing(r)}
          className="inline-flex items-center gap-1 rounded-md border border-dashed border-border-strong bg-surface/60 px-1.5 py-0.5 text-text-dimmer hover:text-text hover:border-info/30 text-[10.5px] font-mono transition-colors"
          title="add a remediation hint"
        >
          <Plus size={9} /> add hint
        </button>
      ),
    },
    {
      key: 'count', label: 'count', sortable: true, width: 'w-16', align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums text-text-dim">{r.count}×</span>
      ),
    },
    {
      key: 'last_seen', label: 'last seen', sortable: true, width: 'w-28',
      render: (r) => <span className="text-text-dim tabular-nums">{fmtTime(r.last_seen)}</span>,
    },
    {
      key: 'actions', label: '', width: 'w-24',
      render: (r) => (
        <div className="flex items-center gap-1 justify-end">
          <button
            onClick={(e) => { e.stopPropagation(); toggleMute(r); }}
            className={cn(
              'grid h-6 w-6 place-items-center rounded hover:bg-surface-2',
              r.muted ? 'text-warn' : 'text-text-dimmer hover:text-text',
            )}
            title={r.muted ? 'unmute (re-injects into descriptions)' : 'mute (excluded from descriptions)'}
          >
            {r.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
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
            <AlertTriangle size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="font-mono text-xl text-text-bright tracking-tight">pitfalls</h1>
            <p className="mt-1 text-sm text-text-dim">
              the agent's tool-error journal. every failed tool call is recorded
              here (deduped by tool + error). recent entries are injected into
              each tool's description on the next turn so the model stops
              repeating the same mistake. add a hint to teach the agent the fix —
              the hint appears alongside the error in future calls.
            </p>
            <div className="mt-2 flex gap-2 text-[11px] font-mono text-text-dim">
              <span>{totals.total} entries</span>
              <span className="text-text-faint">•</span>
              <span className="text-up">{totals.hinted} hinted</span>
              <span className="text-text-faint">•</span>
              <span className="text-warn">{totals.muted} muted</span>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="row-action" title="reload"><RefreshCw size={12} /></button>
          {activeTool && (
            <button
              onClick={() => setClearing(activeTool)}
              className="action-pill border-down/30 text-down hover:bg-down/10"
              title={`delete every pitfall for ${activeTool}`}
            >
              <Eraser size={12} /> clear "{activeTool}"
            </button>
          )}
          {rows && rows.length > 0 && !activeTool && (
            <button
              onClick={() => setClearing('all')}
              className="action-pill border-down/30 text-down hover:bg-down/10"
              title="delete every recorded pitfall"
            >
              <Eraser size={12} /> clear all
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">
          {error}
        </div>
      )}

      {toolCounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <ToolFilterChip
            active={!activeTool}
            onClick={() => setActiveTool(null)}
            count={rows?.length || 0}
          >
            all
          </ToolFilterChip>
          {toolCounts.map(([t, n]) => (
            <ToolFilterChip
              key={t}
              active={t === activeTool}
              onClick={() => setActiveTool(t === activeTool ? null : t)}
              count={n}
              icon={Wrench}
            >
              {t}
            </ToolFilterChip>
          ))}
        </div>
      )}

      {!rows ? (
        <Skeleton className="h-64 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="no pitfalls yet"
          description="every tool failure gets recorded here. the agent learns from them automatically on the next turn."
        />
      ) : (
        <DataTable
          data={filtered}
          columns={columns}
          getRowId={(r) => r.id}
          searchKeys={['tool', 'error', 'hint']}
          searchPlaceholder={`search ${activeTool ? `tool:${activeTool}` : 'pitfalls'}…`}
          defaultSort={{ key: 'last_seen', dir: 'desc' }}
          empty={
            <EmptyState
              icon={AlertTriangle}
              title={activeTool ? `no pitfalls for "${activeTool}"` : 'no matches'}
              description="try a different filter or clear the search."
            />
          }
          rowClassName={(r) => r.muted ? 'opacity-50' : ''}
          dense
        />
      )}

      <PitfallDialog
        spec={editing}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete pitfall?`}
        description={
          deleting
            ? `Removes the recorded error "${deleting.error.slice(0, 80)}${deleting.error.length > 80 ? '…' : ''}" for ${deleting.tool}. If the agent makes the same mistake again, it will be re-recorded.`
            : ''
        }
        confirmLabel="delete"
        variant="danger"
        onConfirm={async () => {
          await aiApi.toolErrors.remove(deleting.id);
          toast.success('pitfall deleted');
          load();
        }}
      />
      <ConfirmDialog
        open={!!clearing}
        onOpenChange={(o) => !o && setClearing(null)}
        title={clearing === 'all' ? 'Clear every pitfall?' : `Clear all pitfalls for ${clearing}?`}
        description={
          clearing === 'all'
            ? 'Removes every recorded tool error. Hints and mute states are lost. The agent will start re-recording fresh as it bumps into errors.'
            : `Removes every recorded error for the ${clearing} tool, including hints and mute states.`
        }
        confirmLabel={clearing === 'all' ? 'clear all' : `clear "${clearing}"`}
        variant="danger"
        typedConfirmation={clearing === 'all' ? 'clear all' : null}
        onConfirm={async () => {
          await aiApi.toolErrors.clear(clearing === 'all' ? {} : { tool: clearing });
          toast.success(clearing === 'all' ? 'cleared all pitfalls' : `cleared ${clearing}`);
          if (clearing !== 'all' && activeTool === clearing) setActiveTool(null);
          load();
        }}
      />
    </div>
  );
}

// ─── tool filter chip ─────────────────────────────────────────────────────
function ToolFilterChip({ active, onClick, count, icon: Icon, children }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors',
        active
          ? 'border-warn/40 bg-warn/10 text-warn'
          : 'border-border bg-surface text-text-dim hover:text-text',
      )}
    >
      {Icon && <Icon size={10} />}
      <span>{children}</span>
      <span className={cn(
        'tabular-nums text-[10px]',
        active ? 'text-warn/70' : 'text-text-faint',
      )}>{count}</span>
    </button>
  );
}

// ─── detail / hint editor dialog ──────────────────────────────────────────
function PitfallDialog({ spec, onClose, onSaved }) {
  const open = spec != null;
  const [hint, setHint] = React.useState('');
  const [muted, setMuted] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setHint(spec.hint || '');
    setMuted(!!spec.muted);
    setBusy(false);
  }, [open, spec?.id]);

  if (!open) return null;

  const args = parseArgsSample(spec.args_sample);

  const save = async () => {
    setBusy(true);
    try {
      await aiApi.toolErrors.update(spec.id, {
        hint:  hint.trim() || null,
        muted,
      });
      toast.success('hint saved');
      onSaved?.();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); }}
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <Dialog.Title className="font-mono text-base text-text-bright tracking-tight">
                pitfall · <code className="text-warn">{spec.tool}</code>
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-text-dim">
                add a one-line remediation. the hint appears next to this error in
                <code className="text-text mx-1">{spec.tool}</code>'s tool description on
                the next agent turn.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text"><X size={14} /></button>
            </Dialog.Close>
          </div>

          <div className="space-y-3">
            <Field label="error">
              <div className="rounded-md border border-border bg-bg/60 px-3 py-2 font-mono text-[12px] text-text leading-relaxed whitespace-pre-wrap break-words">
                {spec.error}
              </div>
              <div className="mt-1 font-mono text-[10.5px] text-text-faint flex gap-2">
                <span>seen {spec.count}×</span>
                <span className="text-text-faint">•</span>
                <span>first {fmtTime(spec.first_seen)}</span>
                <span className="text-text-faint">•</span>
                <span>last {fmtTime(spec.last_seen)}</span>
              </div>
            </Field>

            {args != null && (
              <Field label="last args">
                <pre className="rounded-md border border-border bg-bg/60 px-3 py-2 font-mono text-[11.5px] text-text-dim leading-relaxed overflow-auto max-h-44">
{typeof args === 'string' ? args : JSON.stringify(args, null, 2)}
                </pre>
              </Field>
            )}

            <Field label="hint">
              <textarea
                autoFocus
                rows={3}
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder={`one sentence: what to do instead. e.g. "Postgres has no table_rows; use pg_stat_user_tables.n_live_tup"`}
                className={cn(inputCls, 'resize-y leading-relaxed')}
              />
              <p className="mt-1 font-mono text-[10.5px] text-text-faint">
                shown verbatim in the tool description. ≤ 280 chars works best.
              </p>
            </Field>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={muted}
                onChange={(e) => setMuted(e.target.checked)}
                className="accent-warn"
              />
              <span className="font-mono text-[12px] text-text-dim">
                mute — exclude this pitfall from the agent's tool descriptions
              </span>
            </label>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text">
                cancel
              </button>
            </Dialog.Close>
            <button
              onClick={save}
              disabled={busy}
              className="rounded-md border border-info/40 bg-info/10 px-3.5 py-1.5 font-mono text-[12px] text-info hover:bg-info/15 transition-all disabled:opacity-50"
            >
              {busy ? '…' : 'save'}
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
