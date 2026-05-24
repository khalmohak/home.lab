import React from 'react';
import { toast } from 'sonner';
import { Play, Square, Download, RotateCw, FileCode, Eye, Folder } from 'lucide-react';
import { DataTable, PageLoader } from '../../components/ui/index.js';
import { dockerApi } from '../../services/index.js';
import { cn } from '../../lib/cn.js';
import { usePoll } from './lib.jsx';
import { StackDrawer } from './StackDrawer.jsx';

export function StacksTab() {
  const [stacks] = usePoll(() => dockerApi.listStacks(), 6000);
  const [openId, setOpenId] = React.useState(null);
  const [openTab, setOpenTab] = React.useState('compose');
  const [busy, setBusy] = React.useState(null);

  const all = stacks || [];
  const counts = {
    total:   all.length,
    running: all.filter((s) => s.running).length,
    stopped: all.filter((s) => !s.running).length,
  };

  if (stacks == null) return <PageLoader label="scanning compose files…" />;

  const openStack = (id, tab = 'compose') => {
    setOpenId(id);
    setOpenTab(tab);
  };

  // Quick "up" / "down" inline — but stream output via the drawer rather than
  // running it here. Going through the drawer ensures the user sees what
  // happened.
  const streamAction = (id, action) => openStack(id, `action:${action}`);

  const columns = [
    {
      key: 'running', label: '', width: 'w-20', sortable: true,
      render: (s) => (
        <span className={cn('inline-flex items-center gap-1.5 font-mono text-[11px]', s.running ? 'text-up' : 'text-text-dim')}>
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
          {s.running ? 'up' : 'down'}
        </span>
      ),
    },
    {
      key: 'name', label: 'stack', sortable: true,
      render: (s) => (
        <button
          onClick={(e) => { e.stopPropagation(); openStack(s.id, 'compose'); }}
          className="text-left text-text-bright hover:text-info transition-colors truncate font-medium"
        >
          {s.name}
        </button>
      ),
    },
    {
      key: 'serviceCount', label: 'svcs', sortable: true, width: 'w-16', align: 'right',
      render: (s) => <span className="font-mono text-[11px] text-text-dim">{s.serviceCount}</span>,
    },
    {
      key: 'services', label: 'services',
      render: (s) => (
        <span className="font-mono text-[11px] text-text-dim truncate inline-block max-w-[360px]">
          {s.services.length
            ? s.services.map((sv) => sv.name).join(', ')
            : <span className="text-text-faint">—</span>}
        </span>
      ),
    },
    {
      key: 'hostPath', label: 'path', sortable: true,
      render: (s) => (
        <span className="font-mono text-[10.5px] text-text-dim truncate inline-block max-w-[420px]" title={s.hostPath}>
          {s.hostPath}
        </span>
      ),
    },
    {
      key: 'actions', label: '', width: 'w-56',
      render: (s) => (
        <div className="flex items-center gap-0.5">
          <RowBtn icon={Play}    label="up"       onClick={(e) => { e.stopPropagation(); streamAction(s.id, 'up'); }}       variant="up" />
          <RowBtn icon={Download} label="pull"    onClick={(e) => { e.stopPropagation(); streamAction(s.id, 'pull'); }} />
          <RowBtn icon={RotateCw} label="recreate" onClick={(e) => { e.stopPropagation(); streamAction(s.id, 'recreate'); }} />
          <RowBtn icon={Square}  label="down"     onClick={(e) => { e.stopPropagation(); streamAction(s.id, 'down'); }}     variant="warn" />
          <RowBtn icon={FileCode} label="compose" onClick={(e) => { e.stopPropagation(); openStack(s.id, 'compose'); }} />
          <RowBtn icon={Eye}     label="services" onClick={(e) => { e.stopPropagation(); openStack(s.id, 'services'); }} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 font-mono text-[11px] text-text-dim">
        <span><strong className="text-up">{counts.running}</strong> up</span>
        <span><strong className="text-text-dim">{counts.stopped}</strong> down</span>
        <span><strong className="text-text">{counts.total}</strong> stacks discovered</span>
        <span className="ml-auto inline-flex items-center gap-1 text-text-dimmer">
          <Folder size={10} /> scanned /opt/stacks, /opt/homelab, /home/mohak, /home/manu, /srv
        </span>
      </div>

      <DataTable
        data={all}
        columns={columns}
        getRowId={(r) => r.id}
        defaultSort={{ key: 'running', dir: 'desc' }}
        searchKeys={['name', 'hostPath', 'services']}
        onRowClick={(s) => openStack(s.id, 'compose')}
      />

      <StackDrawer
        id={openId}
        open={!!openId}
        onClose={() => setOpenId(null)}
        initialTab={openTab}
        onMutated={() => { /* poll will refresh */ }}
      />
    </div>
  );
}

function RowBtn({ icon: Icon, label, onClick, variant }) {
  const color = variant === 'warn' ? 'hover:text-warn'
              : variant === 'up'   ? 'hover:text-up'
              : 'hover:text-text-bright';
  return (
    <button
      onClick={onClick}
      title={label}
      className={cn(
        'grid h-7 w-7 place-items-center rounded text-text-dim transition-colors',
        'hover:bg-surface-2',
        color,
      )}
    >
      <Icon size={12} strokeWidth={1.8} />
    </button>
  );
}
