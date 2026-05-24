// LangGraph agent — orchestrates the tool-use loop.
//
//   START → agent → (tool_calls present?) → tools → agent → ... → END
//
// The agent node calls ChatOpenAI (which works for OpenAI, OpenRouter, Azure,
// or any OpenAI-compatible endpoint via configuration.baseURL). The ToolNode
// runs whatever the model asked for, and we loop until the model produces a
// final text-only message.
//
// State lives in SqliteSaver, keyed by thread_id (= our conversation id).
// That means a turn API only needs to send the new user message — prior
// messages are recovered from the checkpoint automatically.

import path from 'node:path';
import fs from 'node:fs';
import { StateGraph, MessagesAnnotation, START, END, interrupt, Command } from '@langchain/langgraph';
import { SqliteSaver } from '@langchain/langgraph-checkpoint-sqlite';
import { ChatOpenAI } from '@langchain/openai';
import { ToolMessage } from '@langchain/core/messages';
import { config } from '../config.js';
import { settingValue } from './settings.service.js';
import { getLangGraphTools, toolRegistry, getToolPolicy } from './ai-tools.js';
import { buildAgentSystemPrompt } from './ai-context.js';
import { aiToolErrorsRepo } from '../data/ai-tool-errors.repo.js';
import { HttpError } from '../lib/errors.js';

// Pull an error string out of a tool result. Handlers can fail in two ways:
//   1. throw — caught by the surrounding try/catch
//   2. return { error: '...' } — the conventional "soft" failure shape used
//      by pg_query, secret_get, the action service, etc.
// Returns null if the result isn't an error.
function extractToolError(result) {
  if (!result || typeof result !== 'object') return null;
  if (typeof result.error === 'string' && result.error) return result.error;
  return null;
}

// Checkpointer is process-singleton and points at the AI-specific SQLite
// file. SqliteSaver.fromConnString creates the file on first use.
fs.mkdirSync(path.dirname(config.aiAgentDbPath), { recursive: true });
const checkpointer = SqliteSaver.fromConnString(config.aiAgentDbPath);

// Memoize the compiled graph keyed on the model settings so a settings
// change forces a rebuild without a process restart.
let cachedGraph = null;
let cachedKey   = null;

function modelKey() {
  return [
    settingValue('openai.api_key')       || '',
    settingValue('openai.base_url')      || '',
    settingValue('openai.default_model') || '',
  ].join('|');
}

function buildModel() {
  const apiKey  = settingValue('openai.api_key');
  if (!apiKey) throw HttpError.badRequest('openai.api_key not configured — set it on the Settings page');
  const baseUrl = settingValue('openai.base_url') || 'https://api.openai.com/v1';
  const model   = settingValue('openai.default_model') || 'gpt-4o';
  return new ChatOpenAI({
    apiKey,
    model,
    temperature: 0.3,
    configuration: { baseURL: baseUrl.replace(/\/$/, '') },
  });
}

// If a prior turn was cancelled / abandoned, the thread can be left with an
// assistant `tool_calls` message whose tool results never got written —
// OpenAI rejects that on the next request ("tool_call_ids did not have
// response messages"). Walk the history, find any assistant tool_call
// without a matching tool message, and synthesise a placeholder result
// right after it before handing the history to the LLM. The state itself
// stays untouched; we only sanitise the LLM-facing view.
function sanitizeMessagesForLLM(messages) {
  const out = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    out.push(m);
    const type = m._getType?.() || m.type || m.role;
    if (type === 'ai' && m.tool_calls?.length) {
      // Collect responded call_ids from the messages between this assistant
      // and the next assistant / user turn.
      const responded = new Set();
      for (let j = i + 1; j < messages.length; j++) {
        const n  = messages[j];
        const nt = n._getType?.() || n.type || n.role;
        if (nt === 'tool' && n.tool_call_id) responded.add(n.tool_call_id);
        else if (nt === 'ai' || nt === 'human') break;
      }
      for (const tc of m.tool_calls) {
        if (!responded.has(tc.id)) {
          out.push(new ToolMessage({
            content: JSON.stringify({ error: 'this tool call was interrupted before a result was recorded' }),
            tool_call_id: tc.id,
            name: tc.name,
          }));
        }
      }
    }
  }
  return out;
}

function buildGraph() {
  // Build the base model once; rebind tools on every agent invocation so
  // freshly-recorded pitfalls (see ai-tool-errors.repo) land in the next
  // request's tool descriptions without rebuilding the graph.
  const baseModel = buildModel();

  const agentNode = async (state) => {
    const llm   = baseModel.bindTools(getLangGraphTools());
    const reply = await llm.invoke(sanitizeMessagesForLLM(state.messages));
    return { messages: [reply] };
  };

  // Custom tools node — replaces the prebuilt ToolNode so we can pause for
  // user input via LangGraph's interrupt(). Two policies require interaction:
  //   - 'confirm' → user approves/denies a destructive call
  //   - 'ask'     → user answers a question (text input)
  // Both kinds are collected into a single interrupt payload so the UI can
  // render mixed prompts in one round-trip. The resume value is
  //   { [call_id]: 'approve' | 'deny' | <string answer> }.
  const toolsNode = async (state) => {
    const last  = state.messages[state.messages.length - 1];
    const calls = last?.tool_calls || [];
    if (!calls.length) return { messages: [] };

    const interactive = calls.filter((c) => {
      const p = getToolPolicy(c.name);
      return p === 'confirm' || p === 'ask';
    });

    let responses = {};
    if (interactive.length) {
      const resumed = interrupt({
        type: 'agent_prompts',
        prompts: interactive.map((c) => {
          const kind = getToolPolicy(c.name);
          if (kind === 'ask') {
            return {
              id: c.id, name: c.name, kind: 'ask',
              question: c.args?.question || '(no question)',
              hint:     c.args?.hint     || '',
              secret:   !!c.args?.secret,
            };
          }
          return { id: c.id, name: c.name, kind: 'confirm', args: c.args || {} };
        }),
      });
      responses = (resumed && typeof resumed === 'object') ? resumed : {};
    }

    const out = [];
    for (const call of calls) {
      const policy = getToolPolicy(call.name);
      const spec   = toolRegistry[call.name];
      const finish = (payload) => out.push(new ToolMessage({
        content: JSON.stringify(payload),
        tool_call_id: call.id,
        name: call.name,
      }));

      if (!spec || policy === 'deny') {
        finish({ error: `tool "${call.name}" not available` });
        continue;
      }
      if (policy === 'ask') {
        const answer = responses[call.id];
        if (typeof answer !== 'string') {
          finish({ error: 'user did not provide an answer', skipped: true });
        } else if (!answer.trim()) {
          finish({ error: 'user submitted an empty answer', skipped: true });
        } else {
          finish({ answer });
        }
        continue;
      }
      if (policy === 'confirm' && responses[call.id] !== 'approve') {
        finish({ error: 'user denied this action', denied: true });
        continue;
      }
      try {
        const result = await spec.handler(call.args || {});
        const softErr = extractToolError(result);
        if (softErr) {
          aiToolErrorsRepo.record({ tool: call.name, error: softErr, args: call.args });
        }
        finish(result);
      } catch (e) {
        const msg = e.message || String(e);
        aiToolErrorsRepo.record({ tool: call.name, error: msg, args: call.args });
        finish({ error: msg });
      }
    }
    return { messages: out };
  };

  const shouldContinue = (state) => {
    const last = state.messages[state.messages.length - 1];
    if (last?.tool_calls?.length) return 'tools';
    return END;
  };

  const graph = new StateGraph(MessagesAnnotation)
    .addNode('agent', agentNode)
    .addNode('tools', toolsNode)
    .addEdge(START, 'agent')
    .addConditionalEdges('agent', shouldContinue, { tools: 'tools', [END]: END })
    .addEdge('tools', 'agent');

  return graph.compile({ checkpointer });
}

function getGraph() {
  const key = modelKey();
  if (!cachedGraph || cachedKey !== key) {
    cachedGraph = buildGraph();
    cachedKey   = key;
  }
  return cachedGraph;
}

// Strip a LangChain BaseMessage down to a plain object for JSON responses.
// We expose role + content + tool_calls + tool_call_id so the UI can render
// the same shapes it gets from the legacy /chat endpoint.
function serializeMessage(m) {
  const type = m._getType?.() || m.type || m.role;
  let role;
  switch (type) {
    case 'human':   role = 'user';      break;
    case 'ai':      role = 'assistant'; break;
    case 'tool':    role = 'tool';      break;
    case 'system':  role = 'system';    break;
    default:        role = type || 'unknown';
  }
  const out = { role, content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) };
  if (m.tool_calls?.length)  out.tool_calls   = m.tool_calls;
  if (m.tool_call_id)        out.tool_call_id = m.tool_call_id;
  if (m.name)                out.name         = m.name;
  return out;
}

export const aiAgent = {
  // Send a new user turn into the thread. If the thread has no prior state,
  // the agent's system prompt is prepended once. Returns the final assistant
  // message + the full message history.
  async invokeTurn({ threadId, userMessage }) {
    if (!threadId)    throw HttpError.badRequest('threadId required');
    if (!userMessage) throw HttpError.badRequest('userMessage required');

    const graph    = getGraph();
    const cfg      = { configurable: { thread_id: threadId }, recursionLimit: 80 };

    const existing = await graph.getState(cfg).catch(() => null);
    const isNew    = !existing?.values?.messages?.length;

    const newMessages = [];
    if (isNew) {
      const systemPrompt = await buildAgentSystemPrompt();
      newMessages.push({ role: 'system', content: systemPrompt });
    }
    newMessages.push({ role: 'user', content: userMessage });

    const result = await graph.invoke({ messages: newMessages }, cfg);
    const allMessages = (result.messages || []).map(serializeMessage);
    const last        = allMessages[allMessages.length - 1];
    return { message: last, messages: allMessages };
  },

  // Read the full message history for a thread. Used by the UI to render a
  // conversation when reopened. Returns [] if the thread is unknown.
  async getThreadMessages(threadId) {
    const graph = getGraph();
    const state = await graph.getState({ configurable: { thread_id: threadId } }).catch(() => null);
    const msgs  = state?.values?.messages || [];
    return msgs.map(serializeMessage);
  },

  // Streaming variant: yields events as the agent works. Each yield is one of:
  //   { type: 'meta',       data: { threadId, isNew } }
  //   { type: 'message',    data: <serialised assistant or tool message> }
  //   { type: 'interrupt',  data: { interrupts: [<confirm payload>, ...] } }
  //   { type: 'done' }
  //   { type: 'error',      data: { message } }
  // Consumer pipes these to SSE (see ai.controller.turnStream).
  async *streamTurn({ threadId, userMessage }) {
    if (!threadId)    throw HttpError.badRequest('threadId required');
    if (!userMessage) throw HttpError.badRequest('userMessage required');

    const graph    = getGraph();
    const cfg      = { configurable: { thread_id: threadId }, recursionLimit: 80 };

    const existing = await graph.getState(cfg).catch(() => null);
    const isNew    = !existing?.values?.messages?.length;

    const newMessages = [];
    if (isNew) {
      const systemPrompt = await buildAgentSystemPrompt();
      newMessages.push({ role: 'system', content: systemPrompt });
    }
    newMessages.push({ role: 'user', content: userMessage });

    yield { type: 'meta', data: { threadId, isNew } };
    yield* runStream(graph, cfg, { messages: newMessages });
  },

  // Resume a paused graph (one waiting on confirm_tools interrupt) with the
  // user's per-call decisions. decisions: { [call_id]: 'approve' | 'deny' }.
  async *streamResume({ threadId, decisions }) {
    if (!threadId) throw HttpError.badRequest('threadId required');
    const graph = getGraph();
    const cfg   = { configurable: { thread_id: threadId }, recursionLimit: 80 };
    yield { type: 'meta', data: { threadId, resumed: true } };
    yield* runStream(graph, cfg, new Command({ resume: decisions || {} }));
  },
};

// Shared streaming helper — pumps a graph.stream() through to event yields,
// detects unresolved interrupts at the tail, and emits done/error/interrupt
// terminators. Used by both streamTurn and streamResume.
async function* runStream(graph, cfg, input) {
  try {
    const stream = await graph.stream(input, { ...cfg, streamMode: 'updates' });
    for await (const update of stream) {
      for (const [, partial] of Object.entries(update)) {
        // partial may itself be a list of node outputs in some shapes.
        const msgs = partial?.messages || [];
        for (const m of msgs) yield { type: 'message', data: serializeMessage(m) };
      }
    }
    // After the stream drains, check whether the graph is paused on an
    // interrupt — if so, surface the payload so the UI can prompt the user.
    const state = await graph.getState(cfg);
    const pending = (state?.tasks || []).flatMap((t) => t.interrupts || []);
    if (pending.length) {
      yield { type: 'interrupt', data: { interrupts: pending.map((i) => i.value) } };
    } else {
      yield { type: 'done' };
    }
  } catch (err) {
    yield { type: 'error', data: { message: err.message || String(err) } };
  }
}
