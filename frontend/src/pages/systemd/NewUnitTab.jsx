import React from 'react';
import { toast } from 'sonner';
import { Plus, RefreshCw, AlertCircle } from 'lucide-react';
import { systemdApi } from '../../services/index.js';
import { CodeEditor, KeyValueEditor } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';

const RESTART_OPTS    = ['no', 'on-failure', 'on-success', 'on-abnormal', 'always'];
const SERVICE_TYPES   = ['simple', 'exec', 'forking', 'oneshot', 'notify', 'idle'];
const WANTED_BY_OPTS  = ['multi-user.target', 'default.target', 'graphical.target', 'timers.target'];

export function NewUnitTab() {
  const [spec, setSpec] = React.useState({
    name: 'myjob.service',
    description: '',
    type: 'simple',
    user: 'mohak',
    workingDirectory: '/home/mohak',
    execStart: '',
    restart: 'on-failure',
    restartSec: '5',
    environment: [],
    wantedBy: 'multi-user.target',
    onCalendar: '',
    onBootSec: '',
    onUnitActiveSec: '',
    persistent: false,
    activates: '',
    after: 'network.target',
    enable: true,
    start: false,
  });
  const [preview, setPreview] = React.useState('');
  const [previewError, setPreviewError] = React.useState(null);
  const [creating, setCreating] = React.useState(false);

  const isTimer = spec.name.endsWith('.timer');

  // Debounced live preview as the user fills in the form.
  React.useEffect(() => {
    const t = setTimeout(() => {
      systemdApi.preview(spec)
        .then((r) => { setPreview(r.content); setPreviewError(null); })
        .catch((e) => { setPreviewError(e.message); });
    }, 200);
    return () => clearTimeout(t);
  }, [spec]);

  const set = (patch) => setSpec((s) => ({ ...s, ...patch }));

  const create = async () => {
    setCreating(true);
    try {
      const result = await systemdApi.createUnit(spec);
      toast.success(`created ${result.name}${spec.enable ? ' + enabled' : ''}${spec.start ? ' + started' : ''}`);
    } catch (e) { toast.error(e.message); }
    finally { setCreating(false); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <section className="space-y-4">
        <Group title="basics">
          <FieldRow>
            <Field label="unit name">
              <input
                value={spec.name}
                onChange={(e) => set({ name: e.target.value })}
                className={inputCls}
                placeholder="myjob.service or daily-backup.timer"
              />
            </Field>
            <Field label="description">
              <input
                value={spec.description}
                onChange={(e) => set({ description: e.target.value })}
                className={inputCls}
              />
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label="after (deps)">
              <input
                value={spec.after}
                onChange={(e) => set({ after: e.target.value })}
                className={inputCls}
                placeholder="network.target"
              />
            </Field>
            <Field label="wantedBy">
              <select
                value={spec.wantedBy}
                onChange={(e) => set({ wantedBy: e.target.value })}
                className={inputCls}
              >
                {WANTED_BY_OPTS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </Field>
          </FieldRow>
        </Group>

        {!isTimer && (
          <Group title="service">
            <FieldRow>
              <Field label="type">
                <select value={spec.type} onChange={(e) => set({ type: e.target.value })} className={inputCls}>
                  {SERVICE_TYPES.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </Field>
              <Field label="restart policy">
                <select value={spec.restart} onChange={(e) => set({ restart: e.target.value })} className={inputCls}>
                  {RESTART_OPTS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </Field>
            </FieldRow>
            <FieldRow>
              <Field label="user">
                <input value={spec.user} onChange={(e) => set({ user: e.target.value })} className={inputCls} />
              </Field>
              <Field label="restart delay (s)">
                <input value={spec.restartSec} onChange={(e) => set({ restartSec: e.target.value })} className={inputCls} />
              </Field>
            </FieldRow>
            <Field label="working directory">
              <input value={spec.workingDirectory} onChange={(e) => set({ workingDirectory: e.target.value })} className={inputCls} />
            </Field>
            <Field label="exec start">
              <input
                value={spec.execStart}
                onChange={(e) => set({ execStart: e.target.value })}
                className={inputCls}
                placeholder="/usr/bin/node /home/mohak/myapp/server.js"
              />
            </Field>
            <Field label="environment variables">
              <KeyValueEditor
                value={spec.environment}
                onChange={(v) => set({ environment: v })}
                keyPlaceholder="VAR_NAME"
                valuePlaceholder="value"
              />
            </Field>
          </Group>
        )}

        {isTimer && (
          <Group title="timer">
            <Field label="on calendar (systemd OnCalendar=)">
              <input
                value={spec.onCalendar}
                onChange={(e) => set({ onCalendar: e.target.value })}
                className={inputCls}
                placeholder="daily, *-*-* 03:00:00, Mon..Fri 09:00"
              />
            </Field>
            <FieldRow>
              <Field label="on boot (e.g. 5min)">
                <input value={spec.onBootSec} onChange={(e) => set({ onBootSec: e.target.value })} className={inputCls} placeholder="5min" />
              </Field>
              <Field label="on unit active (e.g. 1h)">
                <input value={spec.onUnitActiveSec} onChange={(e) => set({ onUnitActiveSec: e.target.value })} className={inputCls} placeholder="1h" />
              </Field>
            </FieldRow>
            <FieldRow>
              <Field label="activates">
                <input value={spec.activates} onChange={(e) => set({ activates: e.target.value })} className={inputCls} placeholder="myjob.service" />
              </Field>
              <Field label="persistent">
                <label className={cn(
                  'inline-flex items-center gap-2 rounded-md border px-3 py-1.5 cursor-pointer font-mono text-[12px] transition-colors',
                  spec.persistent ? 'border-info/40 bg-info/5 text-info' : 'border-border bg-surface text-text-dim hover:text-text',
                )}>
                  <input type="checkbox" checked={spec.persistent} onChange={() => set({ persistent: !spec.persistent })} className="accent-info" />
                  catch-up after downtime
                </label>
              </Field>
            </FieldRow>
          </Group>
        )}

        <Group title="install behavior">
          <FieldRow>
            <Field label="">
              <label className={cn(
                'inline-flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer font-mono text-[12px] transition-colors',
                spec.enable ? 'border-info/40 bg-info/5 text-info' : 'border-border bg-surface text-text-dim hover:text-text',
              )}>
                <input type="checkbox" checked={spec.enable} onChange={() => set({ enable: !spec.enable })} className="accent-info" />
                enable (start on boot)
              </label>
            </Field>
            <Field label="">
              <label className={cn(
                'inline-flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer font-mono text-[12px] transition-colors',
                spec.start ? 'border-info/40 bg-info/5 text-info' : 'border-border bg-surface text-text-dim hover:text-text',
              )}>
                <input type="checkbox" checked={spec.start} onChange={() => set({ start: !spec.start })} className="accent-info" />
                start immediately after create
              </label>
            </Field>
          </FieldRow>
        </Group>

        <div className="flex justify-end">
          <button
            onClick={create}
            disabled={creating || !spec.name || (!isTimer && !spec.execStart) || (isTimer && !spec.activates)}
            className="inline-flex items-center gap-2 rounded-lg border border-info/40 bg-info/10 px-4 py-2 font-mono text-[12px] text-info hover:bg-info/15 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {creating ? <RefreshCw size={13} className="animate-spin" /> : <Plus size={13} />}
            create unit
          </button>
        </div>
      </section>

      <section className="lg:sticky lg:top-4 h-fit space-y-2">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim flex items-center gap-3 before:content-['//'] before:text-text-faint">
          <span>preview</span>
          <code className="text-info">{spec.name}</code>
          <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
        </div>
        {previewError && (
          <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4] flex items-start gap-2">
            <AlertCircle size={12} className="mt-0.5"/>{previewError}
          </div>
        )}
        <div className="h-[600px]">
          <CodeEditor value={preview} path={spec.name} language="ini"
            options={{ readOnly: true, lineNumbers: 'on', folding: false }}
          />
        </div>
        <p className="font-mono text-[10.5px] text-text-dimmer">
          $ writes to /etc/systemd/system/{spec.name}, then daemon-reload
        </p>
      </section>
    </div>
  );
}

function Group({ title, children }) {
  return (
    <section className="rounded-xl border border-border bg-surface/30 p-4">
      <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim mb-3 flex items-center gap-3 before:content-['//'] before:text-text-faint">
        <span>{title}</span>
        <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function FieldRow({ children }) {
  return <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{children}</div>;
}

function Field({ label, children }) {
  return (
    <label className="block">
      {label && (
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer mb-1.5">{label}</div>
      )}
      {children}
    </label>
  );
}

const inputCls = 'w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-xs text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none transition-all';
