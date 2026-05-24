import React from 'react';
import {
  HardDrive, Folder, File as FileIcon, Link2, ChevronRight, RefreshCw,
} from 'lucide-react';
import { useSystem } from '../../api.jsx';
import { systemApi } from '../../services/index.js';
import { EmptyState } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

function fmtBytes(bytes, fixed = 1) {
  if (bytes == null || isNaN(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0; let v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(fixed)} ${units[i]}`;
}
function fmtNum(n) { return Number(n || 0).toLocaleString(); }
function tier(p) { return p >= 90 ? 'danger' : p >= 70 ? 'warn' : 'ok'; }

const DISK_BAR = {
  ok:     'bg-text-dim',
  warn:   'bg-warn shadow-[0_0_8px_rgba(245,185,66,0.35)]',
  danger: 'bg-down shadow-[0_0_8px_rgba(240,108,108,0.4)]',
};

export function DisksTab() {
  const [system] = useSystem();
  const disks = system?.disks || [];
  const [selected, setSelected] = React.useState(null);

  React.useEffect(() => {
    if (!selected && disks.length > 0) setSelected(disks[0].mount);
  }, [disks, selected]);

  const active = disks.find((d) => d.mount === selected) || disks[0] || null;

  if (!system) {
    return <EmptyState variant="dashed" title="loading system snapshot…" />;
  }

  return (
    <div className="flex flex-col lg:flex-row gap-4 h-full min-h-0">
      {/* Mount sidebar */}
      <aside className="lg:w-64 shrink-0 space-y-2 overflow-y-auto">
        {disks.map((d) => {
          const isActive = d.mount === selected;
          const t = tier(d.usePercent);
          return (
            <button
              key={d.mount}
              onClick={() => setSelected(d.mount)}
              className={cn(
                'w-full rounded-xl border bg-surface p-3 text-left transition-all',
                isActive ? 'border-info/60 bg-info/5 shadow-[0_0_0_1px_var(--color-info)/30]'
                         : 'border-border hover:border-border-strong hover:bg-surface-2',
              )}
            >
              <div className="flex items-center gap-2 mb-1">
                <HardDrive size={12} className={cn('shrink-0', isActive ? 'text-info' : 'text-text-dimmer')} />
                <span className="font-mono text-[13px] text-text-bright truncate">{d.mount}</span>
                {d.type && (
                  <span className="ml-auto text-[9.5px] text-text-dimmer font-mono uppercase tracking-wider">
                    {d.type}
                  </span>
                )}
              </div>
              <div className="h-1 rounded-[2px] border border-border bg-bg overflow-hidden mb-1.5">
                <div
                  className={cn('h-full transition-[width] duration-500', DISK_BAR[t])}
                  style={{ width: `${Math.min(100, d.usePercent)}%` }}
                />
              </div>
              <div className="flex justify-between font-mono text-[10.5px] tabular-nums">
                <span className={cn(
                  t === 'danger' ? 'text-down' : t === 'warn' ? 'text-warn' : 'text-text-dim',
                )}>
                  {d.usePercent.toFixed(1)}%
                </span>
                <span className="text-text-dimmer">
                  {fmtBytes(d.used, 1)} / {fmtBytes(d.size, 1)}
                </span>
              </div>
            </button>
          );
        })}
      </aside>

      {/* Active disk drill-in */}
      <div className="flex-1 min-w-0 min-h-0 rounded-xl border border-border bg-surface/30 flex flex-col">
        {active ? <DiskTree disk={active} /> : (
          <EmptyState variant="dashed" title="no disks found" />
        )}
      </div>
    </div>
  );
}

function DiskTree({ disk }) {
  const [path, setPath] = React.useState('/');
  const [data, setData] = React.useState(null);
  const [err, setErr]   = React.useState(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => { setPath('/'); }, [disk.mount]);

  const load = React.useCallback(async (p) => {
    setLoading(true); setErr(null);
    try {
      const d = await systemApi.diskDetail(disk.mount, p);
      setData(d);
    } catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  }, [disk.mount]);

  React.useEffect(() => { load(path); }, [load, path]);

  const entries = data?.entries || [];
  const max = entries.reduce((m, e) => Math.max(m, e.bytes || 0), 0);
  const segs = path === '/' ? [] : path.split('/').filter(Boolean);

  return (
    <>
      <header className="flex items-center gap-3 px-4 py-3 border-b border-border">
        <HardDrive size={14} className="text-text-bright shrink-0" strokeWidth={1.6} />
        <div className="min-w-0">
          <div className="font-mono text-[13px] text-text-bright truncate">
            disk {disk.mount} <span className="text-text-dim">· {disk.type}</span>
          </div>
          <div className="font-mono text-[10.5px] text-text-dimmer tabular-nums">
            {fmtBytes(disk.used)} of {fmtBytes(disk.size)} used · {disk.usePercent.toFixed(1)}% · {fmtBytes(disk.size - disk.used)} free
          </div>
        </div>
        <button
          onClick={() => load(path)}
          disabled={loading}
          className="action-pill ml-auto"
          title="rescan"
        >
          <RefreshCw size={11} className={cn(loading && 'animate-spin')} />
          {loading ? 'scanning…' : 'rescan'}
        </button>
      </header>

      <div className="px-4 py-3 border-b border-border flex flex-wrap items-center gap-1 font-mono text-[11px]">
        <Crumb label={disk.mount} onClick={() => setPath('/')} active={path === '/'} />
        {segs.map((part, i, arr) => {
          const target = '/' + arr.slice(0, i + 1).join('/');
          const isLast = i === arr.length - 1;
          return (
            <React.Fragment key={target}>
              <ChevronRight size={11} className="text-text-faint" />
              <Crumb label={part} onClick={() => setPath(target)} active={isLast} />
            </React.Fragment>
          );
        })}
        {data && (
          <span className="ml-auto text-text-dimmer">
            {entries.length} entries · {fmtBytes(data.totalBytes, 1)} scanned · {fmtNum(data.totalFiles)} files
            {data.truncated && <span className="text-warn ml-2">~ partial scan</span>}
          </span>
        )}
      </div>

      {err && (
        <div className="m-4 rounded-lg border border-down/25 bg-down/5 px-3 py-2 font-mono text-[11px] text-[#ffb4b4]">
          {err}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        {loading && !data ? (
          <EmptyState variant="dashed" title="walking the filesystem…" description="this can take a moment for big directories" className="m-4" />
        ) : entries.length === 0 ? (
          <EmptyState variant="dashed" title="empty" className="m-4" />
        ) : (
          <div>
            <div className="grid grid-cols-[24px_minmax(0,1fr)_80px_120px] gap-2 px-4 py-2 border-b border-border bg-surface font-mono text-[9.5px] uppercase tracking-[0.16em] text-text-dimmer sticky top-0 z-[1]">
              <span></span>
              <span>name</span>
              <span className="text-right">files</span>
              <span className="text-right">size</span>
            </div>
            {entries.map((e) => {
              const widthPct = max > 0 ? (e.bytes / max) * 100 : 0;
              const ICON = e.type === 'dir' ? Folder : e.type === 'link' ? Link2 : FileIcon;
              const canEnter = e.type === 'dir' && !e.skipped;
              return (
                <button
                  key={e.name}
                  onClick={() => canEnter && setPath(path === '/' ? `/${e.name}` : `${path}/${e.name}`)}
                  disabled={!canEnter}
                  className={cn(
                    'relative w-full text-left grid grid-cols-[24px_minmax(0,1fr)_80px_120px] gap-2 px-4 py-1.5 border-b border-border/40 last:border-0 font-mono text-[11.5px] transition-colors',
                    canEnter ? 'hover:bg-surface-2 cursor-pointer' : 'cursor-default',
                  )}
                >
                  <span
                    className="absolute inset-y-0 left-0 bg-info/5 pointer-events-none"
                    style={{ width: `${widthPct}%` }}
                  />
                  <ICON size={12} className={cn(
                    'relative',
                    e.type === 'dir' ? 'text-info' : e.type === 'link' ? 'text-text-dim' : 'text-text-dimmer',
                  )} strokeWidth={1.6} />
                  <span className="relative truncate">
                    <span className={cn(e.type === 'dir' ? 'text-text-bright' : 'text-text')}>
                      {e.name}
                    </span>
                    {e.skipped && <span className="text-text-faint ml-2">(pseudo-fs, skipped)</span>}
                    {e.truncated && <span className="text-warn ml-2">~</span>}
                  </span>
                  <span className="relative text-right tabular-nums text-text-dim">
                    {e.files ? fmtNum(e.files) : '—'}
                  </span>
                  <span className="relative text-right tabular-nums text-text-bright">
                    {fmtBytes(e.bytes, 1)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

function Crumb({ label, onClick, active }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'rounded px-1.5 py-0.5 transition-colors',
        active ? 'text-text-bright' : 'text-text-dim hover:text-text',
      )}
    >
      {label}
    </button>
  );
}
