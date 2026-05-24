import { apiGet, apiPost, apiPatch, apiDelete, sseUrl, API_BASE, auth } from '../api/client.js';

export const aiApi = {
  status: () => apiGet('/ai/status'),

  // Legacy one-shot chat (used by the Ask AI sheet — no tools, no persistence).
  chat: ({ messages, model, includeContext = true }) =>
    apiPost('/ai/chat', { messages, model, includeContext }),

  // ─── conversations ────────────────────────────────────────────────────
  conversations: {
    list:   ()                       => apiGet('/ai/conversations'),
    create: ({ title, model } = {})  => apiPost('/ai/conversations', { title, model }),
    get:    (id)                     => apiGet(`/ai/conversations/${id}`),
    update: (id, fields)             => apiPatch(`/ai/conversations/${id}`, fields),
    remove: (id)                     => apiDelete(`/ai/conversations/${id}`),
    turn:   (id, content)            => apiPost(`/ai/conversations/${id}/turn`, { content }),
  },

  // ─── memories ─────────────────────────────────────────────────────────
  memories: {
    list:   (params = {}) => {
      const q = new URLSearchParams();
      if (params.search) q.set('search', params.search);
      if (params.tag)    q.set('tag', params.tag);
      if (params.limit)  q.set('limit', String(params.limit));
      const qs = q.toString();
      return apiGet(`/ai/memories${qs ? `?${qs}` : ''}`);
    },
    create: (fields)        => apiPost('/ai/memories', fields),
    update: (id, fields)    => apiPatch(`/ai/memories/${id}`, fields),
    remove: (id)            => apiDelete(`/ai/memories/${id}`),
  },

  // ─── tool-error journal (pitfalls) ────────────────────────────────────
  toolErrors: {
    list:   ({ limit } = {}) => {
      const qs = limit ? `?limit=${limit}` : '';
      return apiGet(`/ai/tool-errors${qs}`);
    },
    update: (id, fields)    => apiPatch(`/ai/tool-errors/${id}`, fields),
    remove: (id)            => apiDelete(`/ai/tool-errors/${id}`),
    clear:  ({ tool } = {}) => apiDelete(`/ai/tool-errors${tool ? `?tool=${encodeURIComponent(tool)}` : ''}`),
  },

  // ─── streaming turn ──────────────────────────────────────────────────
  // Opens an EventSource and dispatches `{ type, data }` events to onEvent.
  // Returns a close function. Events: meta, message, done, error.
  streamTurn(conversationId, content, onEvent) {
    const url = sseUrl(`/ai/conversations/${conversationId}/turn/stream?content=${encodeURIComponent(content)}`);
    const es = new EventSource(url);
    // The server closes the connection after sending `done` OR `interrupt`
    // (graph is paused, will be resumed via /resume). Browsers then fire
    // EventSource's generic 'error' for the disconnect — guard against
    // surfacing that as a failure.
    let finished = false;
    const wrap = (type) => (e) => {
      let data = {};
      try { data = e.data ? JSON.parse(e.data) : {}; } catch {}
      if (type === 'done' || type === 'error' || type === 'interrupt') finished = true;
      onEvent({ type, data });
      if (type === 'done' || type === 'error' || type === 'interrupt') es.close();
    };
    es.addEventListener('meta',      wrap('meta'));
    es.addEventListener('message',   wrap('message'));
    es.addEventListener('interrupt', wrap('interrupt'));
    es.addEventListener('done',      wrap('done'));
    es.addEventListener('error',     (e) => {
      if (finished) return; // benign close after done
      let data = {};
      try { data = e.data ? JSON.parse(e.data) : {}; } catch {}
      finished = true;
      onEvent({ type: 'error', data: { message: data.message || 'stream closed unexpectedly' } });
      es.close();
    });
    return () => { finished = true; try { es.close(); } catch {} };
  },

  // Resume a paused turn (waiting on confirm_tools interrupt). decisions is a
  // map of { [call_id]: 'approve' | 'deny' }. Streams the continuation via
  // POST SSE (EventSource is GET-only, so we use fetch + a small SSE parser).
  // Returns a close function.
  resumeTurn(conversationId, decisions, onEvent) {
    const ctrl = new AbortController();
    let finished = false;

    (async () => {
      const headers = { 'Content-Type': 'application/json' };
      if (auth.token) headers['Authorization'] = `Bearer ${auth.token}`;
      let res;
      try {
        res = await fetch(`${API_BASE}/ai/conversations/${conversationId}/turn/resume`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ decisions }),
          signal: ctrl.signal,
        });
      } catch (e) {
        if (!finished) { finished = true; onEvent({ type: 'error', data: { message: e.message } }); }
        return;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        onEvent({ type: 'error', data: { message: text || `HTTP ${res.status}` } });
        return;
      }
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (reader) {
        let chunk;
        try { chunk = await reader.read(); }
        catch (e) {
          if (!finished) { finished = true; onEvent({ type: 'error', data: { message: e.message } }); }
          return;
        }
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        // SSE events are separated by blank lines.
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const raw of parts) {
          const lines = raw.split('\n');
          let type = 'message';
          let data = '';
          for (const ln of lines) {
            if (ln.startsWith('event: ')) type = ln.slice(7).trim();
            else if (ln.startsWith('data: ')) data += ln.slice(6);
          }
          let parsed = {};
          try { parsed = data ? JSON.parse(data) : {}; } catch {}
          if (type === 'done' || type === 'error') finished = true;
          onEvent({ type, data: parsed });
        }
      }
    })();

    return () => { finished = true; try { ctrl.abort(); } catch {} };
  },
};
