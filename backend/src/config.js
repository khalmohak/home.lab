// Environment-driven config. One source of truth — everything else imports
// this rather than reading process.env directly.
export const config = {
  port:   Number(process.env.PORT) || 3737,
  dbPath: process.env.DB_PATH || './data/homelab.db',
  // Host filesystem is bind-mounted at this path inside the container.
  hostRootfs: process.env.HOST_ROOTFS || '/host/rootfs',
  // Dashboard's own writable state dir.
  dataDir:    process.env.DATA_DIR    || '/data',
  // Native Postgres connection — backend uses network_mode: host so 127.0.0.1
  // is the host loopback. PG_PASSWORD must be set via env (.env file or
  // shell env); there is no built-in default.
  pg: {
    host:     process.env.PG_HOST     || '127.0.0.1',
    port:     Number(process.env.PG_PORT) || 5433,
    user:     process.env.PG_USER     || 'postgres',
    password: process.env.PG_PASSWORD || '',
    // Default DB for admin queries (most catalog tables are global, but
    // pg_database_size + per-DB operations want a connection).
    adminDb:  process.env.PG_ADMIN_DB || 'postgres',
  },
  // Where pg_dump outputs land. Mounted at the same path on host + container.
  backupsDir: process.env.PG_BACKUPS_DIR || '/var/backups/postgres',
  // AI agent runtime — LangGraph stores thread checkpoints here (a separate
  // SQLite file from the main dashboard DB, kept distinct so it can be
  // wiped/rebuilt without touching dashboard state).
  aiAgentDbPath: process.env.AI_AGENT_DB_PATH || './data/homelab-ai-agent.db',
  // Neo4j graph store — conversations metadata, agent memories, future
  // entity graph. Lazy-connected; the backend boots fine if Neo4j is down
  // and only AI features fail.
  neo4j: {
    uri:      process.env.NEO4J_URI      || 'bolt://127.0.0.1:7687',
    user:     process.env.NEO4J_USER     || 'neo4j',
    // NEO4J_PASSWORD must be set via env — see .env.example.
    password: process.env.NEO4J_PASSWORD || '',
  },
};
