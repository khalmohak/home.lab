import React from 'react';
import {
  Wrench, Database, Terminal, FileText, KeyRound, BookMarked, Search,
  Cpu, Network, Server, Clock, ChevronDown, ChevronRight, CircleAlert,
  CheckCircle2, Loader2, ShieldAlert, ShieldCheck, ShieldX, FilePen,
  HelpCircle, MessageCircleQuestion, Send,
  Globe, GitBranch, AlertTriangle, BookMarked as BookMarkedIcon,
  Sparkles as SparklesIcon, Boxes, ScrollText, HardDrive,
  Copy, Braces, Bug,
} from 'lucide-react';
import { JsonTree } from '../ui/index.js';
import { copyToClipboard, toolCallDebugBundle } from './export.js';
import { cn } from '../../lib/cn.js';

// Map tool name → { icon, accent } so each call has a distinct visual
// signature in the chat stream.
const TOOL_THEME = {
  get_server_time:       { icon: Clock,                  accent: 'text-text-dimmer' },
  memory_save:           { icon: BookMarked,             accent: 'text-purple-300' },
  memory_search:         { icon: Search,                 accent: 'text-purple-300' },
  tool_pitfall_set_hint: { icon: SparklesIcon,           accent: 'text-up' },
  system_snapshot:       { icon: Cpu,                    accent: 'text-info' },
  list_services:         { icon: Server,                 accent: 'text-info' },
  service_status:        { icon: Server,                 accent: 'text-info' },
  read_logs:             { icon: FileText,               accent: 'text-warn' },
  journalctl_search:     { icon: ScrollText,             accent: 'text-warn' },
  top_processes:         { icon: Cpu,                    accent: 'text-info' },
  listening_ports:       { icon: Network,                accent: 'text-info' },
  network_check:         { icon: Network,                accent: 'text-info' },
  pg_query:              { icon: Database,               accent: 'text-info' },
  pg_list_databases:     { icon: Database,               accent: 'text-info' },
  pg_list_tables:        { icon: Database,               accent: 'text-info' },
  pg_describe_table:     { icon: Database,               accent: 'text-info' },
  docker_inspect:        { icon: Boxes,                  accent: 'text-info' },
  docker_stats:          { icon: Boxes,                  accent: 'text-info' },
  compose_list_stacks:   { icon: Boxes,                  accent: 'text-info' },
  compose_get_stack:     { icon: Boxes,                  accent: 'text-info' },
  systemd_list_failed:   { icon: AlertTriangle,          accent: 'text-warn' },
  systemd_unit_detail:   { icon: Server,                 accent: 'text-info' },
  read_file:             { icon: FileText,               accent: 'text-text-dim' },
  list_dir:              { icon: FileText,               accent: 'text-text-dim' },
  grep_files:            { icon: Search,                 accent: 'text-info' },
  disk_usage:            { icon: HardDrive,              accent: 'text-info' },
  http_get:              { icon: Globe,                  accent: 'text-info' },
  git_status:            { icon: GitBranch,              accent: 'text-info' },
  git_log:               { icon: GitBranch,              accent: 'text-info' },
  list_secrets:          { icon: KeyRound,               accent: 'text-warn' },
  secret_get:            { icon: KeyRound,               accent: 'text-warn' },
  run_shell:             { icon: Terminal,               accent: 'text-up' },
  // confirm-policy (write) tools — warn accent so they stand out
  run_shell_mutate:      { icon: Terminal,               accent: 'text-warn' },
  service_action:        { icon: Server,                 accent: 'text-warn' },
  compose_action:        { icon: Boxes,                  accent: 'text-warn' },
  pg_exec:               { icon: Database,               accent: 'text-warn' },
  http_request:          { icon: Globe,                  accent: 'text-warn' },
  secret_create:         { icon: KeyRound,               accent: 'text-warn' },
  secret_update:         { icon: KeyRound,               accent: 'text-warn' },
  write_file:            { icon: FilePen,                accent: 'text-warn' },
  // ask-policy
  ask_user:              { icon: MessageCircleQuestion,  accent: 'text-info' },
};

// args are a JS object (already parsed by the backend); render one-line summary.
function argSummary(args) {
  if (!args || typeof args !== 'object') return '';
  const entries = Object.entries(args).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0));
  if (!entries.length) return '';
  const fmt = (v) => {
    if (typeof v === 'string') return v.length > 60 ? v.slice(0, 60) + '…' : v;
    if (Array.isArray(v))      return `[${v.length}]`;
    if (typeof v === 'object') return '{…}';
    return String(v);
  };
  return entries.map(([k, v]) => `${k}=${fmt(v)}`).join(' ');
}

function parseResult(content) {
  if (content == null) return { type: 'none' };
  if (typeof content !== 'string') return { type: 'json', value: content };
  try {
    const parsed = JSON.parse(content);
    return { type: 'json', value: parsed };
  } catch {
    return { type: 'text', value: content };
  }
}

export function ToolCallCard({ call, result, status, prompt, onApprove, onDeny, onAnswer }) {
  // status: 'running' | 'done' | 'error' | 'pending_approval' | 'pending_ask'
  const isPendingApproval = status === 'pending_approval';
  const isPendingAsk      = status === 'pending_ask';
  const isPending         = isPendingApproval || isPendingAsk;

  const [open, setOpen] = React.useState(isPending);
  React.useEffect(() => {
    if (isPending) setOpen(true);
  }, [isPending]);
  const theme = TOOL_THEME[call.name] || { icon: Wrench, accent: 'text-text-dim' };
  const Icon = theme.icon;
  const summary = argSummary(call.args);

  const parsed = result ? parseResult(result.content) : null;
  const isError  = status === 'error' || (parsed?.type === 'json' && parsed.value?.error);
  const isDenied = parsed?.type === 'json' && parsed.value?.denied;

  const StatusIcon = isPendingAsk      ? HelpCircle
                   : isPendingApproval ? ShieldAlert
                   : status === 'running' ? Loader2
                   : isDenied             ? ShieldX
                   : isError              ? CircleAlert
                                          : CheckCircle2;
  const statusColor = isPendingAsk      ? 'text-info'
                    : isPendingApproval ? 'text-warn'
                    : isDenied   ? 'text-down'
                    : status === 'running' ? 'text-info animate-spin'
                    : isError    ? 'text-down'
                    : 'text-up';

  // Visual hint: ask cards glow info-blue, confirm cards glow warn-yellow.
  const borderCls = isPendingAsk      ? 'border-info/50 shadow-[0_0_22px_-8px_rgba(127,184,255,0.45)]'
                  : isPendingApproval ? 'border-warn/50 shadow-[0_0_22px_-8px_rgba(245,185,66,0.45)]'
                  : isError || isDenied ? 'border-down/40'
                  : status === 'running' ? 'border-info/40 shadow-[0_0_18px_-8px_rgba(127,184,255,0.4)]'
                  : 'border-border-strong';

  return (
    <div className={cn('group/card rounded-md border bg-surface/60 backdrop-blur-sm overflow-hidden transition-colors', borderCls)}>
      <div className="flex items-stretch">
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex-1 min-w-0 px-3 py-2 flex items-center gap-2 hover:bg-surface-2/60 text-left transition-colors"
        >
          <StatusIcon size={14} className={cn('shrink-0', statusColor)} />
          <Icon size={14} className={cn('shrink-0', theme.accent)} />
          <div className="flex-1 min-w-0 flex items-baseline gap-2">
            <span className="font-mono text-[12.5px] text-text-bright tracking-tight">{call.name}</span>
            {!isPendingAsk && summary && (
              <span className="font-mono text-[11px] text-text-dimmer truncate">{summary}</span>
            )}
            {isPendingAsk && prompt?.question && (
              <span className="font-mono text-[11px] text-info truncate">"{prompt.question}"</span>
            )}
            {isPendingApproval && (
              <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-warn shrink-0">awaiting approval</span>
            )}
            {isPendingAsk && (
              <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-info shrink-0">awaiting input</span>
            )}
          </div>
          {(result || isPending) && (open ? <ChevronDown size={13} className="text-text-faint" /> : <ChevronRight size={13} className="text-text-faint" />)}
        </button>
        <ToolCallActions call={call} result={result} parsed={parsed} />
      </div>

      {open && isPendingApproval && (
        <div className="px-3 py-3 border-t border-warn/30 bg-warn/5">
          <div className="text-[12px] text-text-bright mb-2 font-mono">
            <span className="text-warn">writes state</span> — agent wants to call this. review before approving.
          </div>
          {summary && (
            <div className="rounded bg-bg/60 border border-border-strong px-2 py-1 mb-3 font-mono text-[11.5px] text-text-bright break-all">
              {summary}
            </div>
          )}
          {call.args && Object.keys(call.args).length > 0 && (
            <details className="mb-3">
              <summary className="text-[11px] text-text-dimmer cursor-pointer hover:text-text">full args</summary>
              <div className="mt-2 font-mono text-[11.5px] max-h-60 overflow-auto">
                <JsonTree data={call.args} />
              </div>
            </details>
          )}
          <div className="flex gap-2">
            <button
              onClick={() => onApprove?.(call.id)}
              className="action-pill border-up/50 bg-up/10 text-up hover:bg-up/20 flex items-center gap-1.5"
            >
              <ShieldCheck size={13} /> approve
            </button>
            <button
              onClick={() => onDeny?.(call.id)}
              className="action-pill border-down/40 bg-down/5 text-down hover:bg-down/15 flex items-center gap-1.5"
            >
              <ShieldX size={13} /> deny
            </button>
          </div>
        </div>
      )}

      {open && isPendingAsk && (
        <AskBody prompt={prompt} onAnswer={(value) => onAnswer?.(call.id, value)} />
      )}

      {open && result && !isPending && (
        <div className="px-3 py-2 border-t border-border bg-bg/40">
          {parsed?.type === 'json' ? (
            <div className="font-mono text-[11.5px] max-h-80 overflow-auto">
              <JsonTree data={parsed.value} />
            </div>
          ) : parsed?.type === 'text' ? (
            <pre className="font-mono text-[11.5px] text-text whitespace-pre-wrap max-h-80 overflow-auto">{parsed.value}</pre>
          ) : (
            <div className="text-[11.5px] text-text-dimmer">no output</div>
          )}
        </div>
      )}
    </div>
  );
}

// Inline copy actions — visible on hover of the card. Three options:
//   args:   the agent's call arguments as pretty JSON
//   result: the tool result (parsed JSON or raw text) as pretty JSON
//   debug:  { tool, id, args, result, status } — full reproduction bundle
function ToolCallActions({ call, result, parsed }) {
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const hasArgs   = !!(call.args && Object.keys(call.args).length);
  const hasResult = parsed && parsed.type !== 'none';
  return (
    <div className="flex items-center gap-0.5 px-2 opacity-0 group-hover/card:opacity-100 transition-opacity bg-gradient-to-l from-surface/80 via-surface/40 to-transparent">
      {hasArgs && (
        <button
          onClick={stop(() => copyToClipboard(JSON.stringify(call.args, null, 2), 'copied args'))}
          className="grid h-6 w-6 place-items-center rounded text-text-dimmer hover:text-text hover:bg-surface-2"
          title="copy args"
        >
          <Copy size={11} />
        </button>
      )}
      {hasResult && (
        <button
          onClick={stop(() => copyToClipboard(
            typeof parsed.value === 'string'
              ? parsed.value
              : JSON.stringify(parsed.value, null, 2),
            'copied result',
          ))}
          className="grid h-6 w-6 place-items-center rounded text-text-dimmer hover:text-text hover:bg-surface-2"
          title="copy result"
        >
          <Braces size={11} />
        </button>
      )}
      <button
        onClick={stop(() => copyToClipboard(
          JSON.stringify(toolCallDebugBundle(call, result), null, 2),
          'copied debug bundle',
        ))}
        className="grid h-6 w-6 place-items-center rounded text-text-dimmer hover:text-text hover:bg-surface-2"
        title="copy debug bundle (args + result + meta)"
      >
        <Bug size={11} />
      </button>
    </div>
  );
}

function AskBody({ prompt, onAnswer }) {
  const [value, setValue] = React.useState('');
  const inputRef = React.useRef(null);

  React.useEffect(() => { inputRef.current?.focus(); }, []);

  const submit = () => {
    const v = value.trim();
    if (!v) return;
    onAnswer?.(v);
  };

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="px-3 py-3 border-t border-info/30 bg-info/5 space-y-2">
      <div className="text-[12.5px] text-text-bright font-sans leading-relaxed">
        {prompt?.question || '(no question)'}
      </div>
      <div className="flex gap-2 items-center">
        <input
          ref={inputRef}
          type={prompt?.secret ? 'password' : 'text'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKey}
          placeholder={prompt?.hint || (prompt?.secret ? 'your answer (hidden)…' : 'your answer…')}
          className="flex-1 bg-bg/60 border border-border-strong focus:border-info/50 rounded-md px-2.5 py-1.5 text-[13px] font-mono text-text-bright outline-none placeholder:text-text-faint"
          autoComplete="off"
        />
        <button
          onClick={submit}
          disabled={!value.trim()}
          className="action-pill border-info/50 bg-info/10 text-info hover:bg-info/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          <Send size={13} /> send
        </button>
      </div>
      {prompt?.secret && (
        <div className="text-[10.5px] font-mono text-text-dimmer">
          input is hidden — but the value still flows into the conversation log; agent is asking for sensitive info.
        </div>
      )}
    </div>
  );
}
