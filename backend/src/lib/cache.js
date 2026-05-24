// Tiny in-memory TTL cache so the API stays snappy even if upstream calls
// (docker, systemd) get slow. Each value holds its own refresh promise so a
// burst of requests collapses into a single upstream call.
export function ttlCache(loader, ttlMs) {
  let value;
  let expires = 0;
  let inflight = null;

  return async function get() {
    const now = Date.now();
    if (value !== undefined && now < expires) return value;
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        value = await loader();
        expires = Date.now() + ttlMs;
        return value;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  };
}
