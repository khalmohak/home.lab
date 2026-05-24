import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn.js';

// Circular spinner. Wraps lucide's Loader2 so it picks up our `text-info`
// token by default and is sized consistently across the app.
export function Spinner({ size = 16, className }) {
  return (
    <Loader2
      size={size}
      strokeWidth={2}
      className={cn('animate-spin text-info', className)}
    />
  );
}

// Full-area loader for "first data hasn't landed yet" states on a tab/page.
// Renders the spinner centered with optional label underneath.
export function PageLoader({ label = 'loading…', minHeight = '50vh', className }) {
  return (
    <div
      className={cn('w-full grid place-items-center', className)}
      style={{ minHeight }}
    >
      <div className="flex flex-col items-center gap-2.5">
        <Spinner size={20} />
        <div className="font-mono text-[10.5px] tracking-[0.08em] uppercase text-text-dimmer">
          {label}
        </div>
      </div>
    </div>
  );
}
