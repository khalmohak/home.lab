import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { Play, FileCode, Save, BookOpen, RefreshCw, Trash2, X, Download } from 'lucide-react';
import { postgresApi } from '../../services/index.js';
import { CodeEditor, EmptyState, Skeleton, JsonTree } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

export function QueryTab({ databases }) {
  const [db, setDb] = React.useState(databases?.[0]?.name || 'postgres');
  const [sql, setSql] = React.useState(`SELECT now() AS now, current_database() AS db, current_user AS user;`);
  const [result, setResult] = React.useState(null);
  const [error, setError]   = React.useState(null);
  const [busy, setBusy]     = React.useState(false);
  const [explainPlan, setExplainPlan] = React.useState(null);
  const [showSnippets, setShowSnippets] = React.useState(false);
  const [showSave, setShowSave] = React.useState(false);

  const run = async () => {
    setBusy(true); setError(null); setExplainPlan(null);
    try {
      const r = await postgresApi.query({ db, sql });
      setResult(r);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  const explain = async (analyze) => {
    setBusy(true); setError(null);
    try {
      const r = await postgresApi.explain({ db, sql, analyze });
      setExplainPlan(r.plan);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  // ⌘+enter / Ctrl+enter to run
  React.useEffect(() => {
    const h = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); run(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [db, sql]);

  return (
    <div className="flex flex-col gap-3 min-h-[640px]">
      <div className="flex items-center gap-2 flex-wrap">
        <select
          value={db}
          onChange={(e) => setDb(e.target.value)}
          className="rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-xs text-text outline-none focus:border-info"
        >
          {(databases || []).map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
          {!databases?.find((d) => d.name === 'postgres') && <option value="postgres">postgres</option>}
        </select>

        <button onClick={run} disabled={busy} className="action-pill action-primary">
          {busy ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />}
          run <kbd className="ml-1 px-1 rounded bg-bg/40 text-[10px]">⌘↵</kbd>
        </button>
        <button onClick={() => explain(false)} disabled={busy} className="action-pill">
          <FileCode size={12} /> explain
        </button>
        <button onClick={() => explain(true)} disabled={busy} className="action-pill">
          <FileCode size={12} /> explain analyze
        </button>

        <div className="flex-1" />

        <button onClick={() => setShowSnippets(true)} className="action-pill">
          <BookOpen size={12} /> snippets
        </button>
        <button onClick={() => setShowSave(true)} className="action-pill">
          <Save size={12} /> save
        </button>
      </div>

      <div className="h-[280px] min-h-[200px]">
        <CodeEditor value={sql} onChange={setSql} path="query.sql" language="sql" />
      </div>

      {error && (
        <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">
          {error}
        </div>
      )}

      {explainPlan ? (
        <section className="rounded-xl border border-border bg-surface/30 p-4">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim mb-2.5 flex items-center gap-3 before:content-['//'] before:text-text-faint">
            <span>explain plan</span>
            <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
            <button onClick={() => setExplainPlan(null)} className="text-text-faint hover:text-text"><X size={12}/></button>
          </div>
          <JsonTree data={explainPlan} initialDepth={3} />
        </section>
      ) : result ? (
        <ResultsPane result={result} />
      ) : (
        <EmptyState variant="dashed" title="run a query" description="results appear here" />
      )}

      <SnippetsSheet
        open={showSnippets}
        onClose={() => setShowSnippets(false)}
        onPick={(s) => { setSql(s.sql); if (s.db) setDb(s.db); setShowSnippets(false); }}
      />
      <SaveSnippetDialog
        open={showSave}
        onClose={() => setShowSave(false)}
        currentSql={sql}
        currentDb={db}
      />
    </div>
  );
}

function ResultsPane({ result }) {
  const { fields, rows, rowCount, command, elapsedMs } = result;
  return (
    <section className="rounded-xl border border-border bg-surface/30 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-border font-mono text-[11px] text-text-dim">
        <span><strong className="text-text-bright">{command}</strong> · {rowCount} row{rowCount === 1 ? '' : 's'} · {elapsedMs}ms</span>
        <button
          onClick={() => {
            const csv = [
              fields.map((f) => f.name).join(','),
              ...rows.map((r) => fields.map((f) => csvEsc(r[f.name])).join(',')),
            ].join('\n');
            const blob = new Blob([csv], { type: 'text/csv' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = 'query-result.csv'; a.click();
            URL.revokeObjectURL(url);
          }}
          className="inline-flex items-center gap-1 text-text-dim hover:text-text transition-colors"
        >
          <Download size={11} /> csv
        </button>
      </div>
      {fields.length === 0 ? (
        <div className="px-4 py-3 font-mono text-xs text-text-dim">no result set</div>
      ) : rows.length === 0 ? (
        <div className="px-4 py-3 font-mono text-xs text-text-dim">empty result</div>
      ) : (
        <div className="overflow-auto max-h-[380px]">
          <table className="w-full text-left font-mono text-[11.5px]">
            <thead className="bg-surface text-[10px] uppercase tracking-[0.16em] text-text-dimmer sticky top-0">
              <tr>{fields.map((f) => <th key={f.name} className="px-3 py-1.5 whitespace-nowrap">{f.name}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-border/60">
                  {fields.map((f) => (
                    <td key={f.name} className="px-3 py-1.5 text-text whitespace-nowrap truncate max-w-[320px]">
                      {formatCell(r[f.name])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function csvEsc(v) {
  if (v == null) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function formatCell(v) {
  if (v == null) return <span className="text-text-faint">NULL</span>;
  if (typeof v === 'object') return JSON.stringify(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v);
}

function SnippetsSheet({ open, onClose, onPick }) {
  const [items, setItems] = React.useState(null);
  const load = React.useCallback(() => { postgresApi.snippets().then(setItems); }, []);
  React.useEffect(() => { if (open) load(); }, [open, load]);

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-2xl max-h-[80vh] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none flex flex-col">
          <header className="flex items-center justify-between px-5 py-3 border-b border-border">
            <Dialog.Title className="font-mono text-base text-text-bright tracking-tight">snippets</Dialog.Title>
            <Dialog.Description className="sr-only">Saved SQL snippets. Click to load into the editor.</Dialog.Description>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text"><X size={14}/></button>
            </Dialog.Close>
          </header>
          <div className="flex-1 overflow-y-auto p-4">
            {!items && <Skeleton className="h-32 w-full" />}
            {items && items.length === 0 && <EmptyState variant="dashed" title="no snippets yet" description="save your first query from the editor toolbar" />}
            {items && items.map((s) => (
              <div key={s.id} className="rounded-lg border border-border bg-bg p-3 mb-2">
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <button onClick={() => onPick(s)} className="text-left flex-1">
                    <div className="font-mono text-sm text-text-bright">{s.name}</div>
                    {s.db && <div className="font-mono text-[10.5px] text-text-dim">db: {s.db}</div>}
                  </button>
                  <button
                    onClick={async () => {
                      await postgresApi.deleteSnippet(s.id);
                      toast.success('deleted');
                      load();
                    }}
                    className="text-text-dimmer hover:text-down"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <pre className="font-mono text-[11px] text-text-dim whitespace-pre-wrap break-all line-clamp-3">{s.sql}</pre>
              </div>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SaveSnippetDialog({ open, onClose, currentSql, currentDb }) {
  const [name, setName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setName(''); setBusy(false); } }, [open]);

  const submit = async () => {
    if (!name) { toast.error('name required'); return; }
    setBusy(true);
    try {
      await postgresApi.saveSnippet({ name, sql: currentSql, db: currentDb });
      toast.success(`saved "${name}"`);
      onClose?.();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none">
          <Dialog.Title className="font-mono text-base text-text-bright tracking-tight mb-1">save snippet</Dialog.Title>
          <Dialog.Description className="text-sm text-text-dim mb-4">Stored in the dashboard's SQLite (data/homelab.db).</Dialog.Description>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="snippet name"
            className="w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-sm text-text outline-none focus:border-info"
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          />
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text">cancel</button>
            </Dialog.Close>
            <button onClick={submit} disabled={busy || !name} className="rounded-md border border-info/40 bg-info/10 px-3.5 py-1.5 font-mono text-[12px] text-info hover:bg-info/15 disabled:opacity-50">
              {busy ? '…' : 'save'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
