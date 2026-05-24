// Shared helpers for the Docker Manager tabs.
import React from 'react';
import { dockerApi } from '../../services/index.js';

// Bytes → human. Used everywhere on this page.
export function formatBytes(n) {
  if (n == null || n === 0) return '0 B';
  const abs = Math.abs(n);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(abs) / Math.log(1024)), units.length - 1);
  const v = n / Math.pow(1024, i);
  const d = v >= 100 ? 0 : v >= 10 ? 1 : 2;
  return `${v.toFixed(d)} ${units[i]}`;
}

// Unix seconds (or ms) → "5m ago" / "3h ago" / "2d ago".
export function formatRelative(ts) {
  if (!ts) return '—';
  const secs = ts > 1e12 ? ts / 1000 : ts;
  const diff = Math.max(0, Date.now() / 1000 - secs);
  if (diff < 60)        return `${Math.round(diff)}s ago`;
  if (diff < 3600)      return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400)     return `${Math.round(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)}d ago`;
  return new Date(secs * 1000).toISOString().slice(0, 10);
}

// Poll any dockerApi method on a schedule. Returns [data, error, refresh].
export function usePoll(fn, ms = 5000, deps = []) {
  const [state, setState] = React.useState({ data: null, error: null });
  const fnRef = React.useRef(fn);
  fnRef.current = fn;
  const tick = React.useCallback(async () => {
    try {
      const data = await fnRef.current();
      setState({ data, error: null });
    } catch (error) {
      setState((prev) => ({ data: prev.data, error: error.message }));
    }
  }, []);
  React.useEffect(() => {
    let alive = true;
    let timer;
    const loop = async () => {
      if (!alive) return;
      await tick();
      timer = setTimeout(loop, ms);
    };
    loop();
    return () => { alive = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ms, ...deps]);
  return [state.data, state.error, tick];
}

// State badge — small colored dot + label.
export function StateBadge({ state }) {
  const color = state === 'running'  ? 'text-up'
               : state === 'exited' || state === 'dead' ? 'text-down'
               : state === 'paused'  ? 'text-warn'
               : 'text-text-dim';
  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${color}`}>
      <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
      {state}
    </span>
  );
}

export { dockerApi };
