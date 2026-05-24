import React from 'react';
import { toast } from 'sonner';
import { Trash2, Sparkles, AlertTriangle } from 'lucide-react';
import { DataTable, ConfirmDialog, PageLoader } from '../../components/ui/index.js';
import { dockerApi } from '../../services/index.js';
import { cn } from '../../lib/cn.js';
import { formatBytes, formatRelative, usePoll } from './lib.jsx';

export function ImagesTab() {
  const [images, , refresh] = usePoll(() => dockerApi.listImages(), 8000);
  const [filterMode, setFilterMode] = React.useState('all');
  const [pruneOpen, setPruneOpen] = React.useState(false);
  const [prunePreview, setPrunePreview] = React.useState(null);
  const [busy, setBusy] = React.useState(null);

  const all = images || [];
  const ready = images != null;
  const filtered = React.useMemo(() => {
    if (filterMode === 'dangling') return all.filter((i) => i.dangling);
    if (filterMode === 'unused')   return all.filter((i) => i.usedBy.length === 0);
    if (filterMode === 'used')     return all.filter((i) => i.usedBy.length > 0);
    return all;
  }, [all, filterMode]);

  const totals = React.useMemo(() => ({
    count: all.length,
    bytes: all.reduce((a, i) => a + (i.size || 0), 0),
    dangling: all.filter((i) => i.dangling).length,
    unused:   all.filter((i) => i.usedBy.length === 0).length,
  }), [all]);

  if (!ready) return <PageLoader label="loading images…" />;

  const openPrune = async (mode) => {
    try {
      const preview = await dockerApi.previewImagePrune({ dangling: mode === 'dangling' });
      setPrunePreview({ ...preview, mode });
      setPruneOpen(true);
    } catch (e) {
      toast.error(e.message);
    }
  };
  const doPrune = async () => {
    const dangling = prunePreview?.mode === 'dangling';
    try {
      const r = await dockerApi.pruneImages({ dangling });
      toast.success(`pruned · reclaimed ${formatBytes(r.SpaceReclaimed || 0)}`);
      setPruneOpen(false);
      setPrunePreview(null);
      refresh();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const removeImage = async (id) => {
    if (!confirm(`remove image ${id}?`)) return;
    setBusy(id);
    try {
      await dockerApi.removeImage(id, { force: true });
      toast.success(`removed ${id}`);
      refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  const columns = [
    {
      key: 'tags', label: 'tag', sortable: true,
      accessor: (i) => i.tags[0] || '',
      render: (i) => {
        if (i.dangling) return <span className="font-mono text-[11px] text-warn">⌀ dangling</span>;
        return (
          <span className="font-mono text-[11.5px] text-text-bright truncate inline-block max-w-[360px]">
            {i.tags[0]}
            {i.tags.length > 1 && <span className="text-text-faint"> +{i.tags.length - 1}</span>}
          </span>
        );
      },
    },
    {
      key: 'id', label: 'id', sortable: true, width: 'w-28',
      render: (i) => <span className="font-mono text-[11px] text-text-dim">{i.id}</span>,
    },
    {
      key: 'size', label: 'size', sortable: true, align: 'right', width: 'w-24',
      render: (i) => <span className="font-mono text-[11px] text-text">{formatBytes(i.size)}</span>,
    },
    {
      key: 'created', label: 'age', sortable: true, width: 'w-28',
      render: (i) => <span className="font-mono text-[11px] text-text-dim">{formatRelative(i.created)}</span>,
    },
    {
      key: 'usedBy', label: 'in use by', sortable: true,
      accessor: (i) => i.usedBy.length,
      render: (i) => i.usedBy.length === 0
        ? <span className="text-text-faint italic">unused</span>
        : <span className="font-mono text-[11px] text-info truncate inline-block max-w-[300px]" title={i.usedBy.join(', ')}>
            {i.usedBy.join(', ')}
          </span>,
    },
    {
      key: 'actions', label: '', width: 'w-16',
      render: (i) => (
        <button
          onClick={(e) => { e.stopPropagation(); removeImage(i.id); }}
          disabled={busy === i.id}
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
        <span><strong className="text-text">{totals.count}</strong> images</span>
        <span><strong className="text-text">{formatBytes(totals.bytes)}</strong> total</span>
        <span><strong className="text-warn">{totals.dangling}</strong> dangling</span>
        <span><strong className="text-text-dim">{totals.unused}</strong> unused</span>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => openPrune('dangling')} className="action-pill">
            <Sparkles size={11} /> prune dangling
          </button>
          <button onClick={() => openPrune('unused')} className="action-pill" title="prune all unused (including tagged)">
            <Sparkles size={11} /> prune unused
          </button>
        </div>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r) => r.id}
        defaultSort={{ key: 'size', dir: 'desc' }}
        searchKeys={['tags', 'id', 'usedBy']}
        toolbar={
          <Segmented value={filterMode} onChange={setFilterMode} options={[
            ['all', 'all'], ['used', 'in use'], ['unused', 'unused'], ['dangling', 'dangling'],
          ]} />
        }
      />

      <ConfirmDialog
        open={pruneOpen}
        onOpenChange={setPruneOpen}
        title={`Prune ${prunePreview?.mode === 'dangling' ? 'dangling' : 'unused'} images?`}
        description={
          prunePreview?.count === 0
            ? 'Nothing to prune.'
            : `${prunePreview?.count} images will be removed, reclaiming ${formatBytes(prunePreview?.bytes || 0)}.`
        }
        confirmLabel={`prune ${prunePreview?.count || 0}`}
        variant="danger"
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
