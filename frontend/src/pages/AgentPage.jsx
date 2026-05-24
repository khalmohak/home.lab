import React from 'react';
import { toast } from 'sonner';
import { Sparkles, Bot, Cpu, Zap, Copy, Braces, Download } from 'lucide-react';
import { aiApi } from '../services/index.js';
import { ConfirmDialog } from '../components/ui/index.js';
import { ConversationRail } from '../components/agent/ConversationRail.jsx';
import { MessageList } from '../components/agent/MessageList.jsx';
import { ComposeBox } from '../components/agent/ComposeBox.jsx';
import { MemoryDrawer } from '../components/agent/MemoryDrawer.jsx';
import {
  copyToClipboard,
  conversationToMarkdown,
  conversationToJson,
  downloadFile,
  safeFilename,
} from '../components/agent/export.js';

// Best-effort title from a user message — first ~40 chars, single line.
function titleFrom(text) {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  return t.length > 42 ? t.slice(0, 42) + '…' : t;
}

export function AgentPage() {
  const [status, setStatus]           = React.useState(null);
  const [conversations, setConvs]     = React.useState(null);
  const [activeId, setActiveId]       = React.useState(null);
  const [messages, setMessages]       = React.useState([]); // serialised msgs
  const [input, setInput]             = React.useState('');
  const [busy, setBusy]               = React.useState(false);
  const [runningTool, setRunningTool] = React.useState(null);
  const [memoriesOpen, setMemoriesOpen] = React.useState(false);
  const [deleting, setDeleting]       = React.useState(null);
  // pending state when the graph is paused on an agent_prompts interrupt.
  // `pending`         — { [call_id]: 'approve' | 'deny' | string | null }
  // `pendingPrompts`  — full prompt details so the cards know what to render
  const [pending, setPending]               = React.useState(null);
  const [pendingPrompts, setPendingPrompts] = React.useState([]);
  const closeStreamRef = React.useRef(null);

  // ─── load status + conversation list ─────────────────────────────────
  React.useEffect(() => {
    aiApi.status().then(setStatus).catch(() => setStatus({ configured: false }));
    refreshConversations();
  }, []);

  const refreshConversations = React.useCallback(() => {
    aiApi.conversations.list()
      .then((list) => {
        setConvs(list);
        if (!activeId && list.length) setActiveId(list[0].id);
      })
      .catch((e) => toast.error(`failed to load conversations: ${e.message}`));
  }, [activeId]);

  // ─── load messages when active conversation changes ──────────────────
  React.useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    aiApi.conversations.get(activeId)
      .then((c) => setMessages(c.messages || []))
      .catch((e) => toast.error(`failed to load conversation: ${e.message}`));
  }, [activeId]);

  // Stop any in-flight stream on unmount or activeId change.
  React.useEffect(() => () => closeStreamRef.current?.(), []);
  React.useEffect(() => () => closeStreamRef.current?.(), [activeId]);

  // ─── actions ──────────────────────────────────────────────────────────
  const newConversation = async () => {
    try {
      const c = await aiApi.conversations.create({ title: 'New chat' });
      setConvs((prev) => [c, ...(prev || [])]);
      setActiveId(c.id);
      setMessages([]);
    } catch (e) {
      toast.error(`failed to create conversation: ${e.message}`);
    }
  };

  const confirmDeleteConversation = (id) => {
    const conv = conversations?.find((c) => c.id === id);
    setDeleting(conv || { id });
  };
  const doDeleteConversation = async () => {
    if (!deleting) return;
    try {
      await aiApi.conversations.remove(deleting.id);
      setConvs((prev) => prev?.filter((c) => c.id !== deleting.id));
      if (deleting.id === activeId) {
        setActiveId(null);
        setMessages([]);
      }
      toast.success('conversation deleted');
    } catch (e) {
      toast.error(`delete failed: ${e.message}`);
    } finally {
      setDeleting(null);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;

    // If there's no active conversation, create one on the fly. This is the
    // expected flow when the user lands on an empty agent page and just
    // starts typing.
    let cid = activeId;
    if (!cid) {
      try {
        const c = await aiApi.conversations.create({ title: titleFrom(text) });
        setConvs((prev) => [c, ...(prev || [])]);
        setActiveId(c.id);
        cid = c.id;
      } catch (e) {
        toast.error(`failed to start conversation: ${e.message}`);
        return;
      }
    }

    // Optimistic: append the user message immediately.
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setInput('');
    setBusy(true);
    setRunningTool(null);

    // Auto-title an existing conversation that still has the placeholder title.
    const currentConv = conversations?.find((c) => c.id === cid);
    if (currentConv && (!currentConv.title || currentConv.title === 'New chat')) {
      const newTitle = titleFrom(text);
      aiApi.conversations.update(cid, { title: newTitle })
        .then(() => setConvs((prev) => prev?.map((c) => c.id === cid ? { ...c, title: newTitle } : c)))
        .catch(() => {});
    }

    closeStreamRef.current = aiApi.streamTurn(cid, text, makeEventHandler(cid));
  };

  // Single event handler used for both the initial stream and resume streams.
  // Captures conversation id so the resume handler knows which thread to talk to.
  const makeEventHandler = (cid) => (ev) => {
    if (ev.type === 'message') {
      const m = ev.data;
      if (m.role === 'assistant' && m.tool_calls?.length) {
        setRunningTool(m.tool_calls[0].name);
      }
      setMessages((prev) => [...prev, m]);
    } else if (ev.type === 'interrupt') {
      // Stream paused on an agent_prompts interrupt. Each interrupt entry has
      // .prompts: [{ id, name, kind: 'confirm'|'ask', ... }]. We also keep
      // backward compat with the older confirm_tools shape from slice 3.
      const collected = [];
      for (const it of (ev.data?.interrupts || [])) {
        if (it.type === 'agent_prompts') {
          for (const p of (it.prompts || [])) collected.push(p);
        } else if (it.type === 'confirm_tools') {
          for (const c of (it.calls || [])) collected.push({ ...c, kind: 'confirm' });
        }
      }
      const next = {};
      for (const p of collected) next[p.id] = null;
      setPending(next);
      setPendingPrompts(collected);
      setRunningTool(null);
      setBusy(false);
    } else if (ev.type === 'done') {
      setBusy(false);
      setRunningTool(null);
      setPending(null);
      setPendingPrompts([]);
      refreshConversations();
    } else if (ev.type === 'error') {
      setBusy(false);
      setRunningTool(null);
      setPending(null);
      setPendingPrompts([]);
      toast.error(`agent error: ${ev.data?.message || 'stream closed'}`);
    }
  };

  // Resolve one pending decision. Approve/deny use 'approve'|'deny' strings;
  // ask answers use the user's typed string. Once every pending entry has a
  // value, resume the graph with the full decisions map.
  const decide = (callId, decision) => {
    setPending((prev) => {
      if (!prev) return prev;
      const next = { ...prev, [callId]: decision };
      const undecided = Object.values(next).some((v) => v == null);
      if (!undecided && activeId) {
        setBusy(true);
        setRunningTool(null);
        setPendingPrompts([]); // hide pending UI; cards flip to running/done as results arrive
        closeStreamRef.current = aiApi.resumeTurn(activeId, next, makeEventHandler(activeId));
      }
      return next;
    });
  };

  const cancel = () => {
    closeStreamRef.current?.();
    setBusy(false);
    setRunningTool(null);
    toast.info('stream cancelled');
  };

  // ─── render ───────────────────────────────────────────────────────────
  if (status && !status.configured) {
    return (
      <div className="max-w-md mx-auto mt-12 text-center space-y-3">
        <Bot size={32} className="mx-auto text-text-dimmer" />
        <h2 className="text-lg font-semibold text-text-bright">agent not configured</h2>
        <p className="text-[13px] text-text-dim">
          set <code className="font-mono text-info bg-info/10 px-1 py-px rounded">openai.api_key</code> on
          the Settings page to bring the agent online.
        </p>
      </div>
    );
  }

  return (
    <div
      className="flex border border-border rounded-lg overflow-hidden bg-surface/30"
      style={{ height: 'calc(100vh - 8rem)' }}
    >
      <ConversationRail
        conversations={conversations}
        activeId={activeId}
        onSelect={setActiveId}
        onNew={newConversation}
        onDelete={confirmDeleteConversation}
        onOpenMemories={() => setMemoriesOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col bg-bg/40">
        <ChatHeader
          status={status}
          active={conversations?.find((c) => c.id === activeId)}
          messages={messages}
        />
        <MessageList
          messages={messages}
          busy={busy}
          runningTool={runningTool}
          pendingPrompts={pendingPrompts.filter((p) => pending?.[p.id] == null)}
          onApprove={(id) => decide(id, 'approve')}
          onDeny={(id) => decide(id, 'deny')}
          onAnswer={(id, value) => decide(id, value)}
        />
        <ComposeBox
          value={input}
          onChange={setInput}
          onSubmit={send}
          onCancel={cancel}
          busy={busy}
          disabled={false}
        />
      </div>

      <MemoryDrawer open={memoriesOpen} onClose={() => setMemoriesOpen(false)} />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="delete conversation?"
        description={deleting ? `"${deleting.title || 'untitled'}" — all messages will be lost.` : ''}
        confirmLabel="delete"
        onConfirm={doDeleteConversation}
      />
    </div>
  );
}

function ChatHeader({ status, active, messages }) {
  const toolCount   = status?.toolCount ?? 0;
  const hasMessages = (messages?.length || 0) > 0;
  const title       = active?.title || 'no conversation';

  const copyMd = () => {
    if (!hasMessages) return;
    copyToClipboard(conversationToMarkdown({ title, messages }), 'copied conversation as markdown');
  };
  const copyJson = () => {
    if (!hasMessages) return;
    copyToClipboard(
      conversationToJson({ id: active?.id, title, messages }),
      'copied conversation JSON',
    );
  };
  const downloadMd = () => {
    if (!hasMessages) return;
    downloadFile(
      conversationToMarkdown({ title, messages }),
      safeFilename(title, 'md'),
      'text/markdown',
    );
  };
  const downloadJson = () => {
    if (!hasMessages) return;
    downloadFile(
      conversationToJson({ id: active?.id, title, messages }),
      safeFilename(title, 'json'),
      'application/json',
    );
  };

  return (
    <header className="px-6 py-2.5 border-b border-border flex items-center justify-between bg-surface/30">
      <div className="flex items-center gap-3 min-w-0">
        <div className="size-7 rounded-md bg-info/10 border border-info/30 flex items-center justify-center shrink-0">
          <Sparkles size={14} className="text-info" />
        </div>
        <div className="min-w-0">
          <div className="text-[13.5px] text-text-bright font-mono truncate">{title}</div>
          <div className="text-[10.5px] font-mono text-text-dimmer flex items-center gap-2 mt-px">
            <span className="size-1.5 rounded-full bg-up animate-pulse-dot" />
            <span>{status?.model || '—'}</span>
            <span className="text-text-faint">·</span>
            <span>{status?.baseUrl?.replace(/^https?:\/\//, '') || '—'}</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="hidden md:flex items-center gap-4 text-[10.5px] font-mono text-text-dimmer">
          <span className="flex items-center gap-1">
            <Cpu size={11} className="text-info" />
            langgraph
          </span>
          <span className="flex items-center gap-1">
            <Zap size={11} className="text-up" />
            {toolCount} tools
          </span>
        </div>
        <div className="flex items-center gap-1">
          <HeaderButton onClick={copyMd}       disabled={!hasMessages} title="copy as markdown" icon={Copy} />
          <HeaderButton onClick={copyJson}     disabled={!hasMessages} title="copy raw JSON (debug)" icon={Braces} />
          <HeaderButton onClick={downloadMd}   disabled={!hasMessages} title="download .md" icon={Download} />
          <HeaderButton onClick={downloadJson} disabled={!hasMessages} title="download .json" icon={Download} variant="alt" />
        </div>
      </div>
    </header>
  );
}

function HeaderButton({ onClick, disabled, title, icon: Icon, variant }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={
        'grid h-7 w-7 place-items-center rounded-md border text-text-dimmer transition-colors ' +
        (disabled
          ? 'border-border/40 opacity-40 cursor-not-allowed'
          : 'border-border bg-surface/60 hover:text-text hover:bg-surface-2 ' +
            (variant === 'alt' ? 'hover:border-up/40 hover:text-up' : 'hover:border-info/30 hover:text-info'))
      }
    >
      <Icon size={12} />
    </button>
  );
}
