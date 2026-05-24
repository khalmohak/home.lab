import React from 'react';
import { Search, EyeOff } from 'lucide-react';
import { useSystem, useServices, useHost } from '../api.jsx';
import { MetricsRow } from '../components/MetricsRow.jsx';
import { ServiceGrid } from '../components/ServiceGrid.jsx';
import { ServiceDrawer } from '../components/ServiceDrawer.jsx';
import { Bookmarks } from '../components/Bookmarks.jsx';
import { EmptyState } from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

const FILTERS = [
  ['all', 'all'],
  ['running', 'running'],
  ['unhealthy', 'issues'],
  ['docker', 'docker'],
  ['systemd', 'systemd'],
];

export function HomePage() {
  const [system,  systemErr] = useSystem();
  const [svcResp, svcErr]    = useServices();
  const [filter, setFilter] = React.useState('all');
  const [query, setQuery]   = React.useState('');
  const [openId, setOpenId] = React.useState(null);

  const counts = svcResp?.counts || {};
  const hiddenCount = svcResp?.hiddenCount || 0;
  const { activeHost } = useHost();

  // Allow CommandPalette + other pages to open a service drawer here.
  React.useEffect(() => {
    const onOpen = (e) => setOpenId(e.detail?.id || null);
    window.addEventListener('homelab:open-service', onOpen);
    return () => window.removeEventListener('homelab:open-service', onOpen);
  }, []);

  const openService = svcResp?.services?.find(s => s.id === openId) || null;

  return (
    <div>
      {(systemErr || svcErr) && (
        <div className="mb-5 rounded-lg border border-down/25 bg-down/5 px-3.5 py-2.5 font-mono text-xs text-[#ffb4b4]">
          {systemErr && <>system: {systemErr}</>}
          {systemErr && svcErr && <> · </>}
          {svcErr && <>services: {svcErr}</>}
        </div>
      )}

      <Bookmarks />

      <MetricsRow system={system} />

      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.18em] text-text-dimmer">
          view
        </span>
        {FILTERS.map(([id, label]) => {
          const active = filter === id;
          return (
            <button
              key={id}
              aria-pressed={active}
              onClick={() => setFilter(id)}
              className={cn(
                'rounded-full border px-3 py-1.5 font-mono text-[11px] tracking-[0.08em] lowercase transition-all',
                active
                  ? 'border-text bg-text text-bg shadow-[0_0_18px_rgba(231,236,239,0.12)]'
                  : 'border-border bg-surface text-text-dim hover:border-border-strong hover:bg-surface-2 hover:text-text',
              )}
            >
              {label}
            </button>
          );
        })}
        {hiddenCount > 0 && (
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-text-dimmer ml-1">
            <EyeOff size={11} />
            {hiddenCount} hidden
          </span>
        )}
        <div className="ml-auto relative">
          <Search
            size={12}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-text-dimmer pointer-events-none"
          />
          <input
            type="search"
            placeholder="search…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className={cn(
              'pl-7 pr-3.5 py-1.5 min-w-[200px] rounded-full border border-border bg-surface',
              'font-mono text-xs text-text placeholder:text-text-dimmer outline-none',
              'focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all',
            )}
          />
        </div>
      </div>

      {svcResp ? (
        <ServiceGrid
          services={svcResp.services}
          filter={filter}
          query={query}
          hostBase={activeHost?.base}
          onOpen={(s) => setOpenId(s.id)}
        />
      ) : (
        <EmptyState variant="dashed" title="loading services…" />
      )}

      <footer className="mt-12 pt-5 border-t border-border flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] tracking-[0.04em] text-text-dimmer">
        <div className="flex items-center gap-1.5">
          <strong className="text-text font-medium">{counts.total ?? 0}</strong>
          <span className="text-text-faint">services</span>
          <span className="text-text-faint mx-1.5">·</span>
          <strong className="text-up font-medium">{counts.up ?? 0}</strong>
          <span className="text-text-faint">up</span>
          <span className="text-text-faint mx-1.5">·</span>
          <strong className="text-warn font-medium">
            {(counts.unhealthy ?? 0) + (counts.idle ?? 0)}
          </strong>
          <span className="text-text-faint">warn</span>
          <span className="text-text-faint mx-1.5">·</span>
          <strong className="text-down font-medium">{counts.down ?? 0}</strong>
          <span className="text-text-faint">down</span>
          {counts.missing ? (
            <>
              <span className="text-text-faint mx-1.5">·</span>
              <strong className="text-mute font-medium">{counts.missing}</strong>
              <span className="text-text-faint">missing</span>
            </>
          ) : null}
        </div>
        <div className="text-text-dim">home.lab // live discovery</div>
      </footer>

      <ServiceDrawer
        svc={openService}
        open={!!openId && !!openService}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}
