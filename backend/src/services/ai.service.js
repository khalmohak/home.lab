// AI service — three responsibilities:
//   1. legacy single-shot chat (no tools, no persistence) used by the existing
//      "Ask AI" sheet in the dashboard;
//   2. agent turn — runs the LangGraph tool-using agent against a persistent
//      thread keyed by conversation id;
//   3. thin pass-through for conversations + memories (stored in Neo4j).
//
// Everything that's slow / async / external is delegated to ai-agent.js or
// ai-graph.js; this file mostly assembles inputs and shapes outputs.

import { chatCompletion } from './openai.service.js';
import { settingValue }   from './settings.service.js';
import { BASE_SYSTEM_PROMPT, buildHostContext } from './ai-context.js';
import { aiAgent } from './ai-agent.js';
import { aiGraph } from '../data/ai-graph.js';
import { toolRegistry } from './ai-tools.js';

export const aiService = {
  // ─── legacy chat (unchanged behavior) ─────────────────────────────────
  async chat({ messages, model, includeContext = true }) {
    if (!Array.isArray(messages) || !messages.length) {
      const err = new Error('messages required');
      err.status = 400;
      throw err;
    }
    let systemMsg = BASE_SYSTEM_PROMPT;
    if (includeContext) {
      try {
        const ctx = await buildHostContext();
        if (ctx) systemMsg += `\n\n=== Current host state (live) ===\n${ctx}`;
      } catch { /* fall back to base prompt */ }
    }
    const finalMessages = [{ role: 'system', content: systemMsg }, ...messages];
    const result = await chatCompletion({ messages: finalMessages, model });
    return {
      message: result.choices?.[0]?.message,
      model:   result.model,
      usage:   result.usage,
    };
  },

  status() {
    const apiKey = settingValue('openai.api_key');
    // Tool count comes from the live registry so this stays correct as we
    // add/remove tools. Exclude deny-policy tools (not exposed to the model).
    const toolCount = Object.values(toolRegistry).filter((s) => s.policy !== 'deny').length;
    return {
      configured: !!apiKey,
      baseUrl:    settingValue('openai.base_url')      || 'https://api.openai.com/v1',
      model:      settingValue('openai.default_model') || 'gpt-4o',
      toolCount,
    };
  },

  // ─── conversations (Neo4j-backed metadata + LangGraph-backed messages) ─
  createConversation: ({ title, model } = {}) => aiGraph.createConversation({ title, model }),
  listConversations:  ()                       => aiGraph.listConversations(),
  getConversation:    (id)                     => aiGraph.getConversation(id),
  updateConversation: (id, fields)             => aiGraph.updateConversation(id, fields),
  deleteConversation: (id)                     => aiGraph.deleteConversation(id),

  async getConversationWithMessages(id) {
    const meta     = await aiGraph.getConversation(id);
    const messages = await aiAgent.getThreadMessages(id);
    return { ...meta, messages };
  },

  // ─── turn — the agentic loop ───────────────────────────────────────────
  async turn({ conversationId, content }) {
    if (!conversationId) {
      const err = new Error('conversationId required'); err.status = 400; throw err;
    }
    if (!content) {
      const err = new Error('content required'); err.status = 400; throw err;
    }
    // Make sure the conversation exists (also surfaces a clean 404 if not).
    await aiGraph.getConversation(conversationId);
    const result = await aiAgent.invokeTurn({ threadId: conversationId, userMessage: content });
    await aiGraph.touchConversation(conversationId);
    return result;
  },

  // ─── memories ─────────────────────────────────────────────────────────
  listMemories:  (opts)         => aiGraph.listMemories(opts),
  getMemory:     (id)           => aiGraph.getMemory(id),
  createMemory:  (fields)       => aiGraph.createMemory(fields),
  updateMemory:  (id, fields)   => aiGraph.updateMemory(id, fields),
  deleteMemory:  (id)           => aiGraph.deleteMemory(id),
};
