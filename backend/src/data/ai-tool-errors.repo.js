// AI tool-error journal. Stores one row per (tool, error) pair; subsequent
// occurrences bump count + last_seen and overwrite args_sample with the most
// recent payload. The recent() rows are injected into each tool's description
// on the next turn so the model self-corrects.

import { db } from './db.js';

const stmts = {
  upsert: db.prepare(`
    INSERT INTO ai_tool_errors (tool, error, args_sample)
    VALUES (@tool, @error, @args_sample)
    ON CONFLICT(tool, error) DO UPDATE SET
      count       = count + 1,
      last_seen   = strftime('%s','now'),
      args_sample = excluded.args_sample
  `),
  recent: db.prepare(`
    SELECT id, tool, error, args_sample, hint, count, first_seen, last_seen
    FROM ai_tool_errors
    WHERE tool = @tool AND muted = 0 AND last_seen >= @since
    ORDER BY last_seen DESC
    LIMIT @limit
  `),
  list: db.prepare(`
    SELECT id, tool, error, args_sample, hint, count, first_seen, last_seen, muted
    FROM ai_tool_errors
    ORDER BY last_seen DESC
    LIMIT @limit
  `),
  get:  db.prepare(`SELECT * FROM ai_tool_errors WHERE id = ?`),
  findByToolErrorPrefix: db.prepare(`
    SELECT id FROM ai_tool_errors
    WHERE tool = @tool AND error LIKE @pattern
    ORDER BY last_seen DESC
    LIMIT 1
  `),
  setHint: db.prepare(`
    UPDATE ai_tool_errors SET hint = @hint WHERE id = @id
  `),
  setMuted: db.prepare(`
    UPDATE ai_tool_errors SET muted = @muted WHERE id = @id
  `),
  remove: db.prepare(`DELETE FROM ai_tool_errors WHERE id = ?`),
  clearForTool: db.prepare(`DELETE FROM ai_tool_errors WHERE tool = ?`),
  clearAll: db.prepare(`DELETE FROM ai_tool_errors`),
};

function clampError(s) {
  if (typeof s !== 'string') s = String(s ?? '');
  s = s.trim();
  return s.length > 500 ? s.slice(0, 500) + '…' : s;
}

function clampArgs(args) {
  try {
    const j = JSON.stringify(args);
    if (!j) return null;
    return j.length > 1000 ? j.slice(0, 1000) + '…' : j;
  } catch {
    return null;
  }
}

export const aiToolErrorsRepo = {
  // Best-effort: any failure here must not break the agent.
  record({ tool, error, args }) {
    try {
      if (!tool || !error) return null;
      stmts.upsert.run({
        tool,
        error:       clampError(error),
        args_sample: clampArgs(args),
      });
    } catch (e) {
      console.warn('[ai-tool-errors] record failed:', e.message);
    }
  },

  // Used by ai-tools.js to build the "recent pitfalls" block.
  recent({ tool, limit = 3, sinceDays = 14 }) {
    const since = Math.floor(Date.now() / 1000) - sinceDays * 86400;
    return stmts.recent.all({ tool, limit, since });
  },

  list({ limit = 200 } = {}) {
    return stmts.list.all({ limit });
  },

  get(id) {
    return stmts.get.get(id) || null;
  },

  // Called by the agent's tool_pitfall_set_hint tool. Matches the latest
  // pitfall whose error contains `errorSubstring` for that tool.
  setHintByMatch({ tool, errorSubstring, hint }) {
    const row = stmts.findByToolErrorPrefix.get({
      tool,
      pattern: `%${errorSubstring}%`,
    });
    if (!row) return null;
    stmts.setHint.run({ id: row.id, hint });
    return stmts.get.get(row.id);
  },

  setHint(id, hint) {
    stmts.setHint.run({ id, hint });
    return stmts.get.get(id);
  },

  setMuted(id, muted) {
    stmts.setMuted.run({ id, muted: muted ? 1 : 0 });
    return stmts.get.get(id);
  },

  remove(id) { stmts.remove.run(id); },

  clear({ tool } = {}) {
    if (tool) stmts.clearForTool.run(tool);
    else stmts.clearAll.run();
  },
};
