import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import {
  Activity, FileCode, ScrollText, Cog, Play, Square, RotateCw, Power, PowerOff,
  RefreshCw, Lock, Unlock, Trash2, Save, X,
} from 'lucide-react';
import { systemdApi, servicesApi } from '../../services/index.js';
import {
  Sheet, StatusBadge, LogStream, CodeEditor, ConfirmDialog, Skeleton, Tag,
} from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

// Detail sheet for any systemd unit. Tabs: status / file / logs / actions.
// Status maps property-bag from systemctl-show into a readable table.
export function UnitDetailSheet({ unit, open, onClose, onChanged }) {
  const [tab, setTab] = React.useState('status');
  const [detail, setDetail] = React.useState(null);
  const [error, setError] = React.useState(null);

  const load = React.useCallback(() => {
    if (!unit) return;
    setDetail(null); setError(null);
    systemdApi.unit(unit).then(setDetail).catch((e) => setError(e.message));
  }, [unit]);

  React.useEffect(() => { if (open && unit) { setTab('status'); load(); } }, [open, unit, load]);

  if (!unit) return null;

  const headerStatus = detail?.status || 'unknown';

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose?.()}
      size="lg"
      title={unit}
      description={`systemd unit ${unit}`}
      header={
        <header className="flex items-start justify-between gap-4 px-6 py-3 border-b border-border">
          <div className="flex items-start gap-3 min-w-0">
            <div className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-surface shrink-0">
              <StatusBadge status={headerStatus} variant="dot" />
            </div>
            <div className="min-w-0">
              <h2 className="font-mono text-base text-text-bright tracking-tight truncate">{unit}</h2>
              <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-text-dim">
                {detail?.active && <span>{detail.active}/{detail.sub}</span>}
                {detail?.unitFile && (
                  <>
                    <span className="text-text-faint">·</span>
                    <Tag variant={
                      detail.unitFile === 'enabled' ? 'up' :
                      detail.unitFile === 'masked'  ? 'down' :
                      detail.unitFile === 'static'  ? 'muted' : 'default'
                    }>{detail.unitFile}</Tag>
                  </>
                )}
                {detail?.mainPID && (
                  <>
                    <span className="text-text-faint">·</span>
                    <span>pid {detail.mainPID}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="row-action"><X size={14}/></button>
        </header>
      }
    >
      <Tabs.Root value={tab} onValueChange={setTab} className="flex-1 flex flex-col min-h-0">
        <Tabs.List className="flex gap-1 px-6 pt-3 border-b border-border">
          {[
            { id: 'status',  label: 'status',  icon: Activity },
            { id: 'file',    label: 'file',    icon: FileCode },
            { id: 'logs',    label: 'logs',    icon: ScrollText },
            { id: 'actions', label: 'actions', icon: Cog },
          ].map((t) => {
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
                <Icon size={12} strokeWidth={1.7} /> {t.label}
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>

        <div className="flex-1 min-h-0 overflow-hidden px-6 py-5">
          <Tabs.Content value="status" className="h-full overflow-y-auto outline-none">
            {error && <ErrorBox error={error} />}
            {!detail && !error && <Skeleton className="h-32 w-full" />}
            {detail && <StatusBlock detail={detail} />}
          </Tabs.Content>

          <Tabs.Content value="file" className="h-full outline-none">
            <FileEditor unit={unit} onChanged={() => { onChanged?.(); load(); }} />
          </Tabs.Content>

          <Tabs.Content value="logs" className="h-full outline-none">
            <LogStream
              url={servicesApi.logsUrl(`unit:${unit}`, { tail: 500, follow: true })}
              open={open && tab === 'logs'}
            />
          </Tabs.Content>

          <Tabs.Content value="actions" className="h-full overflow-y-auto outline-none">
            <ActionsPanel unit={unit} detail={detail} onChanged={() => { onChanged?.(); load(); }} onClose={onClose} />
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </Sheet>
  );
}

function StatusBlock({ detail }) {
  return (
    <div className="space-y-1.5 font-mono text-[12px]">
      <Row k="description"        v={detail.description} />
      <Row k="active / sub"       v={`${detail.active} / ${detail.sub}`} />
      <Row k="unit file state"    v={detail.unitFile} />
      <Row k="type"               v={detail.type} />
      <Row k="restart"            v={detail.restart} />
      <Row k="user"               v={detail.user} />
      <Row k="working directory"  v={detail.workingDirectory} />
      <Row k="exec start"         v={detail.execStart && detail.execStart.split(' ; ')[0]} mono code />
      <Row k="main pid"           v={detail.mainPID} />
      <Row k="started"            v={detail.execMainStartTimestamp} />
      <Row k="fragment path"      v={detail.fragmentPath} mono />
      {detail.after?.length    > 0 && <Row k="after"    v={detail.after.join(' ')} />}
      {detail.wantedBy?.length > 0 && <Row k="wantedBy" v={detail.wantedBy.join(' ')} />}
      {detail.wants?.length    > 0 && <Row k="wants"    v={detail.wants.join(' ')} />}
    </div>
  );
}

function Row({ k, v, mono, code }) {
  if (v == null || v === '') return null;
  return (
    <div className="flex items-baseline gap-3 py-1 border-b border-border/40">
      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer w-36 shrink-0">{k}</span>
      <span className={cn(
        'flex-1 text-sm break-all',
        mono || code ? 'font-mono text-[12px]' : '',
        code ? 'text-info' : 'text-text',
      )}>{String(v)}</span>
    </div>
  );
}

function FileEditor({ unit, onChanged }) {
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [draft, setDraft] = React.useState(null);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(() => {
    setData(null); setError(null); setDraft(null);
    systemdApi.unitFile(unit).then((d) => { setData(d); setDraft(d.content); })
      .catch((e) => setError(e.message));
  }, [unit]);
  React.useEffect(() => { load(); }, [load]);

  const save = async ({ restart }) => {
    setSaving(true);
    try {
      await systemdApi.saveUnitFile(unit, draft, restart);
      toast.success(`saved ${unit}${restart ? ' + restart' : ''}`);
      onChanged?.();
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Skeleton className="h-64 w-full" />;
  const dirty = draft != null && draft !== data.content;
  const inEtc = data.fragmentPath?.startsWith('/etc/');

  return (
    <div className="flex flex-col h-full gap-3">
      <div className="flex items-center gap-3 flex-wrap">
        <code className="font-mono text-[11.5px] text-text-dim truncate">{data.fragmentPath}</code>
        {!inEtc && (
          <Tag variant="warn">
            saving will create an override copy in /etc/systemd/system
          </Tag>
        )}
        <div className="flex-1" />
        <button
          onClick={() => save({ restart: false })}
          disabled={saving || !dirty}
          className="action-pill action-primary disabled:opacity-40"
        >
          {saving ? <RefreshCw size={11} className="animate-spin" /> : <Save size={11} />} save + reload
        </button>
        <button
          onClick={() => save({ restart: true })}
          disabled={saving || !dirty}
          className="action-pill disabled:opacity-40"
        >
          save + restart
        </button>
      </div>

      <div className="flex-1 min-h-0">
        <CodeEditor value={draft || ''} onChange={setDraft} path={data.fragmentPath} />
      </div>

      {data.dropIns?.length > 0 && (
        <details className="rounded-lg border border-border bg-surface/40 px-3 py-2">
          <summary className="cursor-pointer font-mono text-[11px] text-text-dim">
            {data.dropIns.length} drop-in{data.dropIns.length > 1 ? 's' : ''} (read-only)
          </summary>
          <div className="mt-2 space-y-2">
            {data.dropIns.map((d) => (
              <div key={d.path}>
                <code className="font-mono text-[11px] text-text-dim">{d.path}</code>
                <pre className="mt-1 rounded-md border border-border bg-bg p-2 font-mono text-[11px] text-text whitespace-pre-wrap break-all">{d.content}</pre>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

const SYSTEMD_ACTIONS = [
  { action: 'start',    label: 'start',     icon: Play,     variant: 'primary' },
  { action: 'restart',  label: 'restart',   icon: RotateCw, variant: 'primary' },
  { action: 'reload',   label: 'reload',    icon: RefreshCw,variant: 'default' },
  { action: 'stop',     label: 'stop',      icon: Square,   variant: 'warn' },
  { action: 'enable',   label: 'enable',    icon: Power,    variant: 'default' },
  { action: 'disable',  label: 'disable',   icon: PowerOff, variant: 'default' },
];

function ActionsPanel({ unit, detail, onChanged, onClose }) {
  const [busy, setBusy] = React.useState(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const masked = detail?.unitFile === 'masked';
  const inEtc = detail?.fragmentPath?.startsWith('/etc/');

  const run = async (action) => {
    setBusy(action);
    try { await systemdApi.unitAction(unit, action); toast.success(`${action} → ok`); onChanged?.(); }
    catch (e) { toast.error(`${action}: ${e.message}`); }
    finally { setBusy(null); }
  };

  const variantCls = {
    default: 'border-border bg-surface text-text hover:border-border-strong',
    primary: 'border-info/40 bg-info/10 text-info hover:bg-info/15',
    warn:    'border-warn/40 bg-warn/10 text-warn hover:bg-warn/15',
    danger:  'border-down/40 bg-down/10 text-down hover:bg-down/15',
  };

  return (
    <div className="space-y-5">
      <Section title="lifecycle">
        <div className="flex flex-wrap gap-2">
          {SYSTEMD_ACTIONS.map((a) => {
            const Icon = a.icon;
            return (
              <button
                key={a.action}
                onClick={() => run(a.action)}
                disabled={busy === a.action}
                className={cn(
                  'inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-[12px] transition-all disabled:opacity-40',
                  variantCls[a.variant],
                )}
              >
                {busy === a.action ? <RefreshCw size={13} className="animate-spin" /> : <Icon size={13} />}
                {a.label}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="mask">
        <div className="flex items-center gap-3">
          <button
            onClick={() => run(masked ? 'unmask' : 'mask')}
            disabled={busy != null}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-[12px] transition-all disabled:opacity-40',
              masked ? variantCls.primary : variantCls.warn,
            )}
          >
            {masked ? <Unlock size={13} /> : <Lock size={13} />}
            {masked ? 'unmask' : 'mask'}
          </button>
          <p className="font-mono text-[11px] text-text-dim leading-relaxed">
            {masked
              ? 'Currently masked — symlinked to /dev/null. Click unmask to allow starting again.'
              : 'Masking links the unit to /dev/null so it can never start (even as a dependency). Stronger than disable.'}
          </p>
        </div>
      </Section>

      {inEtc && (
        <Section title="danger">
          <button
            onClick={() => setConfirmDelete(true)}
            disabled={busy != null}
            className="inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-[12px] border-down/40 bg-down/10 text-down hover:bg-down/15 transition-all disabled:opacity-40"
          >
            <Trash2 size={13} /> delete unit file
          </button>
          <p className="mt-2 font-mono text-[11px] text-text-dim leading-relaxed">
            Removes <code className="text-info">{detail?.fragmentPath}</code> and runs daemon-reload. /lib units are protected.
          </p>
        </Section>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(o) => !o && setConfirmDelete(false)}
        title={`Delete ${unit}?`}
        description="Stops the unit, disables it, removes the file from /etc/systemd/system, and runs daemon-reload."
        confirmLabel="delete"
        variant="danger"
        typedConfirmation={unit}
        onConfirm={async () => {
          try {
            await systemdApi.deleteUnit(unit);
            toast.success(`deleted ${unit}`);
            onChanged?.();
            onClose?.();
          } catch (e) { toast.error(e.message); throw e; }
        }}
      />
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim mb-2.5 flex items-center gap-3 before:content-['//'] before:text-text-faint">
        <span>{title}</span>
        <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
      </div>
      {children}
    </section>
  );
}

function ErrorBox({ error }) {
  return <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>;
}
