const STORAGE_KEY = 'homelab.host';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);

export function rewriteUrl(url, base) {
  if (!url || !base) return url;
  try {
    const u = new URL(url);
    if (LOCAL_HOSTS.has(u.hostname)) u.hostname = base;
    return u.toString();
  } catch {
    return url;
  }
}

export function pickDefaultHost(hosts) {
  if (!hosts?.length) return null;
  const stored = typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY);
  if (stored) {
    const hit = hosts.find(h => h.id === stored);
    if (hit) return hit.id;
  }
  const here = typeof window !== 'undefined' ? window.location.hostname : '';
  for (const h of hosts) {
    if (!h.match) continue;
    try { if (new RegExp(h.match).test(here)) return h.id; } catch {}
  }
  return hosts[0].id;
}

export function persistHost(id) {
  try { localStorage.setItem(STORAGE_KEY, id); } catch {}
}
