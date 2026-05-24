import React from 'react';
import { toast } from 'sonner';
import { Trash2, Sparkles } from 'lucide-react';
import { DataTable, ConfirmDialog, PageLoader } from '../../components/ui/index.js';
import { dockerApi } from '../../services/index.js';
import { cn } from '../../lib/cn.js';
import { formatBytes, usePoll } from './lib.jsx';

export function VolumesTab() {
  const [volumes, , refresh] = usePoll(() => dockerApi.listVolumes(), 8000);
  const [filterMode, setFilterMode] = React.useState('all');
  const [pruneOpen, setPruneOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(null);

  const all = volumes || [];
  const ready = volumes != null;
  const filtered = React.useMemo(() => {
    if (filterMode === 'unused') return all.filter((v) => v.attachedTo.length === 0);
    if (filterMode === 'used')   return all.filter((v) => v.attachedTo.length > 0);
    return all;
  }, [all, filterMode]);

  const totals = React.useMemo(() => ({
    count: all.length,
    bytes: all.reduce((a, v) => a + (v.size || 0), 0),
    unused: all.filter((v) => v.attachedTo.length === 0).length,
  }), [all]);

  if (!ready) return <PageLoader label="loading volumes…" />;

  const removeVolume = async (name) => {
    if (!confirm(`remove volume ${name}? this is permanent.`)) return;
    setBusy(name);
    try {
      await dockerApi.removeVolume(name);
      toast.success(`removed ${name}`);
      refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  const doPrune = async () => {
    try {
      const r = await dockerApi.pruneVolumes();
      toast.success(`pruned · reclaimed ${formatBytes(r.SpaceReclaimed || 0)}`);
      setPruneOpen(false);
      refresh();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const columns = [
    {
      key: 'name', label: 'name', sortable: true,
      render: (v) => (
        <span className="font-mono text-[11.5px] text-text-bright truncate inline-block max-w-[400px]" title={v.name}>
          {v.name}
        </span>
      ),
    },
    {
      key: 'stack', label: 'stack', sortable: true, width: 'w-40',
      render: (v) => v.stack
        ? <span className="font-mono text-[11px] text-info truncate inline-block max-w-[200px]">{v.stack}</span>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'size', label: 'size on disk', sortable: true, align: 'right', width: 'w-32',
      accessor: (v) => v.size ?? -1,
      render: (v) => v.size != null
        ? <span className="font-mono text-[11px] text-text">{formatBytes(v.size)}</span>
        : <span className="text-text-faint">—</span>,
    },
    {
      key: 'driver', label: 'driver', sortable: true, width: 'w-20',
      render: (v) => <span className="font-mono text-[11px] text-text-dim">{v.driver}</span>,
    },
    {
      key: 'attachedTo', label: 'attached to', sortable: true,
      accessor: (v) => v.attachedTo.length,
      render: (v) => v.attachedTo.length === 0
        ? <span className="text-text-faint italic">unused</span>
        : <span className="font-mono text-[11px] text-info truncate inline-block max-w-[320px]" title={v.attachedTo.join(', ')}>
            {v.attachedTo.join(', ')}
          </span>,
    },
    {
      key: 'actions', label: '', width: 'w-16',
      render: (v) => (
        <button
          onClick={(e) => { e.stopPropagation(); removeVolume(v.name); }}
          disabled={busy === v.name}
          title="remove"
          className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-down hover:bg-surface-2 disabled:opacity-40"
        >
          <Trash2 size={12} />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 font-mono text-[11px] text-text-dim">
        <span><strong className="text-text">{totals.count}</strong> volumes</span>
        <span><strong className="text-text">{formatBytes(totals.bytes)}</strong> on disk</span>
        <span><strong className="text-text-dim">{totals.unused}</strong> unused</span>
        <div className="ml-auto">
          <button onClick={() => setPruneOpen(true)} className="action-pill">
            <Sparkles size={11} /> prune unused
          </button>
        </div>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r) => r.name}
        defaultSort={{ key: 'size', dir: 'desc' }}
        searchKeys={['name', 'stack', 'attachedTo']}
        toolbar={
          <Segmented value={filterMode} onChange={setFilterMode} options={[
            ['all', 'all'], ['used', 'attached'], ['unused', 'unused'],
          ]} />
        }
      />

      <ConfirmDialog
        open={pruneOpen}
        onOpenChange={setPruneOpen}
        title="Prune unused volumes?"
        description={`This will permanently delete all volumes not attached to any container (${totals.unused} eligible).`}
        confirmLabel={`prune ${totals.unused}`}
        variant="danger"
        typedConfirmation={totals.unused > 0 ? 'prune' : null}
        onConfirm={doPrune}
      />
    </div>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="inline-flex rounded-md border border-border bg-surface p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={cn(
            'px-3 py-1 font-mono text-[11px] rounded transition-colors',
            value === v ? 'bg-surface-2 text-text-bright' : 'text-text-dim hover:text-text',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
