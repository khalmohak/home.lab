import React from 'react';
import { toast } from 'sonner';
import {
  Settings as SettingsIcon, Save, RefreshCw, Eye, EyeOff, Trash2,
  Sparkles, Database, CheckCircle2, AlertCircle, Lock, Terminal as TerminalIcon,
} from 'lucide-react';
import { settingsApi } from '../services/index.js';
import { Skeleton, EmptyState } from '../components/ui/index.js';
import { cn } from '../lib/cn.js';

const GROUP_META = {
  openai:   { label: 'OpenAI',    icon: Sparkles, description: 'API key + base URL for the Ask AI feature. Compatible with any OpenAI-protocol provider.' },
  postgres: { label: 'Postgres',  icon: Database, description: 'Connection used by the Postgres Manager. Changing these recycles the connection pool.' },
  auth:     { label: 'Auth',      icon: Lock,     description: 'Dashboard-level login. Setting both username + password enables the login screen. Clearing either disables auth.' },
  terminal: { label: 'Terminal',  icon: TerminalIcon, description: 'Default user for the global terminal. Override per-session from the user dropdown in the terminal sheet.' },
};

export function SettingsPage() {
  const [items, setItems] = React.useState(null);
  const [drafts, setDrafts] = React.useState({});
  const [savingKey, setSavingKey] = React.useState(null);
  const [error, setError] = React.useState(null);

  const load = React.useCallback(() => {
    settingsApi.list().then((rows) => {
      setItems(rows);
      // Reset drafts: keep only what's actually in the schema now.
      setDrafts((d) => {
        const next = {};
        for (const r of rows) {
          if (r.key in d) next[r.key] = d[r.key];
        }
        return next;
      });
    }).catch((e) => setError(e.message));
  }, []);

  React.useEffect(() => { load(); }, [load]);

  if (error)  return <ErrorBox error={error} />;
  if (!items) return <Skeleton className="h-64 w-full" />;

  const groups = {};
  for (const item of items) {
    (groups[item.group] = groups[item.group] || []).push(item);
  }

  const dirty = (item) => drafts[item.key] !== undefined && drafts[item.key] !== (item.value ?? '');

  const save = async (item) => {
    setSavingKey(item.key);
    try {
      const v = drafts[item.key];
      await settingsApi.set(item.key, v === '' ? null : v);
      toast.success(`saved ${item.key}`);
      setDrafts((d) => { const n = { ...d }; delete n[item.key]; return n; });
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSavingKey(null); }
  };

  const clear = async (item) => {
    if (!confirm(`Clear ${item.key}?`)) return;
    setSavingKey(item.key);
    try {
      await settingsApi.clear(item.key);
      toast.success(`cleared ${item.key}`);
      setDrafts((d) => { const n = { ...d }; delete n[item.key]; return n; });
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSavingKey(null); }
  };

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-text-bright">
            <SettingsIcon size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="font-mono text-xl text-text-bright tracking-tight">settings</h1>
            <p className="mt-1 text-sm text-text-dim">
              credentials + integrations. stored in the dashboard's SQLite ({' '}
              <code className="text-text">data/homelab.db</code> ). secrets are masked here but stored as plain text on disk.
            </p>
          </div>
        </div>
        <button onClick={load} className="row-action"><RefreshCw size={12} /></button>
      </header>

      {Object.entries(groups).map(([groupId, rows]) => {
        const meta = GROUP_META[groupId] || { label: groupId, icon: SettingsIcon };
        const Icon = meta.icon;
        return (
          <section key={groupId} className="rounded-xl border border-border bg-surface/30 overflow-hidden">
            <header className="flex items-start gap-3 px-5 py-4 border-b border-border bg-surface/60">
              <Icon size={16} className="text-info shrink-0 mt-0.5" />
              <div>
                <h2 className="font-mono text-sm text-text-bright tracking-tight">{meta.label}</h2>
                {meta.description && (
                  <p className="mt-0.5 text-xs text-text-dim leading-relaxed">{meta.description}</p>
                )}
              </div>
            </header>
            <div className="divide-y divide-border/60">
              {rows.map((item) => (
                <SettingRow
                  key={item.key}
                  item={item}
                  draft={drafts[item.key]}
                  setDraft={(v) => setDrafts((d) => ({ ...d, [item.key]: v }))}
                  dirty={dirty(item)}
                  busy={savingKey === item.key}
                  onSave={() => save(item)}
                  onClear={() => clear(item)}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function SettingRow({ item, draft, setDraft, dirty, busy, onSave, onClear }) {
  const [reveal, setReveal] = React.useState(false);
  const isPassword = item.type === 'password' || item.secret;
  const value = draft !== undefined ? draft : (item.value ?? '');

  const placeholder = item.secret
    ? (item.has_value ? '••••••••  (saved — leave blank to keep)' : '(not set)')
    : (item.default ?? '');

  return (
    <div className="px-5 py-4 flex flex-col md:flex-row md:items-center gap-3">
      <div className="md:w-72 shrink-0">
        <div className="flex items-center gap-2">
          <code className="font-mono text-[12.5px] text-text-bright">{item.key}</code>
          {item.secret && (
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-warn">secret</span>
          )}
          {item.has_value && (
            <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-up">
              <CheckCircle2 size={9}/> set
            </span>
          )}
        </div>
        {item.description && (
          <p className="mt-0.5 text-[11.5px] text-text-dim leading-relaxed">{item.description}</p>
        )}
      </div>

      <div className="flex-1 flex items-center gap-2 min-w-0">
        <div className="relative flex-1">
          <input
            type={isPassword && !reveal ? 'password' : 'text'}
            value={value}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder}
            className="w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-xs text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none transition-all"
          />
          {isPassword && (
            <button
              onClick={() => setReveal((r) => !r)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-text-dimmer hover:text-text"
              tabIndex={-1}
            >
              {reveal ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
          )}
        </div>

        <button
          onClick={onSave}
          disabled={!dirty || busy}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-[11px] transition-all disabled:opacity-40',
            dirty
              ? 'border-info/40 bg-info/10 text-info hover:bg-info/15'
              : 'border-border bg-surface text-text-dim',
          )}
        >
          {busy ? <RefreshCw size={11} className="animate-spin" /> : <Save size={11} />}
          {busy ? 'saving' : dirty ? 'save' : 'saved'}
        </button>

        {item.has_value && (
          <button
            onClick={onClear}
            title="clear stored value (fall back to default)"
            className="row-action"
            disabled={busy}
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

function ErrorBox({ error }) {
  return (
    <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4] inline-flex items-center gap-2">
      <AlertCircle size={12} /> {error}
    </div>
  );
}
