import React from 'react';
import { cn } from '../../lib/cn.js';

// Centralized status → visual mapping. Used by cards, table rows, drawer
// header, anywhere status is shown. Variants:
//   - dot:  small colored dot (matches card heads)
//   - pill: rounded label with bg
//   - tag:  uppercase mono text only
export function StatusBadge({ status, variant = 'pill', className, label }) {
  const cls = STYLES[status] || STYLES.unknown;
  const text = label ?? status;

  if (variant === 'dot') {
    return <span className={cn('inline-block h-2 w-2 rounded-full shrink-0', cls.dot, className)} />;
  }
  if (variant === 'tag') {
    return (
      <span className={cn('font-mono text-[10px] uppercase tracking-[0.1em]', cls.tag, className)}>
        {text}
      </span>
    );
  }
  return (
    <span className={cn(
      'inline-flex items-center gap-1.5 rounded-full border px-2 py-[3px] font-mono text-[10.5px] uppercase tracking-[0.08em]',
      cls.pill,
      className,
    )}>
      <span className={cn('inline-block h-1.5 w-1.5 rounded-full', cls.dot)} />
      {text}
    </span>
  );
}

const STYLES = {
  up:        { dot: 'bg-up shadow-[0_0_8px_rgba(61,220,151,0.45)] animate-pulse-dot', tag: 'text-up',       pill: 'border-up/30 bg-up/5 text-up' },
  active:    { dot: 'bg-up',     tag: 'text-up',       pill: 'border-up/30 bg-up/5 text-up' },
  running:   { dot: 'bg-up',     tag: 'text-up',       pill: 'border-up/30 bg-up/5 text-up' },
  healthy:   { dot: 'bg-up',     tag: 'text-up',       pill: 'border-up/30 bg-up/5 text-up' },
  ok:        { dot: 'bg-up',     tag: 'text-up',       pill: 'border-up/30 bg-up/5 text-up' },

  unhealthy: { dot: 'bg-warn shadow-[0_0_8px_rgba(245,185,66,0.35)]', tag: 'text-warn', pill: 'border-warn/30 bg-warn/5 text-warn' },
  warn:      { dot: 'bg-warn',   tag: 'text-warn',     pill: 'border-warn/30 bg-warn/5 text-warn' },
  warning:   { dot: 'bg-warn',   tag: 'text-warn',     pill: 'border-warn/30 bg-warn/5 text-warn' },
  idle:      { dot: 'bg-warn opacity-65', tag: 'text-warn opacity-80', pill: 'border-warn/20 bg-warn/5 text-warn/80' },
  starting:  { dot: 'bg-warn opacity-65', tag: 'text-warn opacity-80', pill: 'border-warn/20 bg-warn/5 text-warn/80' },

  down:      { dot: 'bg-down shadow-[0_0_8px_rgba(240,108,108,0.4)]', tag: 'text-down', pill: 'border-down/30 bg-down/5 text-down' },
  failed:    { dot: 'bg-down',   tag: 'text-down',     pill: 'border-down/30 bg-down/5 text-down' },
  error:     { dot: 'bg-down',   tag: 'text-down',     pill: 'border-down/30 bg-down/5 text-down' },
  exited:    { dot: 'bg-down opacity-65', tag: 'text-down opacity-80', pill: 'border-down/20 bg-down/5 text-down/80' },

  missing:   { dot: 'bg-mute',   tag: 'text-mute',     pill: 'border-border bg-surface text-text-dimmer' },
  static:    { dot: 'bg-text-dimmer', tag: 'text-text-dimmer', pill: 'border-border bg-surface text-text-dim' },
  inactive:  { dot: 'bg-text-dimmer', tag: 'text-text-dimmer', pill: 'border-border bg-surface text-text-dim' },

  info:      { dot: 'bg-info',   tag: 'text-info',     pill: 'border-info/30 bg-info/5 text-info' },
  unknown:   { dot: 'bg-mute',   tag: 'text-text-dimmer', pill: 'border-border bg-surface text-text-dimmer' },
};
