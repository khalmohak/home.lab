import React from 'react';
import {
  LayoutDashboard,
  Layers,
  Database,
  Boxes,
  Cog,
  Globe,
  HardDrive,
  FolderTree,
  ScrollText,
  Shield,
  Download,
  Clock,
  Cpu,
  Archive,
  Settings as SettingsIcon,
  KeyRound,
  Bot,
  BookMarked,
  AlertTriangle,
} from 'lucide-react';
import { HomePage } from './HomePage.jsx';
import { AgentPage } from './AgentPage.jsx';
import { MemoriesPage } from './MemoriesPage.jsx';
import { PitfallsPage } from './PitfallsPage.jsx';
import { ServicesPage } from './ServicesPage.jsx';
import { StoragePage } from './StoragePage.jsx';
import { PostgresPage } from './PostgresPage.jsx';
import { SettingsPage } from './SettingsPage.jsx';
import { SystemdPage } from './SystemdPage.jsx';
import { SchedulesPage } from './SchedulesPage.jsx';
import { ProcessesPage } from './ProcessesPage.jsx';
import { FilesPage } from './FilesPage.jsx';
import { SecretsPage } from './SecretsPage.jsx';
import { UpdatesPage } from './UpdatesPage.jsx';
import { LogsPage } from './LogsPage.jsx';
import { DockerPage } from './DockerPage.jsx';
import { Placeholder } from './Placeholder.jsx';

// Single source of truth for the sidebar + router. Adding a new page = one entry.
export const PAGES = [
  {
    path: '/',
    label: 'overview',
    icon: LayoutDashboard,
    group: 'main',
    element: <HomePage />,
    status: 'live',
  },
  {
    path: '/agent',
    label: 'agent',
    icon: Bot,
    group: 'main',
    element: <AgentPage />,
    status: 'live',
  },
  {
    path: '/memories',
    label: 'memories',
    icon: BookMarked,
    group: 'main',
    element: <MemoriesPage />,
    status: 'live',
  },
  {
    path: '/pitfalls',
    label: 'pitfalls',
    icon: AlertTriangle,
    group: 'main',
    element: <PitfallsPage />,
    status: 'live',
  },
  {
    path: '/services',
    label: 'services',
    icon: Layers,
    group: 'control',
    status: 'live',
    element: <ServicesPage />,
  },
  {
    path: '/postgres',
    label: 'postgres',
    icon: Database,
    group: 'data',
    status: 'live',
    element: <PostgresPage />,
  },
  {
    path: '/docker',
    label: 'docker',
    icon: Boxes,
    group: 'control',
    status: 'live',
    element: <DockerPage />,
  },
  {
    path: '/systemd',
    label: 'systemd',
    icon: Cog,
    group: 'control',
    status: 'live',
    element: <SystemdPage />,
  },
  {
    path: '/proxy',
    label: 'proxy',
    icon: Globe,
    group: 'network',
    status: 'planned',
    phase: 'P5',
    element: (
      <Placeholder
        title="Reverse Proxy Panel"
        icon={Globe}
        phase="P5"
        description="One view of every proxied host across NPM + Caddy. Surfaces conflicts and helps retire the old proxy-manager-* stack."
        features={[
          'Pull NPM SQLite + Caddy config, unify in one list',
          'Conflict detector — duplicate vhosts, dangling ports, missing certs',
          'Add proxy host wizard (writes via NPM API)',
          'Reachability test per host from local / lan / tailscale',
          'Cert renewal status + traffic peek',
        ]}
      />
    ),
  },
  {
    path: '/files',
    label: 'files',
    icon: FolderTree,
    group: 'data',
    status: 'live',
    element: <FilesPage />,
  },
  {
    path: '/storage',
    label: 'storage',
    icon: HardDrive,
    group: 'data',
    status: 'live',
    element: <StoragePage />,
  },
  {
    path: '/logs',
    label: 'logs',
    icon: ScrollText,
    group: 'observability',
    status: 'live',
    element: <LogsPage />,
  },
  {
    path: '/network',
    label: 'network',
    icon: Shield,
    group: 'network',
    status: 'planned',
    phase: 'P7',
    element: (
      <Placeholder
        title="Network & Firewall"
        icon={Shield}
        phase="P7"
        description="UFW + listening ports + interfaces — replace hand-editing rules with a real UI."
        features={[
          'Live UFW rule list with add / delete / move-row',
          'Listening ports map cross-referenced with container ownership',
          'Interface dashboard (enp8s0, docker0, tailscale0, zerotier, br-*)',
          'Open-port wizard — picks service + source, runs ufw allow',
        ]}
      />
    ),
  },
  {
    path: '/updates',
    label: 'updates',
    icon: Download,
    group: 'observability',
    status: 'live',
    element: <UpdatesPage />,
  },
  {
    path: '/cron',
    label: 'schedules',
    icon: Clock,
    group: 'control',
    status: 'live',
    element: <SchedulesPage />,
  },
  {
    path: '/processes',
    label: 'processes',
    icon: Cpu,
    group: 'observability',
    status: 'live',
    element: <ProcessesPage />,
  },
  {
    path: '/secrets',
    label: 'secrets',
    icon: KeyRound,
    group: 'system',
    status: 'live',
    element: <SecretsPage />,
  },
  {
    path: '/settings',
    label: 'settings',
    icon: SettingsIcon,
    group: 'system',
    status: 'live',
    element: <SettingsPage />,
  },
  {
    path: '/backup',
    label: 'backup',
    icon: Archive,
    group: 'data',
    status: 'planned',
    phase: 'P7',
    element: (
      <Placeholder
        title="Backup Status"
        icon={Archive}
        phase="P7"
        description="No backups configured yet — this page will host whatever you choose (restic / borg / snapshots)."
        features={[
          'Discover repos automatically',
          'Snapshot timeline + last-success per source',
          'Trigger backup, prune old, integrity check',
          'Alert if a target has gone N days without a snapshot',
        ]}
      />
    ),
  },
];

export const GROUPS = [
  { id: 'main',          label: '' },
  { id: 'control',       label: 'control' },
  { id: 'data',          label: 'data' },
  { id: 'network',       label: 'network' },
  { id: 'observability', label: 'observability' },
  { id: 'system',        label: 'system' },
];
