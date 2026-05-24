import { aiService } from '../services/ai.service.js';
import { aiAgent }   from '../services/ai-agent.js';
import { aiGraph }   from '../data/ai-graph.js';
import { aiToolErrorsRepo } from '../data/ai-tool-errors.repo.js';
import { HttpError } from '../lib/errors.js';

// Helper: write SSE headers and pump an async-iterable of {type, data} events
// to the response. Shared between turnStream and turnResume.
async function pipeSseEvents(req, res, iterable) {
  res.set({
    'Content-Type':  'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection':    'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  let closed = false;
  req.on('close', () => { closed = true; });
  try {
    for await (const ev of iterable) {
      if (closed) break;
      res.write(`event: ${ev.type}\n`);
      res.write(`data: ${JSON.stringify(ev.data || {})}\n\n`);
    }
  } catch (err) {
    try {
      res.write(`event: error\n`);
      res.write(`data: ${JSON.stringify({ message: err.message || String(err) })}\n\n`);
    } catch {}
  } finally {
    try { res.end(); } catch {}
  }
}

export const aiController = {
  // ─── legacy ───────────────────────────────────────────────────────────
  status(_req, res) { res.json(aiService.status()); },

  async chat(req, res) {
    const { messages, model, includeContext } = req.body || {};
    if (!Array.isArray(messages)) throw HttpError.badRequest('messages array required');
    res.json(await aiService.chat({ messages, model, includeContext }));
  },

  // ─── conversations ────────────────────────────────────────────────────
  async listConversations(_req, res) {
    res.json(await aiService.listConversations());
  },

  async createConversation(req, res) {
    const { title, model } = req.body || {};
    res.status(201).json(await aiService.createConversation({ title, model }));
  },

  async getConversation(req, res) {
    res.json(await aiService.getConversationWithMessages(req.params.id));
  },

  async updateConversation(req, res) {
    const { title, model } = req.body || {};
    res.json(await aiService.updateConversation(req.params.id, { title, model }));
  },

  async deleteConversation(req, res) {
    await aiService.deleteConversation(req.params.id);
    res.status(204).end();
  },

  async turn(req, res) {
    const { content } = req.body || {};
    if (!content || typeof content !== 'string') throw HttpError.badRequest('content (string) required');
    res.json(await aiService.turn({ conversationId: req.params.id, content }));
  },

  // Same as turn() but emits SSE events as the agent executes. The browser
  // EventSource consumer renders tool-call cards live.
  async turnStream(req, res) {
    const content = req.query.content || '';
    if (!content) throw HttpError.badRequest('content (query string) required');
    await aiGraph.getConversation(req.params.id);
    await pipeSseEvents(req, res, aiAgent.streamTurn({ threadId: req.params.id, userMessage: content }));
    try { await aiGraph.touchConversation(req.params.id); } catch {}
  },

  // Resume a paused graph waiting on a confirm_tools interrupt. Request body
  // is { decisions: { [call_id]: 'approve' | 'deny' } }. Response is SSE.
  async turnResume(req, res) {
    const decisions = req.body?.decisions;
    if (!decisions || typeof decisions !== 'object') {
      throw HttpError.badRequest('decisions object required');
    }
    await aiGraph.getConversation(req.params.id);
    await pipeSseEvents(req, res, aiAgent.streamResume({ threadId: req.params.id, decisions }));
    try { await aiGraph.touchConversation(req.params.id); } catch {}
  },

  // ─── memories ─────────────────────────────────────────────────────────
  async listMemories(req, res) {
    const { search, tag, limit } = req.query;
    res.json(await aiService.listMemories({
      search,
      tag,
      limit: limit ? Number(limit) : undefined,
    }));
  },

  async createMemory(req, res) {
    const { key, content, tags } = req.body || {};
    res.status(201).json(await aiService.createMemory({ key, content, tags }));
  },

  async getMemory(req, res) {
    res.json(await aiService.getMemory(req.params.id));
  },

  async updateMemory(req, res) {
    const { key, content, tags } = req.body || {};
    res.json(await aiService.updateMemory(req.params.id, { key, content, tags }));
  },

  async deleteMemory(req, res) {
    await aiService.deleteMemory(req.params.id);
    res.status(204).end();
  },

  // ─── tool-error journal (agent self-improvement) ──────────────────────
  listToolErrors(req, res) {
    const limit = req.query.limit ? Number(req.query.limit) : 200;
    res.json({ rows: aiToolErrorsRepo.list({ limit }) });
  },

  updateToolError(req, res) {
    const id   = Number(req.params.id);
    const { hint, muted } = req.body || {};
    if (!aiToolErrorsRepo.get(id)) throw HttpError.notFound(`tool error ${id} not found`);
    let row;
    if (typeof hint  === 'string')  row = aiToolErrorsRepo.setHint(id, hint);
    if (typeof muted === 'boolean') row = aiToolErrorsRepo.setMuted(id, muted);
    res.json(row || aiToolErrorsRepo.get(id));
  },

  deleteToolError(req, res) {
    aiToolErrorsRepo.remove(Number(req.params.id));
    res.status(204).end();
  },

  clearToolErrors(req, res) {
    aiToolErrorsRepo.clear({ tool: req.query.tool });
    res.status(204).end();
  },
};
