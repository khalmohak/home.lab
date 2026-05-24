import React from 'react';
import { User, Sparkles, Loader2, Copy, Braces } from 'lucide-react';
import { Markdown } from './markdown.jsx';
import { ToolCallCard } from './ToolCallCard.jsx';
import { copyToClipboard } from './export.js';
import { cn } from '../../lib/cn.js';

// Pair each assistant tool_call with its tool message (by tool_call_id) so
// the card and result render as one unit. Returns the list of "renderable
// turns" — each turn is either a user message, an assistant block (text +
// any tool calls), or a streaming placeholder.
function pairMessages(messages) {
  // Index tool messages by call id.
  const toolsByCallId = new Map();
  for (const m of messages) {
    if (m.role === 'tool' && m.tool_call_id) toolsByCallId.set(m.tool_call_id, m);
  }
  return messages
    .filter((m) => m.role !== 'system' && m.role !== 'tool')
    .map((m) => ({
      ...m,
      _toolResults: m.tool_calls?.map((tc) => toolsByCallId.get(tc.id)) || [],
    }));
}

export function MessageList({ messages, busy, runningTool, pendingPrompts = [], onApprove, onDeny, onAnswer }) {
  // pendingPrompts: [{ id, name, kind: 'confirm'|'ask', question?, hint?, secret?, args? }, ...]
  const promptById = React.useMemo(() => {
    const m = new Map();
    for (const p of pendingPrompts) m.set(p.id, p);
    return m;
  }, [pendingPrompts]);
  const scrollRef = React.useRef(null);
  const items = pairMessages(messages);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Auto-scroll only if user is already near the bottom (so they don't
    // get yanked while reading history).
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
      {items.map((m, i) => {
        if (m.role === 'user') {
          return (
            <div key={i} className="flex gap-3 group">
              <div className="shrink-0 mt-0.5 size-7 rounded-full bg-surface-2 border border-border-strong flex items-center justify-center">
                <User size={13} className="text-text-dim" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="text-[10.5px] uppercase tracking-wider text-text-dimmer font-mono">you</div>
                  <MessageActions message={m} />
                </div>
                <div className="text-[13.5px] text-text whitespace-pre-wrap leading-relaxed">{m.content}</div>
              </div>
            </div>
          );
        }
        // assistant
        const hasText = !!(m.content && m.content.trim());
        const hasCalls = m._toolResults.length > 0;
        return (
          <div key={i} className="flex gap-3 group">
            <div className="shrink-0 mt-0.5 size-7 rounded-full bg-info/10 border border-info/30 flex items-center justify-center">
              <Sparkles size={13} className="text-info" />
            </div>
            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-[10.5px] uppercase tracking-wider text-text-dimmer font-mono">agent</div>
                <MessageActions message={m} />
              </div>
              {hasCalls && (
                <div className="space-y-2">
                  {m.tool_calls.map((tc, ci) => {
                    const result   = m._toolResults[ci];
                    const prompt   = !result ? promptById.get(tc.id) : null;
                    const status   = prompt
                      ? (prompt.kind === 'ask' ? 'pending_ask' : 'pending_approval')
                      : result ? 'done' : 'running';
                    return (
                      <ToolCallCard
                        key={tc.id || ci}
                        call={tc}
                        result={result}
                        status={status}
                        prompt={prompt}
                        onApprove={onApprove}
                        onDeny={onDeny}
                        onAnswer={onAnswer}
                      />
                    );
                  })}
                </div>
              )}
              {hasText && <Markdown text={m.content} />}
            </div>
          </div>
        );
      })}

      {busy && (
        <div className="flex gap-3 opacity-90">
          <div className="shrink-0 mt-0.5 size-7 rounded-full bg-info/10 border border-info/30 flex items-center justify-center">
            <Sparkles size={13} className="text-info animate-pulse" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[10.5px] uppercase tracking-wider text-text-dimmer font-mono mb-1.5">agent</div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-info/30 bg-info/5 text-[12px] text-info font-mono">
              <Loader2 size={12} className="animate-spin" />
              {runningTool ? <>running <span className="text-text-bright">{runningTool}</span>…</> : 'thinking…'}
              <span className="inline-block w-1.5 h-3 bg-info/80 animate-blink" />
            </div>
          </div>
        </div>
      )}

      {!busy && !items.length && (
        <Welcome />
      )}
    </div>
  );
}

// Per-message copy bar. Visible on hover of the message group; clipboard icon
// copies the prose, braces icon copies the raw message JSON (incl. tool_calls).
// Skipped for messages with no payload (would just be visual noise).
function MessageActions({ message }) {
  const hasText = !!(message?.content && String(message.content).trim());
  const hasJsonBeyondText = !!(message?.tool_calls?.length || message?.tool_call_id);
  if (!hasText && !hasJsonBeyondText) return null;
  return (
    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
      {hasText && (
        <button
          onClick={() => copyToClipboard(message.content, 'copied message text')}
          className="grid h-5 w-5 place-items-center rounded text-text-dimmer hover:text-text hover:bg-surface-2"
          title="copy text"
        >
          <Copy size={11} />
        </button>
      )}
      <button
        onClick={() => copyToClipboard(JSON.stringify(message, null, 2), 'copied message JSON')}
        className="grid h-5 w-5 place-items-center rounded text-text-dimmer hover:text-text hover:bg-surface-2"
        title="copy raw JSON (debug)"
      >
        <Braces size={11} />
      </button>
    </div>
  );
}

function Welcome() {
  const EXAMPLES = [
    'what is using the most CPU right now?',
    'how full is /media/8tb? show me the biggest 5 folders',
    'tail the n8n container logs for any recent errors',
    'list every postgres database with row counts of the top 5 tables',
  ];
  return (
    <div className="max-w-xl mx-auto mt-12 space-y-6 text-center">
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-info/30 bg-info/5 mb-4">
          <span className="size-1.5 rounded-full bg-up animate-pulse-dot" />
          <span className="font-mono text-[11px] text-info uppercase tracking-wider">agent online</span>
        </div>
        <h2 className="text-xl font-semibold text-text-bright tracking-tight">how can I help debug your homelab?</h2>
        <p className="text-[13px] text-text-dimmer mt-2">
          ask anything — I can read logs, run inspection commands, query postgres, and remember things for next time.
        </p>
      </div>
      <div className="space-y-2 text-left">
        {EXAMPLES.map((e) => (
          <div key={e} className="px-3 py-2 rounded-md border border-border bg-surface/40 font-mono text-[12px] text-text-dim hover:text-text-bright hover:border-info/40 transition-colors cursor-pointer"
               onClick={() => {
                 const el = document.querySelector('textarea[data-agent-compose]');
                 if (el) { el.value = e; el.focus(); el.dispatchEvent(new Event('input', { bubbles: true })); }
               }}>
            <span className="text-info mr-1.5">›</span>{e}
          </div>
        ))}
      </div>
    </div>
  );
}
