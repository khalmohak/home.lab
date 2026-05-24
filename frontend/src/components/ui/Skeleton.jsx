import React from 'react';
import { cn } from '../../lib/cn.js';

export function Skeleton({ className, ...rest }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-md bg-gradient-to-r from-surface via-surface-2 to-surface bg-[length:400%_100%] [animation-duration:1.6s]',
        className,
      )}
      {...rest}
    />
  );
}

export function SkeletonText({ lines = 3, className }) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          className="h-3"
          style={{ width: `${100 - (i % 3) * 10}%` }}
        />
      ))}
    </div>
  );
}
