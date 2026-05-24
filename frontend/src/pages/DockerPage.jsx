import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { Boxes, Layers, Image as ImageIcon, HardDrive, Network, RefreshCw } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { dockerApi } from '../services/index.js';

import { ContainersTab } from './docker/ContainersTab.jsx';
import { StacksTab }     from './docker/StacksTab.jsx';
import { ImagesTab }     from './docker/ImagesTab.jsx';
import { VolumesTab }    from './docker/VolumesTab.jsx';
import { NetworksTab }   from './docker/NetworksTab.jsx';
import { formatBytes, usePoll } from './docker/lib.jsx';

const TABS = [
  { id: 'containers', label: 'containers', icon: Boxes,     component: () => <ContainersTab /> },
  { id: 'stacks',     label: 'stacks',     icon: Layers,    component: () => <StacksTab /> },
  { id: 'images',     label: 'images',     icon: ImageIcon, component: () => <ImagesTab /> },
  { id: 'volumes',    label: 'volumes',    icon: HardDrive, component: () => <VolumesTab /> },
  { id: 'networks',   label: 'networks',   icon: Network,   component: () => <NetworksTab /> },
];

export function DockerPage() {
  const [tab, setTab] = React.useState('containers');
  const [summary] = usePoll(() => dockerApi.summary(), 8000);

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
            <Boxes size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="font-mono text-xl text-text-bright tracking-tight">docker</h1>
            <p className="mt-1 text-sm text-text-dim">
              containers · compose stacks · images · volumes · networks. live stats every 4s,
              compose editor with <code className="text-text">docker compose config</code> validation.
            </p>
          </div>
        </div>
        {summary && (
          <div className="flex items-center gap-4 font-mono text-[11px] text-text-dim">
            <Tile label="running"  value={summary.containers.running} accent="up" />
            <Tile label="stopped"  value={summary.containers.stopped} />
            <Tile label="images"   value={summary.df?.images.count}
                  sub={summary.df ? formatBytes(summary.df.images.size) : null} />
            <Tile label="volumes"  value={summary.df?.volumes.count}
                  sub={summary.df ? formatBytes(summary.df.volumes.size) : null} />
            <Tile label="cache"    value={summary.df?.buildCache.count}
                  sub={summary.df ? formatBytes(summary.df.buildCache.size) : null} />
          </div>
        )}
      </header>

      <Tabs.Root value={tab} onValueChange={setTab}>
        <Tabs.List className="flex gap-1 border-b border-border">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <Tabs.Trigger
                key={t.id}
                value={t.id}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[12px] tracking-[0.04em] border-b-2 -mb-px transition-colors',
                  'data-[state=active]:text-text-bright data-[state=active]:border-info',
                  'data-[state=inactive]:text-text-dim data-[state=inactive]:border-transparent data-[state=inactive]:hover:text-text',
                )}
              >
                <Icon size={12} strokeWidth={1.7} /> {t.label}
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>

        <div className="pt-5">
          {TABS.map((t) => (
            <Tabs.Content key={t.id} value={t.id} className="outline-none">
              {tab === t.id && t.component()}
            </Tabs.Content>
          ))}
        </div>
      </Tabs.Root>
    </div>
  );
}

function Tile({ label, value, sub, accent }) {
  const color = accent === 'up' ? 'text-up' : 'text-text';
  return (
    <div className="text-right">
      <div className={cn('font-mono text-base font-medium', color)}>{value ?? '—'}</div>
      <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-dimmer">
        {label}{sub ? ` · ${sub}` : ''}
      </div>
    </div>
  );
}
