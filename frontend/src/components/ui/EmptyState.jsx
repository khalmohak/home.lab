import React from 'react';
import { Inbox } from 'lucide-react';
import { cn } from '../../lib/cn.js';

export function EmptyState({
  icon: Icon = Inbox,
  title = 'nothing here',
  description,
  action,
  className,
  variant = 'default', // default | dashed | inline
}) {
  if (variant === 'inline') {
    return (
      <div className={cn('font-mono text-xs text-text-dimmer py-4 text-center', className)}>
        {title}
      </div>
    );
  }
  return (
    <div className={cn(
      'rounded-xl surface-card p-8 grid place-items-center text-center',
      variant === 'dashed' ? 'border border-dashed border-border' : 'border border-border',
      className,
    )}>
      <Icon size={26} className="text-text-dimmer mb-3" strokeWidth={1.5} />
      <p className="font-mono text-xs text-text-dim tracking-[0.04em]">{title}</p>
      {description && (
        <p className="mt-1 text-xs text-text-dimmer max-w-md leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
