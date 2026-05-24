import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { X, Save, CheckCircle2, AlertTriangle, Play, Square, Download, RotateCw, FileCode, Layers, Terminal as TermIcon } from 'lucide-react';
import { Sheet, CodeEditor, LogStream, PageLoader } from '../../components/ui/index.js';
import { dockerApi, sseUrl } from '../../services/index.js';
import { cn } from '../../lib/cn.js';

const TABS = [
  { id: 'compose',  label: 'compose',  icon: FileCode },
  { id: 'services', label: 'services', icon: Layers },
  { id: 'output',   label: 'output',   icon: TermIcon },
];

export function StackDrawer({ id, open, onClose, initialTab = 'compose', onMutated }) {
  const [tab, setTab] = React.useState(initialTab);
  const [stack, setStack] = React.useState(null);
  const [content, setContent] = React.useState('');
  const [original, setOriginal] = React.useState('');
  const [validation, setValidation] = React.useState(null);
  const [saving, setSaving] = React.useState(false);
  const [actionRunning, setActionRunning] = React.useState(null); // {action}

  React.useEffect(() => {
    if (!open) return;
    // Initial tab may be "action:up" — in that case run the action and route
    // to the output tab.
    if (initialTab.startsWith('action:')) {
      const action = initialTab.slice('action:'.length);
      setTab('output');
      setActionRunning({ action, key: Date.now() });
    } else {
      setTab(initialTab);
      setActionRunning(null);
    }
  }, [open, initialTab, id]);

  React.useEffect(() => {
    if (!open || !id) return;
    let cancelled = false;
    setStack(null); setContent(''); setOriginal(''); setValidation(null);
    dockerApi.getStackFile(id)
      .then((d) => {
        if (cancelled) return;
        setStack(d);
        setContent(d.content);
        setOriginal(d.content);
      })
      .catch((e) => { if (!cancelled) toast.error(e.message); });
    return () => { cancelled = true; };
  }, [open, id]);

  const dirty = content !== original;

  const validate = async () => {
    setValidation({ pending: true });
    try {
      const r = await dockerApi.validateStack(id, content);
      setValidation(r);
    } catch (e) {
      setValidation({ ok: false, error: e.message });
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await dockerApi.putStackFile(id, content);
      setOriginal(content);
      setValidation({ ok: true });
      toast.success('compose file saved');
      onMutated?.();
    } catch (e) {
      toast.error(e.message);
      setValidation({ ok: false, error: e.message });
    } finally {
      setSaving(false);
    }
  };

  const runAction = (action) => {
    setTab('output');
    setActionRunning({ action, key: Date.now() });
  };

  const title = stack?.name || id?.slice(0, 24) || '';

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="xl"
      closeOnInteractOutside={false}
      header={
        <header className="flex items-center justify-between gap-4 px-6 py-3 border-b border-border">
          <div className="flex items-center gap-3 min-w-0">
            <span className={cn(
              'inline-flex items-center gap-1.5 font-mono text-[11px]',
              stack?.running ? 'text-up' : 'text-text-dim',
            )}>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
              {stack?.running ? 'up' : 'down'}
            </span>
            <h2 className="font-mono text-base text-text-bright tracking-tight truncate">{title}</h2>
            {stack?.hostPath && (
              <span className="font-mono text-[10.5px] text-text-dim truncate" title={stack.hostPath}>
                {stack.hostPath}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <ActionBtn icon={Play}     label="up"        onClick={() => runAction('up')}       variant="up" />
            <ActionBtn icon={Download} label="pull"      onClick={() => runAction('pull')} />
            <ActionBtn icon={RotateCw} label="recreate"  onClick={() => runAction('recreate')} />
            <ActionBtn icon={Square}   label="down"      onClick={() => runAction('down')}     variant="warn" />
            <div className="mx-1 h-5 w-px bg-border" />
            <Dialog.Close asChild>
              <button className="grid h-8 w-8 place-items-center rounded-md border border-border bg-surface text-text-dim hover:text-text">
                <X size={14} />
              </button>
            </Dialog.Close>
          </div>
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

        <Tabs.Content value="compose" className="flex-1 min-h-0 flex flex-col outline-none">
          <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-border bg-surface/40">
            <div className="flex items-center gap-2 font-mono text-[11px] text-text-dim">
              {dirty
                ? <span className="text-warn">● unsaved</span>
                : <span className="text-text-dimmer">clean</span>}
              {validation?.pending && <span className="text-text-dim">validating…</span>}
              {validation?.ok === true && (
                <span className="text-up inline-flex items-center gap-1"><CheckCircle2 size={11} /> valid</span>
              )}
              {validation?.ok === false && (
                <span className="text-down inline-flex items-center gap-1 truncate max-w-[420px]" title={validation.error}>
                  <AlertTriangle size={11} /> {(validation.error || '').split('\n')[0] || 'invalid'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={validate} className="action-pill">validate</button>
              <button
                onClick={save}
                disabled={!dirty || saving}
                className="action-pill action-primary"
              >
                <Save size={11} /> {saving ? 'saving…' : 'save'}
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            {stack ? (
              <CodeEditor
                value={content}
                onChange={(v) => setContent(v ?? '')}
                path={stack.hostPath || 'docker-compose.yml'}
                language="yaml"
                height="100%"
              />
            ) : (
              <PageLoader label="loading compose file…" minHeight="40vh" />
            )}
          </div>
        </Tabs.Content>

        <Tabs.Content value="services" className="flex-1 min-h-0 overflow-auto p-4 outline-none">
          {stack ? <ServicesView stack={stack} /> : <PageLoader label="loading…" minHeight="40vh" />}
        </Tabs.Content>

        <Tabs.Content value="output" className="flex-1 min-h-0 flex flex-col outline-none">
          {actionRunning ? (
            <ActionStream
              key={actionRunning.key}
              stackId={id}
              action={actionRunning.action}
              onDone={() => onMutated?.()}
            />
          ) : (
            <div className="flex-1 grid place-items-center text-text-faint font-mono text-xs">
              pick an action above to stream output here.
            </div>
          )}
        </Tabs.Content>
      </Tabs.Root>
    </Sheet>
  );
}

function ActionBtn({ icon: Icon, label, onClick, variant }) {
  const cls = variant === 'warn' ? 'hover:border-warn/40 hover:text-warn'
            : variant === 'up'   ? 'hover:border-up/40 hover:text-up'
            : '';
  return (
    <button onClick={onClick} title={label} className={cn('action-pill', cls)}>
      <Icon size={11} /> {label}
    </button>
  );
}

function ServicesView({ stack }) {
  if (!stack) return null;
  if (!stack.services?.length) {
    return <div className="text-text-faint italic font-mono text-xs">stack is down — no live containers to show.</div>;
  }
  return (
    <div className="space-y-2 font-mono text-[11.5px]">
      {stack.services.map((s) => (
        <div key={s.container} className="rounded-md border border-border bg-surface px-3 py-2">
          <div className="flex items-center justify-between gap-3 mb-1">
            <span className="text-text-bright">{s.name}</span>
            <span className={cn(
              'text-[10px] uppercase tracking-wider',
              s.state === 'running' ? 'text-up' : 'text-down',
            )}>{s.state}</span>
          </div>
          <div className="text-text-dim text-[10.5px] truncate">{s.image}</div>
          <div className="text-text-dimmer text-[10px] mt-1">{s.status} · container: {s.container}</div>
        </div>
      ))}
    </div>
  );
}

function ActionStream({ stackId, action, onDone }) {
  const url = React.useMemo(
    () => dockerApi.stackActionStreamUrl(stackId, action),
    [stackId, action],
  );
  const [, setBump] = React.useState(0);
  // LogStream calls onError; otherwise it streams stdout/stderr.
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="px-4 py-2 border-b border-border bg-surface/40 font-mono text-[11px] text-text-dim">
        ▶ <span className="text-text-bright">docker compose {action}</span>
      </div>
      <div className="flex-1 min-h-0 p-3">
        <LogStream
          url={url}
          open
          onError={() => {}}
        />
      </div>
    </div>
  );
}
