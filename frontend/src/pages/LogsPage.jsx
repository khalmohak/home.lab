import React from 'react';
import { toast } from 'sonner';
import {
  ScrollText, Search, ChevronDown, RefreshCw, Save, Trash2, Plus, X,
  Boxes, Cog, FileCode, TerminalSquare, Star, AlertTriangle, AlertCircle,
} from 'lucide-react';
import { logsApi } from '../services/index.js';
import { EmptyState, ConfirmDialog } from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

// ─── helpers ──────────────────────────────────────────────────────────────
const KIND_ICON = { docker: Boxes, systemd: Cog, file: FileCode, cmd: TerminalSquare };
const LEVELS = [
  { id: 'error', label: 'error', match: /\b(error|fatal|panic|critical|emerg)\b/i, cls: 'text-down' },
  { id: 'warn',  label: 'warn',  match: /\b(warn|warning|alert)\b/i,                cls: 'text-warn' },
  { id: 'info',  label: 'info',  match: /\b(info|notice)\b/i,                       cls: 'text-info' },
  { id: 'debug', label: 'debug', match: /\b(debug|trace)\b/i,                       cls: 'text-text-dim' },
];
function classifyLevel(text) {
  for (const lv of LEVELS) if (lv.match.test(text)) return lv.id;
  return null;
}

const MAX_LINES = 4000;

// ─── page ─────────────────────────────────────────────────────────────────
export function LogsPage() {
  const [sources, setSources]   = React.useState([]);
  const [sourcesErr, setSourcesErr] = React.useState(null);
  const [active, setActive]     = React.useState(() => new Set());   // ids
  const [filter, setFilter]     = React.useState('');
  const [activeLevels, setActiveLevels] = React.useState(() => new Set(['error','warn','info','debug']));
  const [showOnlyMatches, setShowOnlyMatches] = React.useState(true);
  const [follow, setFollow]     = React.useState(true);
  const [paused, setPaused]     = React.useState(false);
  const [views, setViews]       = React.useState([]);
  const [activeViewId, setActiveViewId] = React.useState(null);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [saveName, setSaveName] = React.useState('');
  const [customCmdOpen, setCustomCmdOpen] = React.useState(false);
  const [customCmd, setCustomCmd] = React.useState('');
  const [searchQ, setSearchQ]   = React.useState('');

  const linesRef  = React.useRef([]);
  const [linesTick, setLinesTick] = React.useState(0);
  const scrollRef = React.useRef(null);
  const sourceMap = React.useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  // ─── fetch sources + views on mount ────────────────────────────────────
  const refreshSources = React.useCallback(async () => {
    try {
      const d = await logsApi.sources();
      setSources(d.sources);
      setSourcesErr(null);
    } catch (e) { setSourcesErr(e.message); }
  }, []);

  const refreshViews = React.useCallback(async () => {
    try { setViews(await logsApi.listViews()); }
    catch (e) { toast.error(`views: ${e.message}`); }
  }, []);

  React.useEffect(() => { refreshSources(); refreshViews(); }, [refreshSources, refreshViews]);

  // ─── SSE — one EventSource per active source. We multiplex all incoming
  //         lines into a single ring buffer for the unified tail view. ───
  React.useEffect(() => {
    if (paused || active.size === 0) return;

    const conns = [];
    for (const sid of active) {
      const src = sourceMap.get(sid);
      if (!src) continue;
      const url = logsApi.streamUrl(src.kind, src.ref, { tail: 500, follow: true });
      const es  = new EventSource(url);

      const push = (stream, text) => {
        if (text == null || text === '') return;
        const next = linesRef.current.slice(-(MAX_LINES - 1));
        next.push({
          stream,
          text,
          ts: Date.now(),
          sourceId: sid,
          level: classifyLevel(text),
        });
        linesRef.current = next;
        setLinesTick((t) => t + 1);
      };
      es.addEventListener('stdout', (e) => { try { push('stdout', JSON.parse(e.data)); } catch {} });
      es.addEventListener('stderr', (e) => { try { push('stderr', JSON.parse(e.data)); } catch {} });
      es.addEventListener('end', () => es.close());
      conns.push(es);
    }
    return () => { for (const es of conns) try { es.close(); } catch {} };
  }, [active, paused, sourceMap]);

  // Reset the buffer whenever the active source set changes — otherwise the
  // tail would mix lines from the previous selection.
  React.useEffect(() => { linesRef.current = []; setLinesTick((t) => t + 1); }, [active]);

  // ─── filtering ─────────────────────────────────────────────────────────
  const filtered = React.useMemo(() => {
    let re = null;
    if (filter) {
      try { re = new RegExp(filter, 'i'); } catch { /* invalid regex, ignore */ }
    }
    return linesRef.current.filter((l) => {
      if (!activeLevels.has(l.level || 'info')) {
        // unclassified lines fall under "info" so they show with the info level toggled on
        if (l.level !== null || !activeLevels.has('info')) return false;
      }
      if (re && showOnlyMatches && !re.test(l.text)) return false;
      return true;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesTick, filter, activeLevels, showOnlyMatches]);

  // ─── follow-tail behaviour ─────────────────────────────────────────────
  React.useEffect(() => {
    if (!follow || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [filtered.length, follow]);

  // ─── helpers wired to UI ───────────────────────────────────────────────
  const toggleSource = (id) => {
    setActive((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setActiveViewId(null);   // any edit invalidates the "active view" marker
  };

  const applyView = (v) => {
    setActive(new Set(v.sources.map((s) => (typeof s === 'string' ? s : s.id))));
    setFilter(v.filter || '');
    setActiveLevels(new Set(v.levels?.length ? v.levels : ['error','warn','info','debug']));
    setActiveViewId(v.id);
    toast.message(`view loaded: ${v.name}`);
  };

  const saveView = async () => {
    if (!saveName.trim()) return;
    try {
      const v = await logsApi.createView({
        name: saveName.trim(),
        sources: [...active],
        filter,
        levels: [...activeLevels],
      });
      setViews((cur) => [v, ...cur]);
      setActiveViewId(v.id);
      setSaveOpen(false); setSaveName('');
      toast.success(`saved view: ${v.name}`);
    } catch (e) { toast.error(e.message); }
  };

  const deleteView = async (v) => {
    if (!confirm(`delete view "${v.name}"?`)) return;
    try {
      await logsApi.deleteView(v.id);
      setViews((cur) => cur.filter((x) => x.id !== v.id));
      if (activeViewId === v.id) setActiveViewId(null);
      toast.success(`removed ${v.name}`);
    } catch (e) { toast.error(e.message); }
  };

  const startCustomCmd = () => {
    const cmd = customCmd.trim();
    if (!cmd) return;
    // Add the command to the sources list (in-memory only) and activate it.
    const id = `cmd:${cmd}`;
    setSources((cur) => cur.some((s) => s.id === id) ? cur :
      [{ id, kind: 'cmd', ref: cmd, label: cmd, sub: 'bash -lc' }, ...cur]);
    setActive((cur) => new Set([...cur, id]));
    setCustomCmd(''); setCustomCmdOpen(false);
  };

  const clearLines = () => { linesRef.current = []; setLinesTick((t) => t + 1); };

  // Search bar (different from the regex filter — search jumps in the buffer)
  const searchHits = React.useMemo(() => {
    if (!searchQ) return null;
    try {
      const re = new RegExp(searchQ, 'i');
      return filtered.reduce((n, l) => (re.test(l.text) ? n + 1 : n), 0);
    } catch { return 0; }
  }, [filtered, searchQ]);

  // ─── render ────────────────────────────────────────────────────────────
  const groups = React.useMemo(() => {
    const out = { docker: [], systemd: [], file: [], cmd: [] };
    for (const s of sources) {
      const matchesSearch = !searchQ || s.label.toLowerCase().includes(searchQ.toLowerCase());
      if (matchesSearch) out[s.kind]?.push(s);
    }
    return out;
  }, [sources, searchQ]);

  return (
    <div className="flex flex-col h-[calc(100vh-94px)] gap-3">
      <header className="flex items-start gap-3 border-b border-border pb-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl border border-border bg-surface text-text-bright">
          <ScrollText size={18} strokeWidth={1.6} />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-mono text-lg text-text-bright tracking-tight">logs</h1>
          <p className="mt-0.5 text-[12.5px] text-text-dim">
            unified live tail · docker · systemd · files · custom commands. regex filter, level highlight, save views.
          </p>
        </div>
      </header>

      {/* Saved views row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-text-faint mr-1">views</span>
        {views.length === 0 && (
          <span className="font-mono text-[10.5px] text-text-dimmer">none — configure sources + filter, then save</span>
        )}
        {views.map((v) => (
          <div key={v.id} className="inline-flex items-stretch rounded-md border border-border bg-surface overflow-hidden">
            <button
              onClick={() => applyView(v)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[11px] transition-colors',
                activeViewId === v.id
                  ? 'bg-info/10 text-info shadow-[inset_0_0_0_1px_rgba(127,184,255,0.3)]'
                  : 'text-text-dim hover:text-text hover:bg-surface-2',
              )}
              title={`${v.sources.length} sources${v.filter ? ` · /${v.filter}/` : ''}`}
            >
              <Star size={10} strokeWidth={1.7} />
              {v.name}
              <span className="text-text-dimmer">{v.sources.length}</span>
            </button>
            <button
              onClick={() => deleteView(v)}
              className="grid place-items-center px-1.5 border-l border-border text-text-dimmer hover:text-down hover:bg-down/5 transition-colors"
              title="remove view"
            >
              <X size={11} />
            </button>
          </div>
        ))}
        {active.size > 0 && (
          <button
            onClick={() => setSaveOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-info/30 bg-info/5 text-info hover:bg-info/10 px-2.5 py-1 font-mono text-[11px] transition-colors ml-1"
          >
            <Save size={11} /> save view
          </button>
        )}
      </div>

      {/* Main: sources rail + viewer */}
      <div className="flex-1 min-h-0 flex gap-3">
        {/* sources rail */}
        <aside className="w-64 shrink-0 flex flex-col rounded-xl border border-border bg-surface/30 min-h-0">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-dimmer pointer-events-none" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="search sources…"
                className="w-full pl-7 pr-2 py-1.5 rounded-md border border-border bg-bg font-mono text-[11px] text-text placeholder:text-text-dimmer outline-none focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all"
              />
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-2">
            {sourcesErr && (
              <div className="rounded-md border border-down/25 bg-down/5 px-2 py-1.5 font-mono text-[10.5px] text-[#ffb4b4] mb-2">
                {sourcesErr}
              </div>
            )}
            {(['docker', 'systemd', 'file', 'cmd']).map((kind) => {
              const list = groups[kind] || [];
              if (list.length === 0 && kind !== 'cmd') return null;
              const Icon = KIND_ICON[kind];
              return (
                <SourceGroup key={kind} kind={kind} icon={Icon} list={list} active={active} onToggle={toggleSource} />
              );
            })}
            <button
              onClick={() => setCustomCmdOpen(true)}
              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-dashed border-border bg-bg/40 hover:border-border-strong hover:bg-bg px-2.5 py-1.5 font-mono text-[10.5px] text-text-dim hover:text-text transition-colors"
            >
              <Plus size={11} /> custom command…
            </button>
            <button
              onClick={refreshSources}
              className="mt-1 w-full inline-flex items-center justify-center gap-1.5 rounded-md text-text-dimmer hover:text-text font-mono text-[10px] py-1"
            >
              <RefreshCw size={10} /> rescan
            </button>
          </div>
          <div className="px-3 py-1.5 border-t border-border font-mono text-[10px] text-text-dimmer flex justify-between">
            <span>{active.size} active</span>
            <span>{sources.length} total</span>
          </div>
        </aside>

        {/* viewer */}
        <section className="flex-1 min-w-0 flex flex-col rounded-xl border border-border bg-surface/30 min-h-0">
          {/* toolbar */}
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-dimmer pointer-events-none" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="regex filter — e.g. error|fail|timeout"
                className="w-full pl-8 pr-3 py-1.5 rounded-md border border-border bg-surface font-mono text-[12px] text-text placeholder:text-text-dimmer outline-none focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all"
              />
            </div>
            <button
              onClick={() => setShowOnlyMatches((v) => !v)}
              title="show only lines that match the regex (otherwise just highlight matches)"
              className={cn(
                'rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors',
                showOnlyMatches
                  ? 'border-info/40 bg-info/10 text-info'
                  : 'border-border bg-surface text-text-dim hover:text-text',
              )}
            >
              only matches
            </button>
            {LEVELS.map((lv) => (
              <button
                key={lv.id}
                onClick={() => setActiveLevels((cur) => {
                  const next = new Set(cur);
                  if (next.has(lv.id)) next.delete(lv.id); else next.add(lv.id);
                  return next;
                })}
                className={cn(
                  'rounded-md border px-2 py-1 font-mono text-[10.5px] transition-colors',
                  activeLevels.has(lv.id)
                    ? 'border-border-strong bg-surface-2 text-text'
                    : 'border-border bg-surface text-text-dimmer hover:text-text-dim',
                )}
              >
                <span className={cn('mr-1', lv.cls)}>●</span>{lv.label}
              </button>
            ))}
            <button
              onClick={() => setFollow((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors',
                follow
                  ? 'border-up/40 bg-up/10 text-up'
                  : 'border-border bg-surface text-text-dim hover:text-text',
              )}
              title={follow ? 'auto-scroll on new lines' : 'paused at current scroll position'}
            >
              <ChevronDown size={11} className={cn(follow && 'animate-bounce')} />
              {follow ? 'follow' : 'paused'}
            </button>
            <button
              onClick={() => setPaused((v) => !v)}
              className={cn(
                'rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors',
                paused
                  ? 'border-warn/40 bg-warn/10 text-warn'
                  : 'border-border bg-surface text-text-dim hover:text-text',
              )}
              title={paused ? 'resume streaming' : 'pause new incoming lines'}
            >
              {paused ? 'paused' : 'live'}
            </button>
            <button
              onClick={clearLines}
              className="rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-dim hover:text-text hover:border-border-strong transition-colors"
            >
              clear
            </button>
          </div>

          {/* lines */}
          <div
            ref={scrollRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
              if (!atBottom && follow) setFollow(false);
            }}
            className="flex-1 min-h-0 overflow-y-auto font-mono text-[11.5px] leading-[1.55] bg-bg"
          >
            {active.size === 0 ? (
              <EmptyState
                variant="dashed"
                title="pick a source on the left"
                description="docker containers, systemd units, log files, or paste any shell command"
                className="m-6"
              />
            ) : filtered.length === 0 ? (
              <div className="p-6 text-center text-text-dimmer font-mono text-[12px]">
                {linesRef.current.length === 0
                  ? paused ? 'paused' : 'waiting for output…'
                  : 'filter excluded everything'}
              </div>
            ) : (
              <LinesView lines={filtered} sourceMap={sourceMap} filter={filter} />
            )}
          </div>

          <div className="px-3 py-1.5 border-t border-border font-mono text-[10px] text-text-dimmer flex items-center gap-3">
            <span>{filtered.length.toLocaleString()} lines{linesRef.current.length !== filtered.length && ` (of ${linesRef.current.length.toLocaleString()})`}</span>
            {linesRef.current.length >= MAX_LINES && <span className="text-warn">buffer cap reached — older lines dropped</span>}
            <span className="ml-auto">{active.size} stream{active.size === 1 ? '' : 's'}</span>
          </div>
        </section>
      </div>

      {/* save-view dialog */}
      <PromptDialog
        open={saveOpen}
        title="save this view"
        description={`${active.size} source${active.size === 1 ? '' : 's'}${filter ? ` · filter /${filter}/` : ''}`}
        placeholder="e.g. plex errors"
        value={saveName}
        onChange={setSaveName}
        confirmLabel="save"
        onClose={() => setSaveOpen(false)}
        onConfirm={saveView}
      />

      {/* custom command dialog */}
      <PromptDialog
        open={customCmdOpen}
        title="custom log command"
        description="any bash command — its stdout/stderr will be tailed into the unified view. example: `tail -F /var/log/foo`"
        placeholder="dmesg -wH"
        value={customCmd}
        onChange={setCustomCmd}
        confirmLabel="add"
        onClose={() => setCustomCmdOpen(false)}
        onConfirm={startCustomCmd}
      />
    </div>
  );
}

// ─── source group in the rail ────────────────────────────────────────────
function SourceGroup({ kind, icon: Icon, list, active, onToggle }) {
  const [open, setOpen] = React.useState(true);
  return (
    <div className="mb-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-1.5 px-1.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.2em] text-text-faint hover:text-text-dim"
      >
        <Icon size={10} />
        <span>{kind}</span>
        <span className="text-text-faint ml-auto">{list.length}</span>
      </button>
      {open && list.map((s) => {
        const isActive = active.has(s.id);
        return (
          <button
            key={s.id}
            onClick={() => onToggle(s.id)}
            className={cn(
              'w-full text-left rounded-md px-2 py-1 font-mono transition-colors',
              isActive
                ? 'bg-info/10 text-text-bright shadow-[inset_0_0_0_1px_rgba(127,184,255,0.3)]'
                : 'text-text-dim hover:text-text hover:bg-surface-2',
            )}
            title={s.sub || s.id}
          >
            <div className="text-[11.5px] leading-[1.2] truncate flex items-center gap-1.5">
              <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', isActive ? 'bg-up' : 'bg-border-strong')} />
              {s.label}
            </div>
            {s.sub && (
              <div className="text-[9.5px] text-text-dimmer leading-[1.2] truncate ml-3">{s.sub}</div>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─── lines view — virtualised would be nice but 4k cap is fine for now ───
function LinesView({ lines, sourceMap, filter }) {
  let re = null;
  if (filter) {
    try { re = new RegExp(`(${filter})`, 'gi'); } catch {}
  }
  const showSourceLabel = sourceMap.size > 1 || true;   // always show source prefix when > 1 stream
  return (
    <div className="px-3 py-2">
      {lines.map((l, i) => {
        const src = sourceMap.get(l.sourceId);
        const lvl = LEVELS.find((x) => x.id === l.level);
        return (
          <div
            key={i}
            className={cn(
              'whitespace-pre-wrap break-all flex gap-2',
              l.stream === 'stderr' && !lvl && 'text-down',
              lvl?.cls,
            )}
          >
            {src && (
              <span className="text-text-faint shrink-0 w-[120px] truncate" title={src.id}>
                {src.label.slice(0, 14)}
              </span>
            )}
            <span className="flex-1 min-w-0">
              {re ? renderHighlighted(l.text, re) : l.text}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function renderHighlighted(text, re) {
  const parts = [];
  let last = 0;
  re.lastIndex = 0;
  let m;
  let key = 0;
  while ((m = re.exec(text)) != null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<mark key={key++} className="bg-info/30 text-text-bright rounded px-0.5">{m[0]}</mark>);
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

// ─── prompt dialog — controlled value so callers manage their own state ──
function PromptDialog({ open, title, description, placeholder, value, onChange, confirmLabel = 'ok', onClose, onConfirm }) {
  if (!open) return null;
  const submit = () => { if (value?.trim()) onConfirm?.(); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-[92vw] max-w-md rounded-xl border border-border bg-surface p-5"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') onClose?.(); }}
      >
        <h2 className="font-mono text-base text-text-bright tracking-tight">{title}</h2>
        {description && <p className="mt-1 text-sm text-text-dim">{description}</p>}
        <input
          autoFocus
          value={value || ''}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
          className="mt-4 w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-sm text-text placeholder:text-text-dimmer outline-none focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all"
        />
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text hover:border-border-strong">cancel</button>
          <button onClick={submit} disabled={!value?.trim()} className="rounded-md border border-info/40 bg-info/10 px-3.5 py-1.5 font-mono text-[12px] text-info hover:bg-info/20 disabled:opacity-50">{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
