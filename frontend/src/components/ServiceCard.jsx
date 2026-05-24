import React from 'react';
import { ArrowUpRight, CornerDownRight, EyeOff, Pin, Cog } from 'lucide-react';
import { rewriteUrl } from '../lib/hosts.js';
import { cn } from '../lib/cn.js';
import { DockerIcon } from './ui/DockerIcon.jsx';

const STATUS_LABEL = {
  up: 'up',
  unhealthy: 'unhealthy',
  idle: 'idle',
  down: 'down',
  missing: 'missing',
  static: '',
};

const STATUS_DOT = {
  up:        'bg-up shadow-[0_0_8px_rgba(61,220,151,0.45)] animate-pulse-dot',
  unhealthy: 'bg-warn shadow-[0_0_8px_rgba(245,185,66,0.35)]',
  idle:      'bg-warn opacity-65',
  down:      'bg-down shadow-[0_0_8px_rgba(240,108,108,0.4)]',
  missing:   'bg-mute',
  static:    'bg-text-dimmer',
};

const STATUS_OPACITY = {
  down:    'opacity-65',
  missing: 'opacity-40',
  static:  'opacity-85',
};

const HOVER_STRIPE = {
  up:        'group-hover:bg-up',
  unhealthy: 'group-hover:bg-warn',
  down:      'group-hover:bg-down',
};

function shortenUrl(url) {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
  } catch { return url; }
}

export function ServiceCard({ svc, hostBase, onOpen }) {
  const href = svc.url ? rewriteUrl(svc.url, hostBase) : null;
  const dot  = svc.status;
  const tag  = STATUS_LABEL[svc.status] ?? svc.status;

  let kindIcon = null;
  let metaText;
  if (svc.kind === 'docker') {
    kindIcon = <DockerIcon size={11} className="text-info shrink-0" />;
    metaText = svc.detail?.container || svc.ref;
  } else if (svc.kind === 'systemd') {
    kindIcon = <Cog size={11} strokeWidth={1.7} className="text-text-dim shrink-0" />;
    metaText = svc.detail?.unit?.replace(/\.service$/, '') || svc.ref;
  } else {
    metaText = svc.category;
  }

  return (
    <button
      type="button"
      onClick={() => onOpen?.(svc)}
      className={cn(
        'group relative block w-full overflow-hidden rounded-xl border border-border surface-card px-4 pt-4 pb-3.5 text-left',
        'transition-all duration-150 hover:border-border-strong hover:surface-card-hover hover:-translate-y-px',
        'hover:shadow-[0_0_0_1px_rgba(120,200,255,0.18),0_12px_40px_-20px_rgba(0,0,0,0.6)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/40',
        STATUS_OPACITY[svc.status],
      )}
    >
      <span
        className={cn(
          'absolute left-0 top-4 bottom-4 w-[2px] opacity-0 transition-opacity',
          'group-hover:opacity-100 bg-text-dimmer group-hover:bg-info',
          HOVER_STRIPE[svc.status],
        )}
      />

      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-[14px] font-medium text-text-bright tracking-tight min-w-0">
          <span className={cn('h-2 w-2 rounded-full shrink-0', STATUS_DOT[dot])} />
          <span className="truncate">{svc.name}</span>
          {svc.pinned ? <Pin size={11} className="text-info shrink-0" /> : null}
        </div>
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={e => e.stopPropagation()}
            title={`open ${shortenUrl(href)} in new tab`}
            className="grid h-6 w-6 place-items-center rounded-md text-text-dimmer opacity-0 transition-all group-hover:opacity-100 hover:text-info hover:bg-info/10 shrink-0"
          >
            <ArrowUpRight size={14} strokeWidth={1.7} />
          </a>
        )}
      </div>

      <div className="flex items-center gap-1.5 font-mono text-[11px] tracking-[0.02em] text-text-dim">
        {kindIcon}
        <span className="truncate">{metaText}</span>
        {tag && (
          <>
            <span className="text-text-faint">·</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-text-dimmer">
              {tag}
            </span>
          </>
        )}
      </div>

      {svc.description && (
        <div className="mt-2 text-[12.5px] leading-relaxed text-text-dim line-clamp-2">
          {svc.description}
        </div>
      )}

      {href && (
        <div
          aria-hidden="true"
          className="mt-2.5 flex items-center gap-1.5 font-mono text-[10.5px] tracking-[0.02em] text-text-dim opacity-0 translate-y-0.5 transition-all group-hover:opacity-100 group-hover:translate-y-0 whitespace-nowrap overflow-hidden text-ellipsis"
        >
          <CornerDownRight size={10} className="text-text-faint shrink-0" />
          <span className="truncate">{shortenUrl(href)}</span>
        </div>
      )}
    </button>
  );
}
