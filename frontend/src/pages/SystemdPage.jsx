import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import {
  Cog, Layers, Clock, Network, Plus, RefreshCw,
} from 'lucide-react';
import { systemdApi } from '../services/index.js';
import { cn } from '../lib/cn.js';

import { UnitsTab }   from './systemd/UnitsTab.jsx';
import { TimersTab }  from './systemd/TimersTab.jsx';
import { NewUnitTab } from './systemd/NewUnitTab.jsx';

const TABS = [
  { id: 'services', label: 'services', icon: Layers,  component: () => <UnitsTab kinds={['service']} /> },
  { id: 'timers',   label: 'timers',   icon: Clock,   component: () => <TimersTab /> },
  { id: 'sockets',  label: 'sockets',  icon: Network, component: () => <UnitsTab kinds={['socket']} /> },
  { id: 'new',      label: 'new unit', icon: Plus,    component: () => <NewUnitTab /> },
];

export function SystemdPage() {
  const [tab, setTab] = React.useState('services');
  const [busy, setBusy] = React.useState(false);

  const daemonReload = async () => {
    setBusy(true);
    try { await systemdApi.daemonReload(); toast.success('daemon-reload ok'); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
            <Cog size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="font-mono text-xl text-text-bright tracking-tight">systemd</h1>
            <p className="mt-1 text-sm text-text-dim">
              every <code className="text-text">.service</code>, <code className="text-text">.timer</code>,
              and <code className="text-text">.socket</code> on the host. start, stop, edit unit files,
              tail journals, and write new units that land in <code className="text-text">/etc/systemd/system</code>.
            </p>
          </div>
        </div>
        <button onClick={daemonReload} disabled={busy} className="action-pill action-primary">
          {busy ? <RefreshCw size={11} className="animate-spin" /> : <RefreshCw size={11} />}
          daemon-reload
        </button>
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
