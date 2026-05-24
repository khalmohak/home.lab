import React from 'react';
import { toast } from 'sonner';
import {
  Cpu, RefreshCw, Search, Boxes, Network, Activity, X,
  AlertTriangle, Zap, FileText, Layers,
} from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import { processesApi } from '../services/index.js';
import { Sheet, EmptyState, ConfirmDialog } from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

// ─── helpers ──────────────────────────────────────────────────────────────
function fmtBytes(bytes, fixed = 1) {
  if (bytes == null || isNaN(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(fixed)} ${units[i]}`;
}
function fmtAge(epochSec) {
  if (!epochSec) return '—';
  const dt = Math.max(0, Math.floor(Date.now() / 1000 - epochSec));
  if (dt < 60)    return `${dt}s`;
  if (dt < 3600)  return `${Math.floor(dt/60)}m`;
  if (dt < 86400) return `${Math.floor(dt/3600)}h`;
  return `${Math.floor(dt/86400)}d`;
}

// ─── page ─────────────────────────────────────────────────────────────────
export function ProcessesPage() {
  const [data, setData] = React.useState(null);
  const [err, setErr]   = React.useState(null);
  const [loading, setLoading] = React.useState(false);

  const [query, setQuery]     = React.useState('');
  const [openPid, setOpenPid] = React.useState(null);
  const [confirm, setConfirm] = React.useState(null);   // { pid, name, sig }
  const inputRef = React.useRef(null);

  const fetchOnce = React.useCallback(async () => {
    setLoading(true);
    try {
      const d = await processesApi.list();
      setData(d); setErr(null);
    } catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  }, []);

  React.useEffect(() => {
    fetchOnce();
    const id = setInterval(fetchOnce, 5000);
    return () => clearInterval(id);
  }, [fetchOnce]);

  // ⌘K / Ctrl+K focuses the search.
  React.useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const procs = data?.procs || [];

  // Filter: query matches any of name/user/container/pid/port. A pure-number
  // query matches both pid and ports — almost always what the user wants
  // when they ask "what's on port 5432?".
  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return procs;
    const asNum = /^\d+$/.test(q) ? Number(q) : null;
    return procs.filter((p) => {
      if (asNum != null) {
        if (p.pid === asNum) return true;
        if (p.ports.some((x) => x.port === asNum)) return true;
      }
      if (p.name?.toLowerCase().includes(q)) return true;
      if (p.user?.toLowerCase().includes(q)) return true;
      if (p.container?.name?.toLowerCase().includes(q)) return true;
      if (p.ports.some((x) => String(x.port).includes(q))) return true;
      return false;
    });
  }, [procs, query]);

  // Sort: listeners first when the query looks like a port, otherwise just
  // by CPU desc — the simple, top-style ordering people expect.
  const sorted = React.useMemo(() => {
    const isPort = /^\d+$/.test(query.trim());
    return [...filtered].sort((a, b) => {
      if (isPort) {
        const ap = a.ports.length > 0 ? 1 : 0;
        const bp = b.ports.length > 0 ? 1 : 0;
        if (ap !== bp) return bp - ap;
      }
      return b.cpu - a.cpu;
    });
  }, [filtered, query]);

  const listenerCount = data?.summary?.listeners ?? 0;

  return (
    <div className="flex flex-col gap-5 max-w-[1100px]">
      <header className="flex items-start gap-3 border-b border-border pb-4">
        <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
          <Cpu size={20} strokeWidth={1.6} />
        </div>
        <div className="min-w-0">
          <h1 className="font-mono text-xl text-text-bright tracking-tight">processes</h1>
          <p className="mt-1 text-sm text-text-dim">
            search any process by <span className="text-text">port</span>,{' '}
            <span className="text-text">pid</span>,{' '}
            <span className="text-text">name</span>, or{' '}
            <span className="text-text">container</span> — and kill it.
          </p>
        </div>
        <button onClick={fetchOnce} disabled={loading} className="action-pill ml-auto" title="refresh">
          <RefreshCw size={11} className={cn(loading && 'animate-spin')} />
          refresh
        </button>
      </header>

      {err && (
        <div className="rounded-lg border border-down/25 bg-down/5 px-3.5 py-2.5 font-mono text-xs text-[#ffb4b4]">
          {err}
        </div>
      )}

      {/* The one big search box — port-first. */}
      <div className="relative">
        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-text-dimmer pointer-events-none" />
        <input
          ref={inputRef}
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="port 5432 · pid 1420 · postgres · nginx-proxy …"
          className={cn(
            'w-full pl-11 pr-24 py-3.5 rounded-xl border border-border bg-surface',
            'font-mono text-[14px] text-text placeholder:text-text-dimmer outline-none',
            'focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.1)] transition-all',
          )}
        />
        <kbd className="absolute right-4 top-1/2 -translate-y-1/2 font-mono text-[10px] text-text-dimmer border border-border bg-bg rounded px-1.5 py-0.5">
          ⌘K
        </kbd>
      </div>

      {/* Tiny status line — no big strip. */}
      <div className="flex items-center gap-4 font-mono text-[11px] text-text-dim -mt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className={cn(
            'relative flex h-1.5 w-1.5',
            !loading && 'after:absolute after:inset-0 after:rounded-full after:bg-up after:animate-ping after:opacity-50',
          )}>
            <span className="relative h-1.5 w-1.5 rounded-full bg-up" />
          </span>
          {procs.length} processes
        </span>
        <span className="text-text-faint">·</span>
        <span className="inline-flex items-center gap-1.5">
          <Network size={11} className="text-text-dimmer" />
          {listenerCount} listening
        </span>
        {query && (
          <>
            <span className="text-text-faint">·</span>
            <span>{sorted.length} match{sorted.length === 1 ? '' : 'es'}</span>
          </>
        )}
        <span className="ml-auto text-text-dimmer">refresh ~5s</span>
      </div>

      {/* Results */}
      <div className="rounded-xl border border-border bg-surface/30 overflow-hidden">
        <div className="grid grid-cols-[70px_minmax(0,1.4fr)_minmax(0,1fr)_90px_90px_100px] gap-3 px-4 py-2.5 border-b border-border bg-surface font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer">
          <span className="text-right">pid</span>
          <span>process</span>
          <span>ports</span>
          <span>user</span>
          <span className="text-right">cpu / rss</span>
          <span className="text-right">action</span>
        </div>

        <div className="max-h-[calc(100vh-340px)] overflow-y-auto">
          {sorted.length === 0 && !loading ? (
            <EmptyState
              variant="inline"
              title={query ? `nothing matches "${query}"` : 'no processes'}
            />
          ) : sorted.map((p) => (
            <Row
              key={p.pid}
              p={p}
              highlightPort={/^\d+$/.test(query.trim()) ? Number(query.trim()) : null}
              onOpen={() => setOpenPid(p.pid)}
              onKill={(sig) => setConfirm({ pid: p.pid, name: p.name, sig })}
            />
          ))}
        </div>
      </div>

      <ProcessDrawer
        open={openPid != null}
        pid={openPid}
        onClose={() => setOpenPid(null)}
        onAfterSignal={fetchOnce}
      />

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => { if (!o) setConfirm(null); }}
        title={confirm ? `${confirm.sig} → ${confirm.name} (pid ${confirm.pid})?` : ''}
        description={confirm?.sig === 'SIGKILL'
          ? 'SIGKILL cannot be caught — the process dies immediately and may leave inconsistent state behind.'
          : 'sends a graceful terminate signal. the process may catch it and exit cleanly.'}
        confirmLabel={confirm?.sig === 'SIGKILL' ? 'force kill' : 'terminate'}
        variant={confirm?.sig === 'SIGKILL' ? 'danger' : 'warn'}
        onConfirm={async () => {
          try {
            await processesApi.signal(confirm.pid, confirm.sig);
            toast.success(`${confirm.sig} → pid ${confirm.pid}`);
            fetchOnce();
          } catch (e) { toast.error(e.message); }
        }}
      />
    </div>
  );
}

// ─── one row ──────────────────────────────────────────────────────────────
function Row({ p, highlightPort, onOpen, onKill }) {
  return (
    <div
      className="group grid grid-cols-[70px_minmax(0,1.4fr)_minmax(0,1fr)_90px_90px_100px] gap-3 px-4 py-2.5 border-b border-border/40 last:border-0 font-mono text-[12px] hover:bg-surface-2/60 transition-colors"
    >
      <button
        onClick={onOpen}
        className="text-right tabular-nums text-text-dimmer hover:text-text transition-colors"
      >
        {p.pid}
      </button>

      <button onClick={onOpen} className="min-w-0 text-left flex items-center gap-2">
        <span className={cn(
          'truncate',
          p.cpu >= 20 ? 'text-text-bright' : 'text-text',
        )}>
          {p.name}
        </span>
        {p.container && (
          <span className="inline-flex items-center gap-1 rounded border border-info/25 bg-info/5 px-1.5 py-[1px] text-[9.5px] text-info shrink-0">
            <Boxes size={9} strokeWidth={2} />
            {p.container.name}
          </span>
        )}
      </button>

      <div className="min-w-0 flex flex-wrap gap-1 items-center">
        {p.ports.length === 0 ? (
          <span className="text-text-faint text-[10.5px]">—</span>
        ) : p.ports.map((port) => (
          <PortChip key={`${port.proto}-${port.port}`} port={port} highlight={highlightPort === port.port} />
        ))}
      </div>

      <span className="truncate text-text-dim">{p.user || '—'}</span>

      <span className="text-right tabular-nums whitespace-nowrap">
        <span className={cn(
          p.cpu >= 50 ? 'text-warn' : p.cpu >= 10 ? 'text-text-bright' : 'text-text-dim',
        )}>
          {p.cpu.toFixed(0)}%
        </span>
        <span className="text-text-dimmer ml-2">{fmtBytes(p.memRss, 0)}</span>
      </span>

      <div className="flex justify-end gap-1">
        <button
          onClick={() => onKill('SIGTERM')}
          title="send SIGTERM (15) — graceful terminate"
          className="rounded border border-border bg-surface text-text-dim hover:text-warn hover:border-warn/40 hover:bg-warn/5 px-2 py-1 text-[10.5px] transition-colors"
        >
          term
        </button>
        <button
          onClick={() => onKill('SIGKILL')}
          title="send SIGKILL (9) — force kill"
          className="rounded border border-border bg-surface text-text-dim hover:text-down hover:border-down/40 hover:bg-down/5 px-2 py-1 text-[10.5px] transition-colors"
        >
          kill
        </button>
      </div>
    </div>
  );
}

function PortChip({ port, highlight }) {
  return (
    <span
      title={`${port.proto} · ${port.host}:${port.port}`}
      className={cn(
        'inline-flex items-center gap-1 rounded px-1.5 py-[1px] font-mono text-[10.5px] tabular-nums border transition-colors',
        highlight
          ? 'border-info bg-info/15 text-info-bright text-info shadow-[0_0_0_2px_rgba(127,184,255,0.15)]'
          : 'border-border bg-bg text-text-bright',
      )}
    >
      <span className="text-text-dimmer text-[9.5px]">{port.proto}</span>
      {port.port}
    </span>
  );
}

// ─── per-process drawer (kept, but tucked away — click pid/name to open) ──
const STATE_LABEL = {
  R: 'running',
  S: 'sleeping',
  I: 'idle',
  D: 'iowait',
  T: 'stopped',
  Z: 'zombie',
  X: 'dead',
};

const KILL_SIGNALS = [
  { sig: 'SIGTERM', label: 'terminate',  hint: 'graceful (15)', tone: 'warn' },
  { sig: 'SIGINT',  label: 'interrupt',  hint: 'ctrl-c (2)' },
  { sig: 'SIGHUP',  label: 'reload',     hint: 'reload config (1)' },
  { sig: 'SIGUSR1', label: 'usr1',       hint: '(10)' },
  { sig: 'SIGUSR2', label: 'usr2',       hint: '(12)' },
  { sig: 'SIGSTOP', label: 'stop',       hint: 'pause (17)' },
  { sig: 'SIGCONT', label: 'continue',   hint: 'resume (18)' },
  { sig: 'SIGKILL', label: 'force kill', hint: '(9)', tone: 'danger' },
];

function ProcessDrawer({ open, pid, onClose, onAfterSignal }) {
  const [detail, setDetail] = React.useState(null);
  const [err, setErr] = React.useState(null);
  const [tab, setTab] = React.useState('overview');
  const [confirmSig, setConfirmSig] = React.useState(null);

  React.useEffect(() => {
    if (!open || pid == null) return;
    setDetail(null); setErr(null); setTab('overview');
    processesApi.detail(pid).then(setDetail).catch((e) => setErr(e.message));
  }, [open, pid]);

  const sendSignal = async (sig) => {
    try {
      await processesApi.signal(pid, sig);
      toast.success(`${sig} → pid ${pid}`);
      if (sig === 'SIGKILL' || sig === 'SIGTERM') { onClose(); onAfterSignal?.(); }
    } catch (e) { toast.error(e.message); }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      header={
        <header className="flex items-center gap-3 px-6 py-4 border-b border-border">
          <div className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-surface text-text-bright">
            <Cpu size={17} strokeWidth={1.6} />
          </div>
          <div className="min-w-0 flex-1">
            <Dialog.Title asChild>
              <h2 className="font-mono text-base text-text-bright tracking-tight truncate">
                {detail?.name || `pid ${pid}`}
              </h2>
            </Dialog.Title>
            <Dialog.Description asChild>
              <p className="font-mono text-[11px] text-text-dim mt-0.5 truncate">
                pid {pid}{detail?.user ? ` · ${detail.user}` : ''}
                {detail?.container ? ` · ${detail.container.name}` : ''}
              </p>
            </Dialog.Description>
          </div>
          <Dialog.Close asChild>
            <button className="grid h-8 w-8 place-items-center rounded-md border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong transition-colors">
              <X size={14} />
            </button>
          </Dialog.Close>
        </header>
      }
    >
      {err && (
        <div className="m-4 rounded-lg border border-down/25 bg-down/5 px-3 py-2 font-mono text-[11px] text-[#ffb4b4]">
          {err}
        </div>
      )}
      <Tabs.Root value={tab} onValueChange={setTab} className="flex-1 flex flex-col min-h-0">
        <Tabs.List className="flex gap-1 px-5 border-b border-border">
          {[
            { id: 'overview', label: 'overview',    icon: Layers },
            { id: 'files',    label: 'open files',  icon: FileText },
            { id: 'net',      label: 'connections', icon: Network },
            { id: 'signal',   label: 'signal',      icon: Zap },
          ].map(({ id, label, icon: Icon }) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[12px] border-b-2 -mb-px transition-colors',
                'data-[state=active]:text-text-bright data-[state=active]:border-info',
                'data-[state=inactive]:text-text-dim data-[state=inactive]:border-transparent data-[state=inactive]:hover:text-text',
              )}
            >
              <Icon size={12} strokeWidth={1.7} /> {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="overview" className="flex-1 overflow-y-auto px-6 py-5 outline-none">
          <OverviewTab detail={detail} />
        </Tabs.Content>
        <Tabs.Content value="files" className="flex-1 overflow-y-auto px-6 py-5 outline-none">
          <FilesTab pid={pid} active={tab === 'files'} />
        </Tabs.Content>
        <Tabs.Content value="net" className="flex-1 overflow-y-auto px-6 py-5 outline-none">
          <ConnectionsTab pid={pid} active={tab === 'net'} />
        </Tabs.Content>
        <Tabs.Content value="signal" className="flex-1 overflow-y-auto px-6 py-5 outline-none">
          <SignalTab pid={pid} onSend={(sig) => setConfirmSig(sig)} />
        </Tabs.Content>
      </Tabs.Root>

      <ConfirmDialog
        open={!!confirmSig}
        onOpenChange={(o) => { if (!o) setConfirmSig(null); }}
        title={confirmSig ? `send ${confirmSig} to pid ${pid}?` : ''}
        description={confirmSig === 'SIGKILL'
          ? 'SIGKILL cannot be caught — the process dies immediately and may leave inconsistent state behind.'
          : 'the process may catch this signal and respond cooperatively.'}
        confirmLabel={confirmSig === 'SIGKILL' ? 'kill' : 'send'}
        variant={confirmSig === 'SIGKILL' ? 'danger' : 'warn'}
        onConfirm={async () => { await sendSignal(confirmSig); }}
      />
    </Sheet>
  );
}

function OverviewTab({ detail }) {
  if (!detail) return <EmptyState variant="dashed" title="loading…" />;
  const rows = [
    ['pid',         detail.pid],
    ['parent pid',  detail.ppid],
    ['name',        detail.name],
    ['state',       STATE_LABEL[detail.state] || detail.state],
    ['user',        detail.user],
    ['uid',         detail.uid],
    ['threads',     detail.threads],
    ['nice',        detail.nice],
    ['rss',         fmtBytes(detail.memRss)],
    ['virt',        fmtBytes(detail.memVsz)],
    ['started',     detail.startedSec ? `${new Date(detail.startedSec * 1000).toLocaleString()} (${fmtAge(detail.startedSec)})` : '—'],
    ['exe',         detail.exe],
    ['cwd',         detail.cwd],
    ['container',   detail.container ? `${detail.container.name} (${detail.container.image})` : null],
  ].filter(([, v]) => v != null && v !== '');
  return (
    <>
      <div className="rounded-lg border border-border bg-surface divide-y divide-border">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[120px_1fr] gap-3 px-3.5 py-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer">{k}</span>
            <span className="font-mono text-[12.5px] text-text break-all">{String(v)}</span>
          </div>
        ))}
      </div>

      {detail.cmdline && (
        <>
          <SectionTitle>command line</SectionTitle>
          <pre className="rounded-lg border border-border bg-bg p-3 font-mono text-[11px] text-text overflow-x-auto whitespace-pre-wrap">
            {detail.cmdline}
          </pre>
        </>
      )}

      {detail.cgroup?.length > 0 && (
        <>
          <SectionTitle>cgroup</SectionTitle>
          <pre className="rounded-lg border border-border bg-bg p-3 font-mono text-[10.5px] text-text-dim overflow-x-auto">
            {detail.cgroup.join('\n')}
          </pre>
        </>
      )}
    </>
  );
}

function FilesTab({ pid, active }) {
  const [resp, setResp] = React.useState(null);
  const [err, setErr] = React.useState(null);
  const [filter, setFilter] = React.useState('all');

  React.useEffect(() => {
    if (!active) return;
    setResp(null); setErr(null);
    processesApi.openFiles(pid).then(setResp).catch((e) => setErr(e.message));
  }, [pid, active]);

  if (err) return <div className="font-mono text-[12px] text-down">{err}</div>;
  if (!resp) return <EmptyState variant="dashed" title="reading /proc/{pid}/fd…" />;

  const rows = resp.entries || [];
  const kinds = ['all', ...new Set(rows.map((r) => r.kind))];
  const filtered = filter === 'all' ? rows : rows.filter((r) => r.kind === filter);

  return (
    <>
      {resp.unreadable > 0 && (
        <div className="mb-3 rounded-lg border border-warn/30 bg-warn/5 px-3 py-2 font-mono text-[11px] text-text leading-relaxed flex items-start gap-2">
          <AlertTriangle size={12} className="text-warn shrink-0 mt-0.5" />
          <span>
            <span className="text-text-bright">{resp.unreadable}</span> of <span className="text-text-bright">{resp.total}</span> file descriptors can't be dereferenced —
            the kernel restricts <code className="text-text">readlink</code> on <code className="text-text">/proc/&lt;pid&gt;/fd</code>.
          </span>
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {kinds.map((k) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={cn(
              'rounded-full border px-2.5 py-1 font-mono text-[10.5px] transition-colors',
              filter === k
                ? 'border-text bg-text text-bg'
                : 'border-border bg-surface text-text-dim hover:border-border-strong hover:text-text',
            )}
          >
            {k} · {k === 'all' ? rows.length : rows.filter((r) => r.kind === k).length}
          </button>
        ))}
      </div>
      <div className="rounded-lg border border-border bg-surface overflow-hidden">
        <div className="grid grid-cols-[50px_70px_minmax(0,1fr)_100px] gap-2 px-3 py-2 border-b border-border font-mono text-[9.5px] uppercase tracking-[0.16em] text-text-dimmer">
          <span className="text-right">fd</span>
          <span>kind</span>
          <span>target</span>
          <span className="text-right">size</span>
        </div>
        {filtered.map((r) => (
          <div key={r.fd} className="grid grid-cols-[50px_70px_minmax(0,1fr)_100px] gap-2 px-3 py-1.5 border-b border-border last:border-0 font-mono text-[11.5px]">
            <span className="text-right tabular-nums text-text-dimmer">{r.fd}</span>
            <span className="text-text-dim">{r.kind}</span>
            <span className="truncate text-text">{r.target}</span>
            <span className="text-right tabular-nums text-text-dim">{r.size != null ? fmtBytes(r.size, 0) : '—'}</span>
          </div>
        ))}
        {filtered.length === 0 && <EmptyState variant="inline" title="no files in this category" />}
      </div>
    </>
  );
}

function ConnectionsTab({ pid, active }) {
  const [rows, setRows] = React.useState(null);
  const [err, setErr] = React.useState(null);

  React.useEffect(() => {
    if (!active) return;
    setRows(null); setErr(null);
    processesApi.connections(pid).then((r) => setRows(r.entries)).catch((e) => setErr(e.message));
  }, [pid, active]);

  if (err) return <div className="font-mono text-[12px] text-down">{err}</div>;
  if (!rows) return <EmptyState variant="dashed" title="reading /proc/{pid}/net/*…" />;
  if (rows.length === 0) return <EmptyState variant="dashed" title="no open sockets" />;

  return (
    <div className="rounded-lg border border-border bg-surface overflow-hidden">
      <div className="grid grid-cols-[60px_minmax(0,1fr)_minmax(0,1fr)_110px] gap-2 px-3 py-2 border-b border-border font-mono text-[9.5px] uppercase tracking-[0.16em] text-text-dimmer">
        <span>proto</span>
        <span>local</span>
        <span>remote</span>
        <span>state</span>
      </div>
      {rows.map((c, i) => (
        <div key={i} className="grid grid-cols-[60px_minmax(0,1fr)_minmax(0,1fr)_110px] gap-2 px-3 py-1.5 border-b border-border last:border-0 font-mono text-[11.5px]">
          <span className="text-text-dim">{c.proto}</span>
          <span className="text-text truncate">{c.local.host}:{c.local.port}</span>
          <span className="text-text-dim truncate">
            {c.remote.port === 0 ? <span className="text-text-faint">—</span> : `${c.remote.host}:${c.remote.port}`}
          </span>
          <span className={cn(
            c.state === 'ESTABLISHED' ? 'text-up' :
            c.state === 'LISTEN'      ? 'text-info' :
            c.state === 'TIME_WAIT'   ? 'text-text-dimmer' :
                                        'text-text-dim',
          )}>
            {c.state}
          </span>
        </div>
      ))}
    </div>
  );
}

function SignalTab({ pid, onSend }) {
  return (
    <>
      <div className="rounded-lg border border-warn/30 bg-warn/5 px-3.5 py-2.5 mb-4 flex items-start gap-2.5">
        <AlertTriangle size={14} className="text-warn shrink-0 mt-0.5" />
        <p className="font-mono text-[11.5px] text-text leading-relaxed">
          signals are delivered directly to host pid <span className="text-text-bright">{pid}</span>.
          most processes handle <span className="text-text-bright">SIGTERM</span> gracefully — use{' '}
          <span className="text-down">SIGKILL</span> only when nothing else works.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {KILL_SIGNALS.map(({ sig, label, tone, hint }) => (
          <button
            key={sig}
            onClick={() => onSend(sig)}
            className={cn(
              'flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors',
              tone === 'danger' ? 'border-down/40 bg-down/5 text-down hover:bg-down/10' :
              tone === 'warn'   ? 'border-warn/40 bg-warn/5 text-warn hover:bg-warn/10' :
                                  'border-border bg-surface text-text hover:bg-surface-2 hover:border-border-strong',
            )}
          >
            <div>
              <div className="font-mono text-[12.5px] tracking-tight">{sig}</div>
              <div className="font-mono text-[10.5px] text-text-dimmer mt-0.5">{label} · {hint}</div>
            </div>
            <Zap size={14} className="opacity-60" />
          </button>
        ))}
      </div>
    </>
  );
}

function SectionTitle({ children }) {
  return (
    <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim flex items-center gap-3 mt-6 mb-3 first:mt-2">
      <span className="text-text-faint">//</span>
      <span>{children}</span>
      <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
    </div>
  );
}
