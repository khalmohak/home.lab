import React from 'react';
import { toast } from 'sonner';
import { Sparkles } from 'lucide-react';
import { DataTable, ConfirmDialog, PageLoader } from '../../components/ui/index.js';
import { dockerApi } from '../../services/index.js';
import { usePoll } from './lib.jsx';

export function NetworksTab() {
  const [networks, , refresh] = usePoll(() => dockerApi.listNetworks(), 8000);
  const [pruneOpen, setPruneOpen] = React.useState(false);

  const all = networks || [];

  if (networks == null) return <PageLoader label="loading networks…" />;

  const doPrune = async () => {
    try {
      const r = await dockerApi.pruneNetworks();
      toast.success(`pruned · ${(r.NetworksDeleted || []).length} networks removed`);
      setPruneOpen(false);
      refresh();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const columns = [
    {
      key: 'name', label: 'name', sortable: true,
      render: (n) => (
        <span className="font-mono text-[11.5px] text-text-bright truncate inline-block max-w-[300px]" title={n.name}>
          {n.name}
        </span>
      ),
    },
    {
      key: 'driver', label: 'driver', sortable: true, width: 'w-20',
      render: (n) => <span className="font-mono text-[11px] text-text-dim">{n.driver}</span>,
    },
    {
      key: 'scope', label: 'scope', sortable: true, width: 'w-20',
      render: (n) => <span className="font-mono text-[11px] text-text-dim">{n.scope}</span>,
    },
    {
      key: 'ipam', label: 'subnet', width: 'w-44',
      render: (n) => {
        const first = n.ipam[0];
        return first
          ? <span className="font-mono text-[11px] text-text-dim">{first.subnet}</span>
          : <span className="text-text-faint">—</span>;
      },
    },
    {
      key: 'stack', label: 'stack', sortable: true, width: 'w-40',
      render: (n) => n.stack
        ? <span className="font-mono text-[11px] text-info">{n.stack}</span>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'attached', label: 'attached containers', sortable: true,
      accessor: (n) => n.attached.length,
      render: (n) => n.attached.length === 0
        ? <span className="text-text-faint italic">none</span>
        : (
          <span className="font-mono text-[11px] text-info truncate inline-block max-w-[400px]" title={n.attached.map((a) => `${a.name} (${a.ipv4 || a.ipv6 || '?'})`).join(', ')}>
            {n.attached.map((a) => a.name).join(', ')}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 font-mono text-[11px] text-text-dim">
        <span><strong className="text-text">{all.length}</strong> networks</span>
        <div className="ml-auto">
          <button onClick={() => setPruneOpen(true)} className="action-pill">
            <Sparkles size={11} /> prune unused
          </button>
        </div>
      </div>

      <DataTable
        data={all}
        columns={columns}
        getRowId={(r) => r.id}
        defaultSort={{ key: 'attached', dir: 'desc' }}
        searchKeys={['name', 'driver', 'stack']}
      />

      <ConfirmDialog
        open={pruneOpen}
        onOpenChange={setPruneOpen}
        title="Prune unused networks?"
        description="Networks not used by any container will be removed. Built-ins (bridge, host, none) are kept."
        confirmLabel="prune"
        variant="warn"
        onConfirm={doPrune}
      />
    </div>
  );
}
