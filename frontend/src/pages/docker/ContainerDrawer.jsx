import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { X, ScrollText, TerminalSquare, Eye, Network, HardDrive } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { Sheet, LogStream, Terminal, JsonTree, PageLoader } from '../../components/ui/index.js';
import { dockerApi } from '../../services/index.js';
import { cn } from '../../lib/cn.js';
import { formatBytes, StateBadge } from './lib.jsx';

const TABS = [
  { id: 'inspect', label: 'inspect', icon: Eye },
  { id: 'logs',    label: 'logs',    icon: ScrollText },
  { id: 'exec',    label: 'shell',   icon: TerminalSquare },
  { id: 'mounts',  label: 'mounts',  icon: HardDrive },
  { id: 'network', label: 'network', icon: Network },
];

export function ContainerDrawer({ id, open, onClose, initialTab = 'inspect' }) {
  const [tab, setTab] = React.useState(initialTab);
  const [inspect, setInspect] = React.useState(null);
  const [err, setErr] = React.useState(null);

  React.useEffect(() => { if (open) setTab(initialTab); }, [open, initialTab]);

  React.useEffect(() => {
    if (!open || !id) return;
    let cancelled = false;
    setInspect(null); setErr(null);
    dockerApi.getContainer(id)
      .then((d) => { if (!cancelled) setInspect(d); })
      .catch((e) => { if (!cancelled) setErr(e.message); });
    return () => { cancelled = true; };
  }, [open, id]);

  const title = inspect?.Name?.replace(/^\//, '') || id?.slice(0, 12) || '';

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="xl"
      header={
        <header className="flex items-center justify-between gap-4 px-6 py-3 border-b border-border">
          <div className="flex items-center gap-3 min-w-0">
            <StateBadge state={inspect?.State?.Status || 'loading'} />
            <h2 className="font-mono text-base text-text-bright tracking-tight truncate">{title}</h2>
            {inspect?.Config?.Image && (
              <span className="font-mono text-[11px] text-text-dim truncate">{inspect.Config.Image}</span>
            )}
          </div>
          <Dialog.Close asChild>
            <button className="grid h-8 w-8 place-items-center rounded-md border border-border bg-surface text-text-dim hover:text-text">
              <X size={14} />
            </button>
          </Dialog.Close>
        </header>
      }
    >
      <Tabs.Root value={tab} onValueChange={setTab} className="flex flex-1 min-h-0 flex-col">
        <Tabs.List className="flex gap-1 border-b border-border px-3">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <Tabs.Trigger
                key={t.id}
                value={t.id}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-2 font-mono text-[11.5px] tracking-[0.04em] border-b-2 -mb-px',
                  'data-[state=active]:text-text-bright data-[state=active]:border-info',
                  'data-[state=inactive]:text-text-dim data-[state=inactive]:border-transparent data-[state=inactive]:hover:text-text',
                )}
              >
                <Icon size={12} strokeWidth={1.7} /> {t.label}
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>

        <div className="flex-1 min-h-0 flex flex-col p-4">
          {err && <div className="rounded-md border border-down/30 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{err}</div>}

          <Tabs.Content value="inspect" className="flex-1 min-h-0 overflow-auto outline-none">
            {inspect ? <InspectView info={inspect} /> : !err && <PageLoader label="inspecting…" minHeight="40vh" />}
          </Tabs.Content>

          <Tabs.Content value="logs" className="flex-1 min-h-0 outline-none">
            {id && tab === 'logs' && (
              <LogStream url={dockerApi.containerLogsUrl(id, { tail: 500, follow: true })} open />
            )}
          </Tabs.Content>

          <Tabs.Content value="exec" className="flex-1 min-h-0 outline-none">
            {id && tab === 'exec' && (
              <Terminal url={dockerApi.containerShellUrl(id)} />
            )}
          </Tabs.Content>

          <Tabs.Content value="mounts" className="flex-1 min-h-0 overflow-auto outline-none">
            {inspect ? <MountsView info={inspect} /> : !err && <PageLoader label="loading…" minHeight="40vh" />}
          </Tabs.Content>

          <Tabs.Content value="network" className="flex-1 min-h-0 overflow-auto outline-none">
            {inspect ? <NetworkView info={inspect} /> : !err && <PageLoader label="loading…" minHeight="40vh" />}
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </Sheet>
  );
}

function InspectView({ info }) {
  const env = info.Config?.Env || [];
  const labels = info.Config?.Labels || {};
  const fields = [
    ['id',        info.Id?.slice(0, 12)],
    ['image',     info.Config?.Image],
    ['command',   (info.Config?.Cmd || []).join(' ')],
    ['entrypoint', (info.Config?.Entrypoint || []).join(' ')],
    ['workdir',   info.Config?.WorkingDir || '—'],
    ['user',      info.Config?.User || '—'],
    ['created',   info.Created],
    ['started',   info.State?.StartedAt],
    ['restart',   info.HostConfig?.RestartPolicy?.Name || '—'],
    ['pid',       info.State?.Pid ?? '—'],
    ['exit code', info.State?.ExitCode ?? '—'],
  ];
  return (
    <div className="space-y-4 font-mono text-[11.5px]">
      <KvTable rows={fields} />
      <Section title={`env (${env.length})`}>
        {env.length === 0
          ? <Empty>no env vars</Empty>
          : <pre className="rounded-md border border-border bg-bg p-3 text-text-dim whitespace-pre-wrap break-all">{env.join('\n')}</pre>}
      </Section>
      <Section title={`labels (${Object.keys(labels).length})`}>
        {Object.keys(labels).length === 0
          ? <Empty>no labels</Empty>
          : <KvTable rows={Object.entries(labels)} />}
      </Section>
    </div>
  );
}

function MountsView({ info }) {
  const mounts = info.Mounts || [];
  if (!mounts.length) return <Empty>no mounts</Empty>;
  return (
    <div className="space-y-2 font-mono text-[11.5px]">
      {mounts.map((m, i) => (
        <div key={i} className="rounded-md border border-border bg-surface px-3 py-2">
          <div className="flex items-center justify-between gap-3 mb-1">
            <span className="text-text-bright">{m.Destination}</span>
            <span className="text-[10px] text-text-dim uppercase tracking-wider">{m.Type} · {m.RW ? 'rw' : 'ro'}</span>
          </div>
          <div className="text-text-dim truncate">↳ {m.Source || m.Name}</div>
        </div>
      ))}
    </div>
  );
}

function NetworkView({ info }) {
  const nets = info.NetworkSettings?.Networks || {};
  const ports = info.NetworkSettings?.Ports || {};
  return (
    <div className="space-y-4 font-mono text-[11.5px]">
      <Section title={`networks (${Object.keys(nets).length})`}>
        {Object.entries(nets).map(([name, n]) => (
          <div key={name} className="rounded-md border border-border bg-surface px-3 py-2 mb-2">
            <div className="text-text-bright mb-1">{name}</div>
            <KvTable rows={[
              ['ip',      n.IPAddress || '—'],
              ['gateway', n.Gateway || '—'],
              ['mac',     n.MacAddress || '—'],
              ['aliases', (n.Aliases || []).join(', ') || '—'],
            ]} />
          </div>
        ))}
      </Section>
      <Section title={`ports (${Object.keys(ports).length})`}>
        {Object.keys(ports).length === 0
          ? <Empty>no exposed ports</Empty>
          : <div className="space-y-1">
              {Object.entries(ports).map(([p, b]) => (
                <div key={p} className="flex items-center gap-3">
                  <span className="text-text-bright w-24">{p}</span>
                  <span className="text-text-dim">
                    {(b || []).length === 0 ? 'not published' : b.map((x) => `${x.HostIp || '0.0.0.0'}:${x.HostPort}`).join(', ')}
                  </span>
                </div>
              ))}
            </div>}
      </Section>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <h3 className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-dimmer mb-2">{title}</h3>
      {children}
    </section>
  );
}
function KvTable({ rows }) {
  return (
    <div className="rounded-md border border-border bg-surface overflow-hidden">
      {rows.map(([k, v], i) => (
        <div key={k + i} className={cn('flex items-start gap-3 px-3 py-1.5 text-[11.5px]', i > 0 && 'border-t border-border')}>
          <span className="w-28 shrink-0 text-text-dimmer uppercase tracking-wider text-[10px]">{k}</span>
          <span className="text-text break-all">{String(v ?? '—') || '—'}</span>
        </div>
      ))}
    </div>
  );
}
function Empty({ children }) { return <div className="text-text-faint italic">{children}</div>; }
