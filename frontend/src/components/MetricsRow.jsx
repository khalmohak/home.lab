import React from 'react';
import {
  Cpu, MemoryStick, HardDrive, Activity, ChevronRight, Server,
  Clock, Layers, Thermometer,
} from 'lucide-react';
import { cn } from '../lib/cn.js';
import { SystemDetailDrawer } from './SystemDetailDrawer.jsx';

// ─── formatting helpers ───────────────────────────────────────────────────
function tier(pct) {
  if (pct >= 90) return 'danger';
  if (pct >= 70) return 'warn';
  return 'ok';
}

function fmtBytes(bytes, fixed = 1) {
  if (bytes == null || isNaN(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(fixed)} ${units[i]}`;
}

function fmtRate(bps) {
  if (bps == null) return '—';
  return `${fmtBytes(bps, 1)}/s`;
}

function fmtUptime(sec) {
  if (!sec || sec < 0) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

const TIER_BAR = {
  ok:     'bg-gradient-to-r from-text-dim to-text-bright',
  warn:   'bg-gradient-to-r from-warn to-[#ffd27a] shadow-[0_0_10px_rgba(245,185,66,0.35)]',
  danger: 'bg-gradient-to-r from-down to-[#ff9b9b] shadow-[0_0_10px_rgba(240,108,108,0.4)]',
};
const TIER_DOT = {
  ok:     'bg-up shadow-[0_0_8px_rgba(61,220,151,0.5)]',
  warn:   'bg-warn shadow-[0_0_8px_rgba(245,185,66,0.5)]',
  danger: 'bg-down shadow-[0_0_8px_rgba(240,108,108,0.5)]',
};

// ─── sparkline ring buffer (kept in-component via ref) ────────────────────
function useSparkBuffer(value, length = 24) {
  const ref = React.useRef([]);
  React.useEffect(() => {
    if (value == null) return;
    ref.current = [...ref.current.slice(-(length - 1)), value];
  }, [value, length]);
  return ref.current;
}

function Sparkline({ values, height = 22, accent = 'currentColor' }) {
  if (!values?.length) return <div style={{ height }} />;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const range = max - min || 1;
  const w = 100;
  const step = w / Math.max(1, values.length - 1);
  const points = values.map((v, i) => {
    const x = i * step;
    const y = height - ((v - min) / range) * height;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const area = `0,${height} ${points} ${w},${height}`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <polygon points={area} fill={accent} opacity="0.12" />
      <polyline points={points} fill="none" stroke={accent} strokeWidth="1.2" />
    </svg>
  );
}

// ─── primary metric tile ──────────────────────────────────────────────────
function MetricCard({
  icon: Icon, label, value, unit, percent, sub, accent, footer, onClick, sparkValues, sparkColor,
}) {
  const t = tier(percent);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative w-full text-left overflow-hidden rounded-xl border border-border surface-card px-4 py-4',
        'transition-all hover:border-border-strong hover:surface-card-hover hover:-translate-y-px',
        'focus:outline-none focus:border-info/60 focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)]',
      )}
    >
      <div className="absolute top-2 right-2.5 h-1.5 w-1.5 border-t border-r border-border-strong" />
      <ChevronRight
        size={12}
        className="absolute top-3 right-3 text-text-dimmer opacity-0 group-hover:opacity-100 transition-opacity"
      />

      <div className="mb-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-text-dimmer">
        {Icon && <Icon size={11} strokeWidth={1.6} />}
        {label}
        {accent && (
          <span className="ml-auto inline-flex items-center gap-1 text-text-dim normal-case tracking-[0.04em]">
            <span className={cn('h-1.5 w-1.5 rounded-full', TIER_DOT[t])} />
            <span className="text-[10px]">{accent}</span>
          </span>
        )}
      </div>

      <div className="mb-3 flex items-baseline gap-1.5 font-mono">
        <strong className="text-[26px] font-medium tracking-tight text-text-bright tabular-nums">
          {value}
        </strong>
        {unit && <span className="text-xs text-text-dim">{unit}</span>}
        {sparkValues && sparkValues.length > 1 && (
          <span className="ml-auto w-20 text-text-dim">
            <Sparkline values={sparkValues} accent={sparkColor || 'currentColor'} />
          </span>
        )}
      </div>

      <div className="h-1 overflow-hidden rounded-[3px] border border-border bg-bg">
        <div
          className={cn('h-full transition-[width] duration-500', TIER_BAR[t])}
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>

      {sub && (
        <div className="mt-2.5 font-mono text-[10.5px] tracking-[0.02em] text-text-dimmer">
          {sub}
        </div>
      )}

      {footer}
    </button>
  );
}

// ─── per-core mini grid that lives in the CPU card ────────────────────────
function CoreGrid({ perCore }) {
  if (!perCore?.length) return null;
  // cap at 32 bars in the card to keep the layout tidy
  const cores = perCore.slice(0, 32);
  return (
    <div className="mt-2.5 flex gap-[2px] h-3 items-end">
      {cores.map((c) => {
        const t = tier(c.load);
        const h = Math.max(8, Math.min(100, c.load));
        return (
          <span
            key={c.core}
            title={`core ${c.core} · ${c.load.toFixed(0)}%`}
            className={cn(
              'flex-1 rounded-[1px] transition-all',
              t === 'ok' ? 'bg-text-dim/60' : t === 'warn' ? 'bg-warn' : 'bg-down',
            )}
            style={{ height: `${h}%` }}
          />
        );
      })}
    </div>
  );
}

// ─── hero strip (host + uptime + load + heat) ─────────────────────────────
function HeroStrip({ system }) {
  const host = system.host;
  const cpu = system.cpu;
  return (
    <div className="mb-4 rounded-xl border border-border surface-card px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex items-center gap-3 min-w-0">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inset-0 rounded-full bg-up/40 animate-ping" />
          <span className="relative h-2.5 w-2.5 rounded-full bg-up shadow-[0_0_10px_rgba(61,220,151,0.6)]" />
        </span>
        <div className="min-w-0">
          <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-text-dimmer">host</div>
          <div className="font-mono text-base text-text-bright truncate">{host.hostname}</div>
        </div>
      </div>

      <HeroStat icon={Server} label="os" value={host.distro} value2={host.kernel} />
      <HeroStat icon={Clock} label="uptime" value={fmtUptime(host.uptimeSec)} />
      <HeroStat
        icon={Layers}
        label="load avg"
        value={Array.isArray(cpu.avgLoad) ? cpu.avgLoad.map((n) => n.toFixed(2)).join(' ') : (cpu.avgLoad?.toFixed?.(2) ?? '—')}
        value2={`${cpu.activeCores}/${cpu.cores} cores active`}
      />
      {cpu.tempC != null && (
        <HeroStat
          icon={Thermometer}
          label="cpu temp"
          value={`${cpu.tempC.toFixed(0)}°C`}
          tone={cpu.tempC >= 80 ? 'down' : cpu.tempC >= 65 ? 'warn' : 'up'}
        />
      )}
      <span className="ml-auto font-mono text-[10px] tracking-[0.18em] uppercase text-text-faint hidden md:inline">
        // {host.platform} · {host.arch}
      </span>
    </div>
  );
}

function HeroStat({ icon: Icon, label, value, value2, tone }) {
  const valCls = {
    up:   'text-up',
    warn: 'text-warn',
    down: 'text-down',
  }[tone] || 'text-text-bright';
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {Icon && <Icon size={13} className="text-text-dimmer shrink-0" strokeWidth={1.6} />}
      <div className="min-w-0">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.22em] text-text-dimmer">{label}</div>
        <div className={cn('font-mono text-[12.5px] tabular-nums truncate', valCls)}>
          {value}
          {value2 && <span className="text-text-dim ml-2">· {value2}</span>}
        </div>
      </div>
    </div>
  );
}

const DISK_BAR = {
  ok:     'bg-text-dim',
  warn:   'bg-warn shadow-[0_0_8px_rgba(245,185,66,0.35)]',
  danger: 'bg-down shadow-[0_0_8px_rgba(240,108,108,0.4)]',
};

// ─── main row ─────────────────────────────────────────────────────────────
export function MetricsRow({ system }) {
  const [view, setView] = React.useState(null);

  // sparkline history (client-side ring buffer)
  const cpuSpark = useSparkBuffer(system?.cpu?.load);
  const memSpark = useSparkBuffer(system?.mem?.percent);
  const netSpark = useSparkBuffer(
    system ? (system.net.rxPerSec + system.net.txPerSec) / 1024 : null,
  );

  if (!system) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-7">
        {['CPU', 'RAM', 'DISK', 'NET'].map(k => (
          <div key={k} className="relative overflow-hidden rounded-xl border border-border surface-card px-4 py-4">
            <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-text-dimmer">
              {k}
            </div>
            <div className="font-mono text-[26px] text-text-bright">—</div>
            <div className="mt-3 h-1 rounded-[3px] border border-border bg-bg" />
          </div>
        ))}
      </div>
    );
  }

  const rootDisk = system.disks.find(d => d.mount === '/') || system.disks[0];
  const totalNet = system.net.rxPerSec + system.net.txPerSec;
  const netStr = fmtRate(totalNet).split(' ');

  return (
    <>
      {system.host && <HeroStrip system={system} />}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        <MetricCard
          icon={Cpu}
          label="CPU"
          value={system.cpu.load.toFixed(0)}
          unit="%"
          percent={system.cpu.load}
          accent={`${system.cpu.activeCores}/${system.cpu.cores}`}
          sub={`${system.cpu.cores} cores${system.cpu.tempC ? ` · ${system.cpu.tempC.toFixed(0)}°C` : ''}`}
          footer={<CoreGrid perCore={system.cpu.perCore} />}
          sparkValues={cpuSpark}
          sparkColor="#7fb8ff"
          onClick={() => setView({ kind: 'cpu' })}
        />
        <MetricCard
          icon={MemoryStick}
          label="RAM"
          value={system.mem.percent.toFixed(0)}
          unit="%"
          percent={system.mem.percent}
          accent={fmtBytes(system.mem.total, 0)}
          sub={`${fmtBytes(system.mem.used, 1)} used · ${fmtBytes(system.mem.cached, 1)} cached`}
          sparkValues={memSpark}
          sparkColor="#7fb8ff"
          onClick={() => setView({ kind: 'ram' })}
        />
        <MetricCard
          icon={HardDrive}
          label={`Disk ${rootDisk?.mount || '/'}`}
          value={rootDisk ? rootDisk.usePercent.toFixed(0) : '—'}
          unit="%"
          percent={rootDisk?.usePercent || 0}
          accent={rootDisk?.type}
          sub={rootDisk ? `${fmtBytes(rootDisk.used)} of ${fmtBytes(rootDisk.size)}` : ''}
          onClick={() => rootDisk && setView({ kind: 'disk', mount: rootDisk.mount })}
        />
        <MetricCard
          icon={Activity}
          label="Net"
          value={netStr[0]}
          unit={netStr.slice(1).join(' ')}
          percent={Math.min(100, (totalNet / (10 * 1024 * 1024)) * 100)}
          accent={`${system.net.ifaces?.filter((i) => i.operstate === 'up').length || 0} up`}
          sub={`↓ ${fmtRate(system.net.rxPerSec)}  ·  ↑ ${fmtRate(system.net.txPerSec)}`}
          sparkValues={netSpark}
          sparkColor="#3ddc97"
          onClick={() => setView({ kind: 'net' })}
        />
      </div>

      {system.disks.length > 0 && (
        <>
          <SectionTitle right={
            <span className="font-mono text-[10px] text-text-dimmer normal-case tracking-[0.04em]">
              click a mount to drill into its directories
            </span>
          }>
            disks
          </SectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mb-7">
            {system.disks.map(d => (
              <button
                key={d.mount}
                onClick={() => setView({ kind: 'disk', mount: d.mount })}
                className={cn(
                  'group flex flex-col gap-1.5 p-3 rounded-lg border border-border bg-surface text-left transition-all',
                  'hover:border-border-strong hover:bg-surface-2 hover:-translate-y-px',
                  'focus:outline-none focus:border-info/60 focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)]',
                )}
              >
                <div className="flex justify-between items-baseline font-mono text-[11px] gap-2">
                  <span className="text-text truncate group-hover:text-text-bright transition-colors flex items-center gap-1.5 min-w-0">
                    <HardDrive size={11} className="text-text-dimmer shrink-0" />
                    <span className="truncate">{d.mount}</span>
                    {d.type && <span className="text-text-dimmer text-[10px] ml-0.5">{d.type}</span>}
                  </span>
                  <span className="text-text-dim tabular-nums shrink-0">
                    {d.usePercent.toFixed(0)}% · {fmtBytes(d.size, 0)}
                  </span>
                </div>
                <div className="h-[3px] rounded-[2px] border border-border bg-bg overflow-hidden">
                  <div
                    className={cn('h-full transition-[width] duration-500', DISK_BAR[tier(d.usePercent)])}
                    style={{ width: `${Math.min(100, d.usePercent)}%` }}
                  />
                </div>
                <div className="flex justify-between font-mono text-[10px] text-text-dimmer">
                  <span>{fmtBytes(d.used, 1)} used</span>
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-0.5">
                    browse <ChevronRight size={10} />
                  </span>
                  <span>{fmtBytes(d.size - d.used, 1)} free</span>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      <SystemDetailDrawer
        open={!!view}
        view={view}
        system={system}
        onClose={() => setView(null)}
      />
    </>
  );
}

function SectionTitle({ children, right }) {
  return (
    <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim my-4 flex items-center gap-3 before:content-['//'] before:text-text-faint">
      <span>{children}</span>
      <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
      {right}
    </div>
  );
}
