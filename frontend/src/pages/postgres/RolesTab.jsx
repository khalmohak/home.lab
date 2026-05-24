import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { Plus, RefreshCw, Trash2, KeyRound, X } from 'lucide-react';
import { postgresApi } from '../../services/index.js';
import { DataTable, ConfirmDialog, Skeleton, Tag } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

const ATTR_LABELS = {
  is_superuser:    'SUPERUSER',
  can_createdb:    'CREATEDB',
  can_createrole:  'CREATEROLE',
  can_login:       'LOGIN',
  can_replication: 'REPLICATION',
};

export function RolesTab() {
  const [rows, setRows] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [showCreate, setShowCreate] = React.useState(false);
  const [editTarget, setEditTarget] = React.useState(null);
  const [dropTarget, setDropTarget] = React.useState(null);

  const load = React.useCallback(() => {
    postgresApi.roles().then(setRows).catch((e) => setError(e.message));
  }, []);
  React.useEffect(() => { load(); }, [load]);

  if (error) return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;
  if (!rows)  return <Skeleton className="h-64 w-full" />;

  const columns = [
    { key: 'name', label: 'name', sortable: true,
      render: (r) => <span className="text-text-bright">{r.name}</span> },
    {
      key: 'flags', label: 'attributes',
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {Object.entries(ATTR_LABELS).map(([k, label]) =>
            r[k] ? <Tag key={k} variant={k === 'is_superuser' ? 'down' : k === 'can_login' ? 'up' : 'default'}>{label}</Tag> : null
          )}
        </div>
      ),
    },
    {
      key: 'member_of', label: 'member of',
      render: (r) => {
        const members = Array.isArray(r.member_of)
          ? r.member_of
          : typeof r.member_of === 'string'
            // pg sometimes returns a raw "{a,b}" literal — parse it.
            ? r.member_of.replace(/^\{|\}$/g, '').split(',').filter(Boolean)
            : [];
        return members.length
          ? <div className="flex flex-wrap gap-1">{members.map((m) => <Tag key={m} variant="muted">{m}</Tag>)}</div>
          : <span className="text-text-faint">—</span>;
      },
    },
    {
      key: 'actions', label: '', width: 'w-44',
      render: (r) => (
        <div className="flex items-center gap-1 justify-end">
          <SmallBtn icon={KeyRound} label="edit" onClick={() => setEditTarget(r)} />
          <SmallBtn icon={Trash2} label="drop" variant="danger" onClick={() => setDropTarget(r)} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] text-text-dim">{rows.length} roles</span>
        <div className="flex gap-2">
          <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
          <button onClick={() => setShowCreate(true)} className="action-pill action-primary">
            <Plus size={12} /> create role
          </button>
        </div>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.name}
        defaultSort={{ key: 'name', dir: 'asc' }}
      />

      <RoleForm
        mode="create"
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onSaved={load}
      />
      <RoleForm
        mode="edit"
        role={editTarget}
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={load}
      />
      <ConfirmDialog
        open={!!dropTarget}
        onOpenChange={(o) => !o && setDropTarget(null)}
        title={`Drop role "${dropTarget?.name}"?`}
        description="DROP ROLE will fail if the role still owns objects. Reassign or drop those first."
        confirmLabel="drop"
        variant="danger"
        typedConfirmation={dropTarget?.name}
        onConfirm={async () => {
          try { await postgresApi.dropRole(dropTarget.name); toast.success(`dropped ${dropTarget.name}`); load(); }
          catch (e) { toast.error(e.message); throw e; }
        }}
      />
    </div>
  );
}

function SmallBtn({ icon: Icon, label, onClick, variant = 'default' }) {
  const cls = {
    default: 'border-border bg-surface text-text-dim hover:text-text',
    danger:  'border-down/30 bg-down/5 text-down hover:bg-down/15',
  }[variant];
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
      className={cn('inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10.5px] transition-all', cls)}
    >
      {Icon && <Icon size={10} />}{label}
    </button>
  );
}

function RoleForm({ mode, role, open, onClose, onSaved }) {
  const [name, setName] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [attrs, setAttrs] = React.useState({
    is_superuser: false, can_createdb: false, can_createrole: false,
    can_login: true, can_replication: false,
  });
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && role) {
      setName(role.name);
      setPassword('');
      setAttrs({
        is_superuser:    !!role.is_superuser,
        can_createdb:    !!role.can_createdb,
        can_createrole:  !!role.can_createrole,
        can_login:       !!role.can_login,
        can_replication: !!role.can_replication,
      });
    } else {
      setName(''); setPassword('');
      setAttrs({ is_superuser: false, can_createdb: false, can_createrole: false, can_login: true, can_replication: false });
    }
    setBusy(false);
  }, [open, mode, role?.name]);

  const submit = async () => {
    setBusy(true);
    try {
      if (mode === 'create') {
        if (!name) throw new Error('name required');
        await postgresApi.createRole({ name, password: password || undefined, attributes: attrs });
        toast.success(`created ${name}`);
      } else {
        await postgresApi.updateRole(role.name, { password: password || undefined, attributes: attrs });
        toast.success(`updated ${role.name}`);
      }
      onSaved?.();
      onClose?.();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  const inputCls = 'w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-sm text-text placeholder:text-text-dimmer focus:border-info outline-none transition-all';

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <Dialog.Title className="font-mono text-base text-text-bright tracking-tight">
                {mode === 'create' ? 'Create role' : `Edit role ${role?.name}`}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-text-dim">
                {mode === 'create' ? 'Maps directly to CREATE ROLE.' : 'Leave password blank to keep current.'}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text"><X size={14}/></button>
            </Dialog.Close>
          </div>

          <div className="space-y-3">
            {mode === 'create' && (
              <label className="block">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">name *</div>
                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="myuser" />
              </label>
            )}
            <label className="block">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">
                password {mode === 'edit' && '(leave blank to keep)'}
              </div>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} placeholder="…" />
            </label>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-2">attributes</div>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(ATTR_LABELS).map(([k, label]) => (
                  <label
                    key={k}
                    className={cn(
                      'flex items-center gap-2 rounded-md border px-3 py-1.5 cursor-pointer font-mono text-[12px] transition-colors',
                      attrs[k] ? 'border-info/40 bg-info/5 text-info' : 'border-border bg-surface text-text-dim hover:text-text',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={attrs[k]}
                      onChange={() => setAttrs((a) => ({ ...a, [k]: !a[k] }))}
                      className="accent-info"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text">cancel</button>
            </Dialog.Close>
            <button
              disabled={busy || (mode === 'create' && !name)}
              onClick={submit}
              className="rounded-md border border-info/40 bg-info/10 px-3.5 py-1.5 font-mono text-[12px] text-info hover:bg-info/15 disabled:opacity-50"
            >
              {busy ? '…' : mode === 'create' ? 'create' : 'save'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
