import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import {
  Database, Users, Code2, Activity, Cog, Archive, AlertTriangle, CheckCircle2,
} from 'lucide-react';
import { postgresApi } from '../services/index.js';
import { Skeleton } from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

import { DatabasesTab } from './postgres/DatabasesTab.jsx';
import { RolesTab }     from './postgres/RolesTab.jsx';
import { QueryTab }     from './postgres/QueryTab.jsx';
import { ActivityTab }  from './postgres/ActivityTab.jsx';
import { SettingsTab }  from './postgres/SettingsTab.jsx';
import { BackupsTab }   from './postgres/BackupsTab.jsx';

const TABS = [
  { id: 'databases', label: 'databases', icon: Database },
  { id: 'roles',     label: 'roles',     icon: Users },
  { id: 'query',     label: 'query',     icon: Code2 },
  { id: 'activity',  label: 'activity',  icon: Activity },
  { id: 'settings',  label: 'settings',  icon: Cog },
  { id: 'backups',   label: 'backups',   icon: Archive },
];

export function PostgresPage() {
  const [tab, setTab] = React.useState('databases');
  const [status, setStatus] = React.useState(null);
  const [databases, setDatabases] = React.useState([]);

  React.useEffect(() => {
    postgresApi.status().then(setStatus).catch(() => setStatus({ ok: false }));
    postgresApi.databases().then(setDatabases).catch(() => setDatabases([]));
  }, []);

  return (
    <div className="space-y-5">
      <Header status={status} />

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
                <Icon size={12} strokeWidth={1.7} />
                {t.label}
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>

        <div className="pt-5">
          <Tabs.Content value="databases" className="outline-none"><DatabasesTab /></Tabs.Content>
          <Tabs.Content value="roles"     className="outline-none"><RolesTab /></Tabs.Content>
          <Tabs.Content value="query"     className="outline-none"><QueryTab databases={databases} /></Tabs.Content>
          <Tabs.Content value="activity"  className="outline-none"><ActivityTab /></Tabs.Content>
          <Tabs.Content value="settings"  className="outline-none"><SettingsTab /></Tabs.Content>
          <Tabs.Content value="backups"   className="outline-none"><BackupsTab databases={databases} /></Tabs.Content>
        </div>
      </Tabs.Root>
    </div>
  );
}

function Header({ status }) {
  return (
    <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
          <Database size={20} strokeWidth={1.6} />
        </div>
        <div>
          <h1 className="font-mono text-xl text-text-bright tracking-tight">postgres</h1>
          {!status ? (
            <Skeleton className="mt-1 h-4 w-72" />
          ) : status.ok ? (
            <p className="mt-1 text-sm text-text-dim">
              <span className="inline-flex items-center gap-1.5 text-up"><CheckCircle2 size={12}/>connected</span>{' '}
              · <code className="text-text">{status.user}@{status.host}:{status.port}</code>
              {' '}· {parseVersion(status.version)}
              {status.isSuperuser
                ? <span className="text-warn ml-1">[superuser]</span>
                : <span className="text-text-faint ml-1">[non-superuser — some operations may be restricted]</span>}
            </p>
          ) : (
            <p className="mt-1 text-sm text-down inline-flex items-center gap-1.5">
              <AlertTriangle size={12}/> {status.error || 'connection failed'}
            </p>
          )}
        </div>
      </div>
    </header>
  );
}

function parseVersion(v) {
  if (!v) return '';
  const m = /PostgreSQL (\d+\.\d+)/.exec(v);
  return m ? `PG ${m[1]}` : v.slice(0, 30) + '…';
}
