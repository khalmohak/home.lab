// Neo4j connection + CRUD for AI-side data (conversations metadata, memories).
//
// Why a graph DB: the entities the agent reasons about (conversations,
// memories, eventually services/secrets/hosts as nodes) all have natural
// relationships. Starting with two simple node types keeps slice 1 honest;
// edges and richer entities land in later slices.
//
// Conversation *messages* are NOT stored here — LangGraph's SqliteSaver owns
// the message log keyed by thread_id (which equals Conversation.id). This
// avoids double-bookkeeping; the UI reads messages via graph.getState().

import neo4j from 'neo4j-driver';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';

let driver = null;
let initPromise = null;

function getDriver() {
  if (!driver) {
    driver = neo4j.driver(
      config.neo4j.uri,
      neo4j.auth.basic(config.neo4j.user, config.neo4j.password),
      { disableLosslessIntegers: true }
    );
  }
  return driver;
}

// Run once on first use — creates uniqueness constraints + a key index on
// memories. Cypher is idempotent (`IF NOT EXISTS`) so re-running is safe.
async function ensureSchema() {
  const session = getDriver().session();
  try {
    await session.run(
      'CREATE CONSTRAINT conversation_id_unique IF NOT EXISTS FOR (c:Conversation) REQUIRE c.id IS UNIQUE'
    );
    await session.run(
      'CREATE CONSTRAINT memory_id_unique IF NOT EXISTS FOR (m:Memory) REQUIRE m.id IS UNIQUE'
    );
    await session.run(
      'CREATE INDEX memory_key_index IF NOT EXISTS FOR (m:Memory) ON (m.key)'
    );
  } finally {
    await session.close();
  }
}

// Lazy + cached. First call kicks off the init; concurrent callers wait on
// the same promise. Wraps connection failures into a 503 so the API surfaces
// "neo4j unreachable" rather than a generic 500.
export async function aiGraphReady() {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        await getDriver().verifyConnectivity();
        await ensureSchema();
      } catch (err) {
        initPromise = null; // allow retry on next request
        throw HttpError.upstream(`neo4j unreachable at ${config.neo4j.uri}: ${err.message}`);
      }
    })();
  }
  return initPromise;
}

// Shape helper — Neo4j returns properties as a plain object via .properties.
function conversationRow(node) {
  if (!node) return null;
  const p = node.properties || node;
  return {
    id:         p.id,
    title:      p.title,
    model:      p.model,
    created_at: Number(p.created_at),
    updated_at: Number(p.updated_at),
  };
}

function memoryRow(node) {
  if (!node) return null;
  const p = node.properties || node;
  return {
    id:         p.id,
    key:        p.key,
    content:    p.content,
    tags:       p.tags || [],
    created_at: Number(p.created_at),
    updated_at: Number(p.updated_at),
  };
}

// ─── conversations ────────────────────────────────────────────────────────
export const aiGraph = {
  async createConversation({ title, model }) {
    await aiGraphReady();
    const id  = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const session = getDriver().session();
    try {
      const result = await session.run(
        `CREATE (c:Conversation {
           id: $id, title: $title, model: $model,
           created_at: $now, updated_at: $now
         }) RETURN c`,
        { id, title: title || 'New conversation', model: model || null, now }
      );
      return conversationRow(result.records[0].get('c'));
    } finally {
      await session.close();
    }
  },

  async listConversations({ limit = 100 } = {}) {
    await aiGraphReady();
    const session = getDriver().session();
    try {
      const result = await session.run(
        `MATCH (c:Conversation) RETURN c ORDER BY c.updated_at DESC LIMIT $limit`,
        { limit: neo4j.int(limit) }
      );
      return result.records.map((r) => conversationRow(r.get('c')));
    } finally {
      await session.close();
    }
  },

  async getConversation(id) {
    await aiGraphReady();
    const session = getDriver().session();
    try {
      const result = await session.run(
        `MATCH (c:Conversation { id: $id }) RETURN c`,
        { id }
      );
      if (!result.records.length) throw HttpError.notFound(`conversation ${id} not found`);
      return conversationRow(result.records[0].get('c'));
    } finally {
      await session.close();
    }
  },

  async updateConversation(id, { title, model } = {}) {
    await aiGraphReady();
    const now = Math.floor(Date.now() / 1000);
    const session = getDriver().session();
    try {
      const result = await session.run(
        `MATCH (c:Conversation { id: $id })
         SET c.title      = COALESCE($title, c.title),
             c.model      = COALESCE($model, c.model),
             c.updated_at = $now
         RETURN c`,
        { id, title: title ?? null, model: model ?? null, now }
      );
      if (!result.records.length) throw HttpError.notFound(`conversation ${id} not found`);
      return conversationRow(result.records[0].get('c'));
    } finally {
      await session.close();
    }
  },

  async touchConversation(id) {
    await aiGraphReady();
    const now = Math.floor(Date.now() / 1000);
    const session = getDriver().session();
    try {
      await session.run(
        `MATCH (c:Conversation { id: $id }) SET c.updated_at = $now`,
        { id, now }
      );
    } finally {
      await session.close();
    }
  },

  async deleteConversation(id) {
    await aiGraphReady();
    const session = getDriver().session();
    try {
      await session.run(
        `MATCH (c:Conversation { id: $id }) DETACH DELETE c`,
        { id }
      );
    } finally {
      await session.close();
    }
  },

  // ─── memories ───────────────────────────────────────────────────────────
  async createMemory({ key, content, tags }) {
    await aiGraphReady();
    if (!key || !content) throw HttpError.badRequest('key and content required');
    const id  = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const session = getDriver().session();
    try {
      const result = await session.run(
        `CREATE (m:Memory {
           id: $id, key: $key, content: $content,
           tags: $tags, created_at: $now, updated_at: $now
         }) RETURN m`,
        { id, key, content, tags: tags || [], now }
      );
      return memoryRow(result.records[0].get('m'));
    } finally {
      await session.close();
    }
  },

  async listMemories({ limit = 200, search, tag } = {}) {
    await aiGraphReady();
    const session = getDriver().session();
    const where  = [];
    const params = { limit: neo4j.int(limit) };
    if (search) { where.push('(toLower(m.key) CONTAINS toLower($search) OR toLower(m.content) CONTAINS toLower($search))'); params.search = search; }
    if (tag)    { where.push('$tag IN m.tags'); params.tag = tag; }
    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    try {
      const result = await session.run(
        `MATCH (m:Memory) ${whereClause}
         RETURN m ORDER BY m.updated_at DESC LIMIT $limit`,
        params
      );
      return result.records.map((r) => memoryRow(r.get('m')));
    } finally {
      await session.close();
    }
  },

  async getMemory(id) {
    await aiGraphReady();
    const session = getDriver().session();
    try {
      const result = await session.run(
        `MATCH (m:Memory { id: $id }) RETURN m`,
        { id }
      );
      if (!result.records.length) throw HttpError.notFound(`memory ${id} not found`);
      return memoryRow(result.records[0].get('m'));
    } finally {
      await session.close();
    }
  },

  async updateMemory(id, { key, content, tags } = {}) {
    await aiGraphReady();
    const now = Math.floor(Date.now() / 1000);
    const session = getDriver().session();
    try {
      const result = await session.run(
        `MATCH (m:Memory { id: $id })
         SET m.key        = COALESCE($key, m.key),
             m.content    = COALESCE($content, m.content),
             m.tags       = COALESCE($tags, m.tags),
             m.updated_at = $now
         RETURN m`,
        { id, key: key ?? null, content: content ?? null, tags: tags ?? null, now }
      );
      if (!result.records.length) throw HttpError.notFound(`memory ${id} not found`);
      return memoryRow(result.records[0].get('m'));
    } finally {
      await session.close();
    }
  },

  async deleteMemory(id) {
    await aiGraphReady();
    const session = getDriver().session();
    try {
      await session.run(`MATCH (m:Memory { id: $id }) DETACH DELETE m`, { id });
    } finally {
      await session.close();
    }
  },

  async close() {
    if (driver) {
      await driver.close();
      driver = null;
      initPromise = null;
    }
  },
};
