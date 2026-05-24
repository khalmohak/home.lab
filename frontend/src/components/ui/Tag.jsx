import React from 'react';
import { cn } from '../../lib/cn.js';

const VARIANTS = {
  default: 'border-border bg-surface text-text-dim',
  info:    'border-info/30 bg-info/10 text-info',
  up:      'border-up/30 bg-up/10 text-up',
  warn:    'border-warn/30 bg-warn/10 text-warn',
  down:    'border-down/30 bg-down/10 text-down',
  muted:   'border-border bg-surface text-text-dimmer',
};

export function Tag({ children, variant = 'default', icon: Icon, onRemove, className }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1.5 rounded-md border px-2 py-[3px] font-mono text-[10.5px] tracking-[0.04em]',
      VARIANTS[variant] || VARIANTS.default,
      className,
    )}>
      {Icon && <Icon size={10} strokeWidth={1.7} />}
      {children}
      {onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          className="ml-0.5 text-text-dimmer hover:text-text transition-colors"
          aria-label="remove"
        >
          ×
        </button>
      )}
    </span>
  );
}
