import React from 'react';
import { cn } from '../lib/cn.js';

export function HostSwitcher({ hosts, value, onChange, compact = false }) {
  if (!hosts?.length) return null;
  const active = hosts.find(h => h.id === value) || hosts[0];

  return (
    <div
      role="radiogroup"
      aria-label="View hosts via"
      className={cn(
        'flex items-center gap-3 font-mono',
        !compact && 'p-2.5 px-3.5 mb-6 rounded-xl border border-border bg-surface flex-wrap',
      )}
    >
      {!compact && (
        <span className="text-[11px] tracking-[0.06em] text-text-dimmer whitespace-nowrap">
          $ view&nbsp;via
        </span>
      )}
      <div className="flex gap-1 p-[3px] rounded-full border border-border bg-bg">
        {hosts.map(h => {
          const selected = h.id === active.id;
          return (
            <button
              key={h.id}
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(h.id)}
              title={h.base}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-[5px] font-mono text-[11px] tracking-[0.06em] lowercase transition-colors',
                selected
                  ? 'bg-surface-3 text-text-bright shadow-[inset_0_0_0_1px_var(--color-border-strong),0_0_18px_rgba(127,184,255,0.08)]'
                  : 'text-text-dim hover:text-text',
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full transition-all',
                  selected
                    ? 'bg-info shadow-[0_0_8px_rgba(127,184,255,0.6)]'
                    : 'bg-text-faint',
                )}
              />
              {h.label || h.id}
            </button>
          );
        })}
      </div>
      {!compact && (
        <span
          className="ml-auto rounded-md border border-dashed border-border-strong px-2.5 py-1 text-[11px] tracking-[0.04em] text-text-dim"
          title="links open against this host"
        >
          →&nbsp;{active.base}
        </span>
      )}
      {compact && (
        <span className="hidden lg:inline text-[10.5px] text-text-dimmer tracking-[0.04em]">
          →&nbsp;{active.base}
        </span>
      )}
    </div>
  );
}
