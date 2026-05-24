import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { Link } from 'react-router-dom';
import { HardDrive, Database, FolderTree, ExternalLink } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { DisksTab } from './storage/DisksTab.jsx';
import { VolumesTab } from './storage/VolumesTab.jsx';

const TABS = [
  { id: 'disks',   label: 'disks',   icon: HardDrive,  component: () => <DisksTab /> },
  { id: 'volumes', label: 'volumes', icon: Database,   component: () => <VolumesTab /> },
];

export function StoragePage() {
  const [tab, setTab] = React.useState('disks');
  return (
    <div className="flex flex-col gap-4 h-[calc(100vh-130px)]">
      <header className="flex items-start gap-3 border-b border-border pb-4">
        <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
          <HardDrive size={20} strokeWidth={1.6} />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-mono text-xl text-text-bright tracking-tight">storage</h1>
          <p className="mt-1 text-sm text-text-dim">
            <span className="text-text">disks</span> — what's mounted and what's eating space ·{' '}
            <span className="text-text">volumes</span> — docker volume manager.
          </p>
        </div>
        <Link
          to="/files"
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-[12px] text-text-dim hover:text-text hover:border-border-strong transition-colors"
        >
          <FolderTree size={12} strokeWidth={1.7} />
          file explorer
          <ExternalLink size={10} className="opacity-60" />
        </Link>
      </header>

      <Tabs.Root value={tab} onValueChange={setTab} className="flex-1 flex flex-col min-h-0">
        <Tabs.List className="flex gap-1 border-b border-border">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <Tabs.Trigger
                key={t.id}
                value={t.id}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[12px] border-b-2 -mb-px transition-colors',
                  'data-[state=active]:text-text-bright data-[state=active]:border-info',
                  'data-[state=inactive]:text-text-dim data-[state=inactive]:border-transparent data-[state=inactive]:hover:text-text',
                )}
              >
                <Icon size={12} strokeWidth={1.7} /> {t.label}
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>
        <div className="flex-1 min-h-0 pt-4">
          {TABS.map((t) => (
            <Tabs.Content key={t.id} value={t.id} className="outline-none h-full">
              {tab === t.id && t.component()}
            </Tabs.Content>
          ))}
        </div>
      </Tabs.Root>
    </div>
  );
}
