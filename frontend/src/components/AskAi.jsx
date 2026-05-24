import React from 'react';
import { toast } from 'sonner';
import { NavLink } from 'react-router-dom';
import {
  Sparkles, Send, RefreshCw, Copy, AlertTriangle, SquareTerminal, ExternalLink, Trash2,
} from 'lucide-react';
import { aiApi } from '../services/index.js';
import { Sheet, EmptyState } from './ui/index.js';
import { cn } from '../lib/cn.js';

const STORAGE_KEY = 'homelab.ai.conversation';

// Sheet-mounted Ask AI. Conversation persists in sessionStorage so closing &
// reopening preserves context.
export function AskAi({ open, onClose }) {
  const [status, setStatus] = React.useState(null);
  const [messages, setMessages] = React.useState(() => {
    try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || []; }
    catch { return []; }
  });
  const [input, setInput] = React.useState('');
  const [busy, setBusy]   = React.useState(false);
  const scrollRef = React.useRef(null);
  const inputRef  = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    aiApi.status().then(setStatus).catch(() => setStatus({ configured: false }));
    setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  React.useEffect(() => {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages)); } catch {}
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const next = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    setBusy(true);
    try {
      const result = await aiApi.chat({ messages: next });
      const assistantMsg = result.message || { role: 'assistant', content: '(no response)' };
      setMessages((m) => [...m, assistantMsg]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: `_error: ${e.message}_`, isError: true }]);
    } finally {
      setBusy(false);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const clearAll = () => {
    setMessages([]);
    try { sessionStorage.removeItem(STORAGE_KEY); } catch {}
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose?.()}
      size="lg"
      title="Ask AI"
      description="Chat with an OpenAI-protocol model, with live dashboard state attached as context."
      header={
        <header className="flex items-center justify-between px-6 py-3 border-b border-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles size={16} className="text-info shrink-0" />
            <div className="min-w-0">
              <div className="font-mono text-sm text-text-bright tracking-tight">ask ai</div>
              <div className="font-mono text-[10.5px] text-text-dimmer truncate">
                {status?.configured ? `${status.model} · ${status.baseUrl}` : 'not configured · set openai.api_key in Settings'}
                <span className="ml-2 text-text-faint">⌘I to toggle</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <button onClick={clearAll} className="row-action" title="clear conversation">
                <Trash2 size={12}/>
              </button>
            )}
            <button onClick={onClose} className="row-action" aria-label="close">✕</button>
          </div>
        </header>
      }
    >
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-4">
        {status && !status.configured && <NotConfiguredBanner />}
        {messages.length === 0 && status?.configured && (
          <EmptyState
            variant="dashed"
            icon={Sparkles}
            title="ask anything"
            description="Try “why is /media/8tb at 92%” or “write a command to prune dangling docker images”. Live dashboard state is included as context."
          />
        )}
        {messages.map((m, i) => <Message key={i} msg={m} />)}
        {busy && <ThinkingIndicator />}
      </div>

      <footer className="border-t border-border px-6 py-3">
        <div className="flex gap-2 items-end">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); }
              if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); send(); }
            }}
            placeholder={status?.configured ? "ask…    (⌘↵ to send, ⇧↵ for newline)" : 'configure openai.api_key first'}
            disabled={!status?.configured || busy}
            rows={Math.min(6, Math.max(1, input.split('\n').length))}
            className="flex-1 resize-none rounded-md border border-border bg-bg px-3 py-2 font-mono text-[13px] text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none disabled:opacity-50 transition-all"
          />
          <button
            onClick={send}
            disabled={!status?.configured || busy || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-md border border-info/40 bg-info/10 px-3.5 py-2 font-mono text-[12px] text-info hover:bg-info/15 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy ? <RefreshCw size={12} className="animate-spin"/> : <Send size={12}/>}
            send
          </button>
        </div>
      </footer>
    </Sheet>
  );
}

function Message({ msg }) {
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-info/10 border border-info/20 px-3.5 py-2 font-mono text-[13px] text-text whitespace-pre-wrap leading-relaxed">
          {msg.content}
        </div>
      </div>
    );
  }
  return (
    <div className="flex">
      <div className="flex items-start gap-3 max-w-full w-full">
        <div className="grid h-7 w-7 place-items-center rounded-md border border-border bg-surface shrink-0 mt-0.5">
          <Sparkles size={12} className={cn(msg.isError ? 'text-down' : 'text-info')} />
        </div>
        <div className="flex-1 min-w-0">
          <RenderAssistant text={msg.content || ''} />
        </div>
      </div>
    </div>
  );
}

function ThinkingIndicator() {
  return (
    <div className="flex items-center gap-3 text-text-dim font-mono text-xs">
      <div className="grid h-7 w-7 place-items-center rounded-md border border-border bg-surface">
        <Sparkles size={12} className="text-info animate-pulse" />
      </div>
      <span className="inline-flex items-center gap-1">
        thinking
        <span className="inline-block w-1 h-1 rounded-full bg-text-dim animate-bounce" style={{ animationDelay: '0ms' }} />
        <span className="inline-block w-1 h-1 rounded-full bg-text-dim animate-bounce" style={{ animationDelay: '120ms' }} />
        <span className="inline-block w-1 h-1 rounded-full bg-text-dim animate-bounce" style={{ animationDelay: '240ms' }} />
      </span>
    </div>
  );
}

function NotConfiguredBanner() {
  return (
    <div className="rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 flex items-start gap-3">
      <AlertTriangle size={14} className="text-warn mt-0.5 shrink-0" />
      <div className="flex-1 text-sm text-text">
        <strong className="text-warn">OpenAI not configured.</strong>
        <p className="mt-0.5 text-text-dim text-[12.5px]">
          Set <code className="text-text-bright">openai.api_key</code> on the Settings page to enable Ask AI.
        </p>
        <NavLink to="/settings" className="mt-2 inline-flex items-center gap-1.5 text-info hover:underline text-[12px]">
          <ExternalLink size={11} /> open Settings
        </NavLink>
      </div>
    </div>
  );
}

// Tiny assistant renderer — splits on fenced ``` blocks and renders code with
// copy + send-to-terminal buttons. Everything else is rendered as paragraphs
// (we keep formatting light to avoid pulling in a markdown lib).
const FENCE_RE = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;

function RenderAssistant({ text }) {
  const parts = [];
  let last = 0;
  let m;
  FENCE_RE.lastIndex = 0;
  while ((m = FENCE_RE.exec(text)) !== null) {
    if (m.index > last) parts.push({ kind: 'text', value: text.slice(last, m.index) });
    parts.push({ kind: 'code', lang: m[1] || 'sh', value: m[2].trimEnd() });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', value: text.slice(last) });

  return (
    <div className="space-y-2">
      {parts.map((p, i) => p.kind === 'text'
        ? <p key={i} className="text-[13px] text-text leading-relaxed whitespace-pre-wrap">{renderInline(p.value)}</p>
        : <CodeBlock key={i} code={p.value} lang={p.lang} />)}
    </div>
  );
}

function renderInline(s) {
  // Light inline rendering: backtick code spans.
  const parts = s.split(/(`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
      return <code key={i} className="font-mono text-[12px] text-info bg-info/10 px-1.5 py-0.5 rounded">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function CodeBlock({ code, lang }) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1200); }
    catch { toast.error('clipboard blocked'); }
  };
  const runInTerminal = () => {
    window.dispatchEvent(new CustomEvent('homelab:run-in-terminal', { detail: { command: code } }));
  };
  const looksRunnable = /^(sh|bash|zsh|shell|console|)$/i.test(lang);
  return (
    <div className="rounded-lg border border-border bg-bg overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border/60 bg-surface/50 text-[10px] uppercase tracking-[0.12em] text-text-dimmer">
        <span>{lang || 'code'}</span>
        <div className="flex items-center gap-1">
          {looksRunnable && (
            <button
              onClick={runInTerminal}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-text-dim hover:text-info hover:bg-info/10 transition-colors"
              title="open the global terminal with this command queued"
            >
              <SquareTerminal size={10} /> run
            </button>
          )}
          <button
            onClick={copy}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-text-dim hover:text-text hover:bg-surface-2 transition-colors"
          >
            <Copy size={10} /> {copied ? 'copied' : 'copy'}
          </button>
        </div>
      </div>
      <pre className="px-3 py-2 font-mono text-[12px] text-text whitespace-pre-wrap break-all leading-relaxed">{code}</pre>
    </div>
  );
}
