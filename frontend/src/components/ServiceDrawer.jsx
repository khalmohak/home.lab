import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import {
  X, ExternalLink, Copy, Play, Square, RotateCw, Power, PowerOff,
  RefreshCw, Pause, Activity, ScrollText, Terminal as TerminalIcon,
  FileCode, Cog, Eye, EyeOff, Pin, PinOff,
} from 'lucide-react';
import { cn } from '../lib/cn.js';
import { rewriteUrl } from '../lib/hosts.js';
import { useHost } from '../api.jsx';
import { servicesApi } from '../services/index.js';
import { Sheet, SheetClose, StatusBadge, LogStream, Terminal, CodeView, DockerIcon } from './ui/index.js';

// ─── small inline UI helpers (drawer-local) ───────────────────────────────
function CopyButton({ text, label = 'copy' }) {
  const [done, setDone] = React.useState(false);
  return (
    <button
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        } catch {
          toast.error('clipboard blocked');
        }
      }}
      className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 font-mono text-[10.5px] text-text-dim hover:text-text hover:border-border-strong transition-colors"
    >
      <Copy size={11} strokeWidth={1.6} />
      {done ? 'copied' : label}
    </button>
  );
}

function Field({ label, value, mono = true }) {
  if (value == null || value === '') return null;
  return (
    <div className="flex items-baseline gap-3 py-1.5 border-b border-border last:border-0">
      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer w-28 shrink-0">
        {label}
      </span>
      <span className={cn('flex-1 text-sm text-text break-all', mono && 'font-mono text-[12.5px]')}>
        {typeof value === 'object' ? JSON.stringify(value) : String(value)}
      </span>
    </div>
  );
}

function ActionButton({ icon: Icon, label, onClick, variant = 'default', loading, disabled }) {
  const variants = {
    default: 'border-border bg-surface text-text hover:border-border-strong hover:bg-surface-2',
    primary: 'border-info/40 bg-info/10 text-info hover:bg-info/15',
    danger:  'border-down/40 bg-down/10 text-down hover:bg-down/15',
    warn:    'border-warn/40 bg-warn/10 text-warn hover:bg-warn/15',
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-[12px] transition-all',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        variants[variant],
      )}
    >
      {loading ? <RefreshCw size={13} className="animate-spin" /> : Icon ? <Icon size={13} strokeWidth={1.7} /> : null}
      {label}
    </button>
  );
}

// ─── tabs ─────────────────────────────────────────────────────────────────

const DOCKER_ACTIONS = [
  { action: 'start',   label: 'start',   icon: Play,    variant: 'primary' },
  { action: 'restart', label: 'restart', icon: RotateCw,variant: 'primary' },
  { action: 'stop',    label: 'stop',    icon: Square,  variant: 'warn' },
  { action: 'pause',   label: 'pause',   icon: Pause,   variant: 'default' },
  { action: 'unpause', label: 'unpause', icon: Play,    variant: 'default' },
  { action: 'kill',    label: 'kill',    icon: X,       variant: 'danger', confirm: true },
];
const SYSTEMD_ACTIONS = [
  { action: 'start',   label: 'start',   icon: Play,    variant: 'primary' },
  { action: 'restart', label: 'restart', icon: RotateCw,variant: 'primary' },
  { action: 'stop',    label: 'stop',    icon: Square,  variant: 'warn' },
  { action: 'reload',  label: 'reload',  icon: RefreshCw,variant: 'default' },
  { action: 'enable',  label: 'enable',  icon: Power,   variant: 'default' },
  { action: 'disable', label: 'disable', icon: PowerOff,variant: 'default' },
];

function ActionsTab({ svc, onActionDone }) {
  const [busy, setBusy] = React.useState(null);
  const actions = svc.kind === 'docker' ? DOCKER_ACTIONS : SYSTEMD_ACTIONS;

  const run = async (a) => {
    if (a.confirm && !confirm(`${a.label} ${svc.name}?`)) return;
    setBusy(a.action);
    try {
      await servicesApi.runAction(svc.id, a.action);
      toast.success(`${a.label} → ok`);
      onActionDone?.();
    } catch (err) {
      toast.error(`${a.label}: ${err.message}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <SectionTitle>{svc.kind} actions</SectionTitle>
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <ActionButton
              key={a.action}
              icon={a.icon}
              label={a.label}
              variant={a.variant}
              loading={busy === a.action}
              disabled={busy != null && busy !== a.action}
              onClick={() => run(a)}
            />
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-dashed border-border bg-surface/40 p-3.5 font-mono text-[11px] text-text-dim leading-relaxed">
        <span className="text-text-faint">$</span> actions hit the live system immediately.{' '}
        <span className="text-text-faint">no auth</span>, no confirmation step except for{' '}
        <span className="text-down">kill</span>.
      </div>
    </div>
  );
}

function ConfigTab({ id, open }) {
  const [data, setData] = React.useState(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    servicesApi.getConfig(id)
      .then(setData)
      .catch((err) => setData({ error: err.message }))
      .finally(() => setLoading(false));
  }, [id, open]);

  if (loading) return <div className="font-mono text-xs text-text-dimmer p-6 text-center">loading…</div>;
  if (!data)   return null;
  if (data.error) {
    return (
      <div className="rounded-md border border-warn/25 bg-warn/5 px-3 py-2 font-mono text-xs text-warn">
        {data.error}
      </div>
    );
  }
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 mb-3">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-text-dimmer">source</span>
        <code className="flex-1 font-mono text-[11.5px] text-text-dim truncate">{data.source}</code>
        {data.content && <CopyButton text={data.content} />}
      </div>
      {data.note && (
        <div className="mb-3 rounded-md border border-border bg-surface px-3 py-2 font-mono text-[11px] text-text-dim">
          {data.note}
        </div>
      )}
      <div className="flex-1 min-h-0">
        <CodeView value={data.content} language={data.language} />
      </div>
    </div>
  );
}

function StatusTab({ svc, onSaved }) {
  const [form, setForm] = React.useState({
    display_name: svc.meta?.display_name || '',
    category:     svc.meta?.category || '',
    description:  svc.meta?.description || svc.description || '',
    url:          svc.meta?.url || '',
    hidden:       !!svc.meta?.hidden,
    pinned:       svc.meta?.pinned || 0,
  });
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        display_name: form.display_name || null,
        category:     form.category || null,
        description:  form.description || null,
        url:          form.url || null,
        hidden:       form.hidden,
        pinned:       form.pinned,
      };
      await servicesApi.updateMeta(svc.id, body);
      toast.success('saved');
      onSaved?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-xs text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none transition-all';

  return (
    <div className="space-y-5">
      <section>
        <SectionTitle>live</SectionTitle>
        <div className="rounded-lg border border-border surface-card p-3">
          <Field label="id"        value={svc.id} />
          <Field label="kind"      value={svc.kind} />
          <Field label="ref"       value={svc.ref} />
          <Field label="status"    value={svc.status} />
          {svc.kind === 'docker' && (
            <>
              <Field label="image"   value={svc.detail?.image} />
              <Field label="state"   value={svc.detail?.status} />
              <Field label="health"  value={svc.detail?.health} />
            </>
          )}
          {svc.kind === 'systemd' && (
            <>
              <Field label="active"  value={svc.detail?.active} />
              <Field label="sub"     value={svc.detail?.sub} />
              <Field label="desc"    value={svc.detail?.description} />
            </>
          )}
          {svc.url && (
            <div className="flex items-center gap-2 mt-2 pt-2 border-t border-border">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer w-28 shrink-0">url</span>
              <code className="flex-1 font-mono text-[12px] text-info truncate">{svc.url}</code>
              <CopyButton text={svc.url} />
              <a
                href={svc.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-info/40 bg-info/10 px-2 py-1 font-mono text-[10.5px] text-info hover:bg-info/15 transition-colors"
              >
                <ExternalLink size={11} />
                open
              </a>
            </div>
          )}
        </div>
      </section>

      <section>
        <SectionTitle>customize</SectionTitle>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">display name</div>
            <input
              className={inputCls}
              value={form.display_name}
              onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value }))}
              placeholder={svc.name}
            />
          </label>
          <label className="block">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">category</div>
            <input
              className={inputCls}
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              placeholder={svc.category}
            />
          </label>
          <label className="block md:col-span-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">description</div>
            <input
              className={inputCls}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="—"
            />
          </label>
          <label className="block md:col-span-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">url override</div>
            <input
              className={inputCls}
              value={form.url}
              onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
              placeholder={svc.url || 'http://localhost:PORT'}
            />
          </label>
          <button
            onClick={() => setForm((f) => ({ ...f, hidden: !f.hidden }))}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-[12px] transition-all',
              form.hidden
                ? 'border-mute/40 bg-mute/10 text-text'
                : 'border-border bg-surface text-text-dim hover:text-text',
            )}
          >
            {form.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
            {form.hidden ? 'hidden from overview' : 'visible'}
          </button>
          <button
            onClick={() => setForm((f) => ({ ...f, pinned: f.pinned ? 0 : 1 }))}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-[12px] transition-all',
              form.pinned
                ? 'border-info/40 bg-info/10 text-info'
                : 'border-border bg-surface text-text-dim hover:text-text',
            )}
          >
            {form.pinned ? <Pin size={13} /> : <PinOff size={13} />}
            {form.pinned ? 'pinned' : 'not pinned'}
          </button>
        </div>
        <div className="mt-4 flex justify-end">
          <ActionButton
            icon={Cog}
            label={saving ? 'saving…' : 'save changes'}
            variant="primary"
            loading={saving}
            onClick={save}
          />
        </div>
      </section>
    </div>
  );
}

function SectionTitle({ children }) {
  return (
    <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim mb-2.5 flex items-center gap-3 before:content-['//'] before:text-text-faint">
      <span>{children}</span>
      <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
    </div>
  );
}

// ─── main drawer ──────────────────────────────────────────────────────────
const TABS = [
  { id: 'status',  label: 'status',  icon: Activity },
  { id: 'logs',    label: 'logs',    icon: ScrollText },
  { id: 'actions', label: 'actions', icon: Cog },
  { id: 'config',  label: 'config',  icon: FileCode },
  { id: 'shell',   label: 'shell',   icon: TerminalIcon },
];

export function ServiceDrawer({ svc, open, onClose, onChanged }) {
  const [tab, setTab] = React.useState('status');
  const { activeHost } = useHost();
  React.useEffect(() => { if (open) setTab('status'); }, [open, svc?.id]);

  if (!svc) return null;
  const href = svc.url ? rewriteUrl(svc.url, activeHost?.base) : null;

  const drawerHeader = (
    <header className="flex items-start justify-between gap-4 px-6 py-4 border-b border-border">
      <div className="flex items-start gap-3 min-w-0">
        <div className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-surface shrink-0">
          <StatusBadge status={svc.status} variant="dot" />
        </div>
        <div className="min-w-0">
          <h2 className="font-mono text-base text-text-bright tracking-tight truncate">{svc.name}</h2>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-text-dim">
            <span className="inline-flex items-center gap-1">
              {svc.kind === 'docker'
                ? <DockerIcon size={11} className="text-info" />
                : svc.kind === 'systemd'
                  ? <Cog size={11} strokeWidth={1.7} className="text-text-dim" />
                  : null}
              {svc.kind}
            </span>
            <span className="text-text-faint">·</span>
            <span className="truncate">{svc.ref}</span>
            <span className="text-text-faint">·</span>
            <StatusBadge status={svc.status} variant="tag" />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-info/40 bg-info/10 px-2.5 py-1.5 font-mono text-[11px] text-info hover:bg-info/15 transition-colors"
          >
            <ExternalLink size={12} />
            open
          </a>
        )}
        <SheetClose asChild>
          <button className="grid h-8 w-8 place-items-center rounded-md border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong transition-colors">
            <X size={14} />
          </button>
        </SheetClose>
      </div>
    </header>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose?.()}
      title={svc.name}
      description={`Inspect and control ${svc.name}. ${svc.kind} ${svc.ref}, currently ${svc.status}.`}
      header={drawerHeader}
      size="md"
    >
      <Tabs.Root value={tab} onValueChange={setTab} className="flex-1 flex flex-col min-h-0">
        <Tabs.List className="flex gap-1 px-6 pt-3 border-b border-border">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <Tabs.Trigger
                key={t.id}
                value={t.id}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-2 font-mono text-[12px] tracking-[0.04em] border-b-2 -mb-px transition-colors',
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

        <div className="flex-1 min-h-0 overflow-hidden px-6 py-5">
          <Tabs.Content value="status" className="h-full overflow-y-auto -mx-1 px-1 outline-none">
            <StatusTab svc={svc} onSaved={onChanged} />
          </Tabs.Content>
          <Tabs.Content value="logs" className="h-full outline-none">
            <LogStream
              url={servicesApi.logsUrl(svc.id, { tail: 500, follow: true })}
              open={open && tab === 'logs'}
            />
          </Tabs.Content>
          <Tabs.Content value="actions" className="h-full overflow-y-auto -mx-1 px-1 outline-none">
            <ActionsTab svc={svc} onActionDone={onChanged} />
          </Tabs.Content>
          <Tabs.Content value="config" className="h-full outline-none">
            <ConfigTab id={svc.id} open={open && tab === 'config'} />
          </Tabs.Content>
          <Tabs.Content value="shell" className="h-full outline-none">
            {open && tab === 'shell' ? (
              <Terminal url={servicesApi.shellUrl(svc.id)} />
            ) : null}
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </Sheet>
  );
}
