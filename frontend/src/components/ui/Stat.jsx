import React from 'react';
import { cn } from '../../lib/cn.js';

// A generic metric/KPI card. Used by MetricsRow, but also usable anywhere
// you want to show a single number-with-context.
export function Stat({
  icon: Icon,
  label,
  value,
  unit,
  sub,
  percent,
  tone = 'default', // default | up | warn | down | info
  bar = false,
  className,
}) {
  const TONE = {
    default: { value: 'text-text-bright', bar: 'bg-gradient-to-r from-text-dim to-text-bright' },
    up:      { value: 'text-up',          bar: 'bg-gradient-to-r from-up/60 to-up shadow-[0_0_10px_rgba(61,220,151,0.45)]' },
    warn:    { value: 'text-warn',        bar: 'bg-gradient-to-r from-warn to-[#ffd27a] shadow-[0_0_10px_rgba(245,185,66,0.35)]' },
    down:    { value: 'text-down',        bar: 'bg-gradient-to-r from-down to-[#ff9b9b] shadow-[0_0_10px_rgba(240,108,108,0.4)]' },
    info:    { value: 'text-info',        bar: 'bg-gradient-to-r from-info/60 to-info' },
  }[tone] || TONE?.default;

  return (
    <div className={cn(
      'relative overflow-hidden rounded-xl border border-border surface-card px-4 py-4',
      className,
    )}>
      <span className="absolute top-2 right-2.5 h-1.5 w-1.5 border-t border-r border-border-strong" />
      <div className="mb-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-text-dimmer">
        {Icon && <Icon size={11} strokeWidth={1.6} />}
        {label}
      </div>
      <div className="mb-2 flex items-baseline gap-1.5 font-mono">
        <strong className={cn('text-[26px] font-medium tracking-tight tabular-nums', TONE.value)}>
          {value}
        </strong>
        {unit && <span className="text-xs text-text-dim">{unit}</span>}
      </div>
      {bar && (
        <div className="h-1 overflow-hidden rounded-[3px] border border-border bg-bg">
          <div
            className={cn('h-full transition-[width] duration-500', TONE.bar)}
            style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }}
          />
        </div>
      )}
      {sub && (
        <div className="mt-2.5 font-mono text-[10.5px] tracking-[0.02em] text-text-dimmer">
          {sub}
        </div>
      )}
    </div>
  );
}
