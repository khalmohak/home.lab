import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Cpu, MemoryStick, HardDrive, Activity, Folder, File as FileIcon, Link2,
  ChevronRight, RefreshCw, X,
} from 'lucide-react';
import { Sheet, EmptyState } from './ui/index.js';
import { systemApi } from '../services/index.js';
import { cn } from '../lib/cn.js';

// ─── helpers ──────────────────────────────────────────────────────────────
function fmtBytes(bytes, fixed = 1) {
  if (bytes == null || isNaN(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0; let v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(fixed)} ${units[i]}`;
}
function fmtRate(bps) { return bps == null ? '—' : `${fmtBytes(bps, 1)}/s`; }
function fmtNum(n) { return Number(n || 0).toLocaleString(); }

function tier(p) { return p >= 90 ? 'danger' : p >= 70 ? 'warn' : 'ok'; }
const BAR_FILL = {
  ok:     'bg-gradient-to-r from-text-dim to-text-bright',
  warn:   'bg-gradient-to-r from-warn to-[#ffd27a] shadow-[0_0_10px_rgba(245,185,66,0.4)]',
  danger: 'bg-gradient-to-r from-down to-[#ff9b9b] shadow-[0_0_10px_rgba(240,108,108,0.45)]',
};

function Bar({ percent, className }) {
  return (
    <div className={cn('h-1.5 overflow-hidden rounded-[3px] border border-border bg-bg', className)}>
      <div
        className={cn('h-full transition-[width] duration-500', BAR_FILL[tier(percent)])}
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
    </div>
  );
}

function DrawerHeader({ icon: Icon, title, subtitle }) {
  return (
    <header className="flex items-center gap-3 px-6 py-4 border-b border-border">
      <div className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-surface text-text-bright">
        <Icon size={17} strokeWidth={1.6} />
      </div>
      <div className="min-w-0 flex-1">
        <Dialog.Title asChild>
          <h2 className="font-mono text-base text-text-bright tracking-tight truncate">{title}</h2>
        </Dialog.Title>
        {subtitle && (
          <Dialog.Description asChild>
            <p className="font-mono text-[11px] text-text-dim mt-0.5 truncate">{subtitle}</p>
          </Dialog.Description>
        )}
      </div>
      <Dialog.Close asChild>
        <button className="grid h-8 w-8 place-items-center rounded-md border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong transition-colors">
          <X size={14} />
        </button>
      </Dialog.Close>
    </header>
  );
}

function SectionTitle({ children, right }) {
  return (
    <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim flex items-center gap-3 mt-6 mb-3 first:mt-2">
      <span className="text-text-faint">//</span>
      <span>{children}</span>
      <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
      {right}
    </div>
  );
}

function StatPill({ label, value, value2, tone }) {
  const toneCls = {
    info: 'text-info border-info/30 bg-info/5',
    up:   'text-up border-up/30 bg-up/5',
    warn: 'text-warn border-warn/30 bg-warn/5',
    down: 'text-down border-down/30 bg-down/5',
  }[tone || 'default'] || 'text-text border-border bg-surface';
  return (
    <div className={cn('rounded-lg border px-3 py-2.5', toneCls)}>
      <div className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-text-dimmer">{label}</div>
      <div className="font-mono text-[15px] text-text-bright tabular-nums mt-1">{value}</div>
      {value2 && <div className="font-mono text-[10.5px] text-text-dim mt-0.5 tabular-nums">{value2}</div>}
    </div>
  );
}

// ─── CPU detail ───────────────────────────────────────────────────────────
function CpuBody({ system }) {
  const cpu = system.cpu;
  const procs = system.procs?.byCpu || [];
  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <StatPill label="load" value={`${cpu.load.toFixed(1)}%`} tone={cpu.load >= 70 ? 'warn' : 'info'} />
        <StatPill label="cores" value={`${cpu.activeCores}/${cpu.cores}`} value2="active" />
        <StatPill
          label="load avg"
          value={cpu.avgLoad != null ? cpu.avgLoad.toFixed(2) : '—'}
          value2="1m"
        />
        <StatPill
          label="temp"
          value={cpu.tempC != null ? `${cpu.tempC.toFixed(0)}°C` : '—'}
          tone={cpu.tempC >= 80 ? 'down' : cpu.tempC >= 65 ? 'warn' : 'up'}
        />
      </div>

      <SectionTitle right={
        <span className="font-mono text-[10px] text-text-dimmer normal-case tracking-[0.04em]">
          {cpu.activeCores} of {cpu.cores} under load
        </span>
      }>
        per-core
      </SectionTitle>
      <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
        {cpu.perCore.map((c) => (
          <div key={c.core} className="rounded-md border border-border bg-surface p-2">
            <div className="flex justify-between font-mono text-[10px] mb-1.5">
              <span className="text-text-dimmer">c{c.core}</span>
              <span className={cn(
                'tabular-nums',
                c.load >= 70 ? 'text-warn' : c.load >= 30 ? 'text-text-bright' : 'text-text-dim',
              )}>
                {c.load.toFixed(0)}
              </span>
            </div>
            <Bar percent={c.load} className="h-1" />
          </div>
        ))}
      </div>

      <SectionTitle right={
        <span className="font-mono text-[10px] text-text-dimmer normal-case tracking-[0.04em]">
          {system.procs?.running ?? 0} running / {system.procs?.all ?? 0} total
        </span>
      }>
        top by cpu
      </SectionTitle>
      <ProcsTable procs={procs} sortKey="cpu" />
    </div>
  );
}

// ─── RAM detail ───────────────────────────────────────────────────────────
function RamBody({ system }) {
  const m = system.mem;
  const swapPct = m.swapTotal > 0 ? (m.swapUsed / m.swapTotal) * 100 : 0;
  const procs = system.procs?.byMem || [];
  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <StatPill label="used"    value={fmtBytes(m.used)}    value2={`${m.percent.toFixed(1)}%`} tone={m.percent >= 80 ? 'warn' : 'info'} />
        <StatPill label="free"    value={fmtBytes(m.free)} />
        <StatPill label="cached"  value={fmtBytes(m.cached)} value2={`+ ${fmtBytes(m.buffers)} buf`} />
        <StatPill label="swap"    value={fmtBytes(m.swapUsed)}
          value2={`of ${fmtBytes(m.swapTotal)} (${swapPct.toFixed(0)}%)`}
          tone={swapPct >= 25 ? 'warn' : 'default'} />
      </div>

      <SectionTitle>composition</SectionTitle>
      <div className="rounded-lg border border-border bg-surface p-4">
        <div className="flex h-2 w-full overflow-hidden rounded-[2px] border border-border bg-bg">
          <div className="bg-gradient-to-r from-info to-[#a8caff]"
               style={{ width: `${(m.used / m.total) * 100}%` }} />
          <div className="bg-[#5d6470]"
               style={{ width: `${(m.cached / m.total) * 100}%` }} />
          <div className="bg-[#353a42]"
               style={{ width: `${(m.buffers / m.total) * 100}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 font-mono text-[11px] text-text-dim">
          <Legend dot="bg-info" label="used"    value={fmtBytes(m.used)} />
          <Legend dot="bg-[#5d6470]" label="cached"  value={fmtBytes(m.cached)} />
          <Legend dot="bg-[#353a42]" label="buffers" value={fmtBytes(m.buffers)} />
          <Legend dot="bg-bg border border-border" label="free" value={fmtBytes(m.free)} />
        </div>
      </div>

      <SectionTitle>top by memory</SectionTitle>
      <ProcsTable procs={procs} sortKey="mem" />
    </div>
  );
}

function Legend({ dot, label, value }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cn('h-2 w-2 rounded-[1px]', dot)} />
      <span className="text-text-dimmer">{label}</span>
      <span className="text-text tabular-nums">{value}</span>
    </span>
  );
}

function ProcsTable({ procs, sortKey }) {
  if (!procs.length) return <EmptyState variant="dashed" title="no process data" />;
  return (
    <div className="rounded-lg border border-border bg-surface overflow-hidden">
      <div className="grid grid-cols-[60px_1fr_80px_80px_100px] gap-2 px-3 py-2 border-b border-border font-mono text-[9.5px] uppercase tracking-[0.16em] text-text-dimmer">
        <span>pid</span>
        <span>process</span>
        <span>user</span>
        <span className={cn('text-right', sortKey === 'cpu' && 'text-text')}>cpu%</span>
        <span className={cn('text-right', sortKey === 'mem' && 'text-text')}>mem</span>
      </div>
      {procs.map((p) => (
        <div key={p.pid} className="grid grid-cols-[60px_1fr_80px_80px_100px] gap-2 px-3 py-1.5 border-b border-border last:border-0 font-mono text-[11.5px] hover:bg-surface-2 transition-colors">
          <span className="text-text-dimmer tabular-nums">{p.pid}</span>
          <span className="text-text truncate">{p.name}</span>
          <span className="text-text-dim truncate">{p.user || '—'}</span>
          <span className={cn('text-right tabular-nums', p.cpu >= 50 ? 'text-warn' : p.cpu >= 10 ? 'text-text-bright' : 'text-text-dim')}>
            {p.cpu.toFixed(1)}
          </span>
          <span className="text-right tabular-nums text-text-dim">{fmtBytes(p.memBytes, 0)}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Net detail ───────────────────────────────────────────────────────────
function NetBody({ system }) {
  const ifaces = system.net.ifaces || [];
  const totals = system.net;
  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <StatPill label="rx /s"    value={fmtRate(totals.rxPerSec)} tone="info" />
        <StatPill label="tx /s"    value={fmtRate(totals.txPerSec)} tone="info" />
        <StatPill label="total rx" value={fmtBytes(totals.rxBytes, 1)} />
        <StatPill label="total tx" value={fmtBytes(totals.txBytes, 1)} />
      </div>

      <SectionTitle right={
        <span className="font-mono text-[10px] text-text-dimmer normal-case tracking-[0.04em]">
          {ifaces.length} interface{ifaces.length === 1 ? '' : 's'}
        </span>
      }>
        interfaces
      </SectionTitle>
      {ifaces.length === 0 ? (
        <EmptyState variant="dashed" title="no interfaces" />
      ) : (
        <div className="rounded-lg border border-border bg-surface overflow-hidden">
          <div className="grid grid-cols-[120px_60px_1fr_1fr] gap-2 px-3 py-2 border-b border-border font-mono text-[9.5px] uppercase tracking-[0.16em] text-text-dimmer">
            <span>iface</span>
            <span>state</span>
            <span className="text-right">↓ rx</span>
            <span className="text-right">↑ tx</span>
          </div>
          {ifaces.map((i) => (
            <div key={i.iface} className="grid grid-cols-[120px_60px_1fr_1fr] gap-2 px-3 py-2 border-b border-border last:border-0 font-mono text-[11.5px]">
              <span className="text-text-bright truncate">{i.iface}</span>
              <span className={cn(
                i.operstate === 'up' ? 'text-up' : 'text-text-dimmer',
                'lowercase',
              )}>
                {i.operstate || '—'}
              </span>
              <span className="text-right tabular-nums">
                <span className="text-text">{fmtRate(i.rxSec)}</span>
                <span className="text-text-dimmer ml-2">{fmtBytes(i.rxBytes, 0)}</span>
              </span>
              <span className="text-right tabular-nums">
                <span className="text-text">{fmtRate(i.txSec)}</span>
                <span className="text-text-dimmer ml-2">{fmtBytes(i.txBytes, 0)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Disk detail (browsable directory tree with sizes) ────────────────────
function DiskBody({ system, mount }) {
  const disk = (system.disks || []).find((d) => d.mount === mount) || system.disks[0];
  const [path, setPath] = React.useState('/');
  const [data, setData] = React.useState(null);
  const [err, setErr] = React.useState(null);
  const [loading, setLoading] = React.useState(false);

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

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <StatPill label="used"    value={fmtBytes(disk.used)} value2={`${disk.usePercent.toFixed(1)}%`} tone={disk.usePercent >= 85 ? 'warn' : 'info'} />
        <StatPill label="free"    value={fmtBytes(disk.size - disk.used)} />
        <StatPill label="size"    value={fmtBytes(disk.size)} />
        <StatPill label="fstype"  value={disk.type || '—'} />
      </div>

      <SectionTitle right={
        <button
          onClick={() => load(path)}
          disabled={loading}
          className="inline-flex items-center gap-1 text-text-dim hover:text-text font-mono text-[10px] normal-case tracking-[0.04em]"
        >
          <RefreshCw size={10} className={cn(loading && 'animate-spin')} />
          {loading ? 'scanning…' : 'rescan'}
        </button>
      }>
        contents · {path}
      </SectionTitle>

      <div className="flex flex-wrap items-center gap-1 mb-3 font-mono text-[11px]">
        <Crumb label={disk.mount} onClick={() => setPath('/')} active={path === '/'} />
        {path !== '/' && path.split('/').filter(Boolean).map((part, i, arr) => {
          const target = '/' + arr.slice(0, i + 1).join('/');
          const isLast = i === arr.length - 1;
          return (
            <React.Fragment key={target}>
              <ChevronRight size={11} className="text-text-faint" />
              <Crumb label={part} onClick={() => setPath(target)} active={isLast} />
            </React.Fragment>
          );
        })}
      </div>

      {err && (
        <div className="mb-3 rounded-lg border border-down/25 bg-down/5 px-3 py-2 font-mono text-[11px] text-[#ffb4b4]">
          {err}
        </div>
      )}

      {loading && !data ? (
        <EmptyState variant="dashed" title="walking the filesystem…" description="this can take a moment for big directories" />
      ) : entries.length === 0 ? (
        <EmptyState variant="dashed" title="empty" />
      ) : (
        <div className="rounded-lg border border-border bg-surface overflow-hidden">
          <div className="grid grid-cols-[24px_1fr_80px_120px] gap-2 px-3 py-2 border-b border-border font-mono text-[9.5px] uppercase tracking-[0.16em] text-text-dimmer">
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
                  'relative w-full text-left grid grid-cols-[24px_1fr_80px_120px] gap-2 px-3 py-2 border-b border-border last:border-0 font-mono text-[11.5px] transition-colors',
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

      {data?.truncated && (
        <p className="mt-2 font-mono text-[10.5px] text-text-dimmer text-right">
          ~ partial — directories marked with ~ hit the scan budget.
        </p>
      )}
    </div>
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

// ─── public component ─────────────────────────────────────────────────────
const VIEW_CONFIG = {
  cpu:  { icon: Cpu,         label: 'cpu' },
  ram:  { icon: MemoryStick, label: 'memory' },
  net:  { icon: Activity,    label: 'network' },
  disk: { icon: HardDrive,   label: 'disk' },
};

export function SystemDetailDrawer({ open, view, system, onClose }) {
  if (!system || !view) return null;
  const cfg = VIEW_CONFIG[view.kind];
  if (!cfg) return null;

  const cpu = system.cpu;
  const m   = system.mem;
  const net = system.net;
  const disk = view.kind === 'disk'
    ? (system.disks.find((d) => d.mount === view.mount) || system.disks[0])
    : null;

  const subtitle = {
    cpu:  `${cpu.cores} cores · ${cpu.activeCores} active · load ${cpu.load.toFixed(1)}%`,
    ram:  `${fmtBytes(m.used)} of ${fmtBytes(m.total)} (${m.percent.toFixed(1)}%)`,
    net:  `↓ ${fmtRate(net.rxPerSec)}   ↑ ${fmtRate(net.txPerSec)}`,
    disk: disk ? `${fmtBytes(disk.used)} of ${fmtBytes(disk.size)} used (${disk.usePercent.toFixed(1)}%)` : '',
  }[view.kind];

  const title = view.kind === 'disk' ? `disk · ${disk?.mount}` : cfg.label;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      header={<DrawerHeader icon={cfg.icon} title={title} subtitle={subtitle} />}
    >
      {view.kind === 'cpu'  && <CpuBody system={system} />}
      {view.kind === 'ram'  && <RamBody system={system} />}
      {view.kind === 'net'  && <NetBody system={system} />}
      {view.kind === 'disk' && <DiskBody system={system} mount={view.mount} />}
    </Sheet>
  );
}
