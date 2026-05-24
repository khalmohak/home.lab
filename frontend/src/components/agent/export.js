import { toast } from 'sonner';

// ─── clipboard ────────────────────────────────────────────────────────────
// Copy a string and show a toast. Returns true on success. Uses the modern
// Clipboard API; falls back to a hidden textarea + document.execCommand
// (handy in non-secure contexts where clipboard-write is blocked).
export async function copyToClipboard(text, label = 'copied') {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    toast.success(label);
    return true;
  } catch (e) {
    toast.error(`clipboard blocked: ${e.message}`);
    return false;
  }
}

// ─── tool-call helpers ────────────────────────────────────────────────────
// A "tool result" message from the backend has `.content` as a JSON string.
// Parse it back to an object for export; fall back to the raw string.
function parseResultContent(content) {
  if (content == null) return null;
  if (typeof content !== 'string') return content;
  try { return JSON.parse(content); } catch { return content; }
}

// Bundle one tool call (args + result) into a JSON-friendly object suitable
// for copy/debug. Includes status so the reader knows whether it ran.
export function toolCallDebugBundle(call, result) {
  return {
    tool:   call.name,
    id:     call.id,
    args:   call.args || {},
    result: result ? parseResultContent(result.content) : null,
    status: result ? 'done' : 'pending',
  };
}

// ─── conversation export ──────────────────────────────────────────────────
// Pretty-print one tool-call section for markdown export. Keeps it compact
// when args/result are short; uses fenced JSON for anything multi-line.
function toolCallMarkdown(call, result) {
  const args   = call.args && Object.keys(call.args).length ? JSON.stringify(call.args, null, 2) : '{}';
  const parsed = result ? parseResultContent(result.content) : null;
  const resStr = parsed == null
    ? '_(no result — pending or interrupted)_'
    : '```json\n' + JSON.stringify(parsed, null, 2) + '\n```';
  return [
    `**🔧 tool_call: \`${call.name}\`**`,
    '',
    '_args:_',
    '```json',
    args,
    '```',
    '',
    '_result:_',
    resStr,
  ].join('\n');
}

// Render a message-list as a markdown transcript. Skips system + tool roles
// (tool results are folded into the assistant message that called them).
export function conversationToMarkdown({ title, messages = [] }) {
  // Index tool messages by call id so we can pair them back to assistant calls.
  const toolsByCallId = new Map();
  for (const m of messages) {
    if (m.role === 'tool' && m.tool_call_id) toolsByCallId.set(m.tool_call_id, m);
  }

  const blocks = [`# ${title || 'Conversation'}`, ''];
  for (const m of messages) {
    if (m.role === 'system' || m.role === 'tool') continue;
    if (m.role === 'user') {
      blocks.push('## 🧑 You', '', (m.content || '').trim(), '');
    } else if (m.role === 'assistant') {
      blocks.push('## 🤖 Agent', '');
      if (m.tool_calls?.length) {
        for (const tc of m.tool_calls) {
          blocks.push(toolCallMarkdown(tc, toolsByCallId.get(tc.id)), '');
        }
      }
      if (m.content && m.content.trim()) {
        blocks.push(m.content.trim(), '');
      }
    }
  }
  return blocks.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

// Raw JSON debug dump — everything as the backend sent it. Good for filing
// issues, pasting into another LLM, or reproducing a session.
export function conversationToJson({ id, title, messages = [], extras = {} }) {
  return JSON.stringify(
    { id, title, exported_at: new Date().toISOString(), ...extras, messages },
    null,
    2,
  );
}

// ─── downloads ────────────────────────────────────────────────────────────
export function downloadFile(content, filename, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime + ';charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Compute a safe filename from a conversation title.
export function safeFilename(title, ext) {
  const base = (title || 'conversation')
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 60) || 'conversation';
  const stamp = new Date().toISOString().slice(0, 10);
  return `${base}-${stamp}.${ext}`;
}
