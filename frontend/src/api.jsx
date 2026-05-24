// React data layer — owns polling cadence + shared state. Calls into the
// `services/` API layer for the actual HTTP. Components consume via the hooks
// below (`useSystem`, `useServices`, `useHost`) — they never fetch directly.

import React from 'react';
import { servicesApi, systemApi } from './services/index.js';
import { pickDefaultHost, persistHost } from './lib/hosts.js';

// ────────────────────────────────────────────────────────────────────────────
// Polling primitive
// ────────────────────────────────────────────────────────────────────────────

function usePollState(fn, ms) {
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
  }, [tick, ms]);
  return [state.data, state.error, tick];
}

// ────────────────────────────────────────────────────────────────────────────
// Shared poll context — Topbar and pages all consume the same data
// ────────────────────────────────────────────────────────────────────────────

const DataCtx = React.createContext(null);

export function DataProvider({ children }) {
  const [system,  systemErr]   = usePollState(systemApi.snapshot,   2500);
  const [svcResp, svcErr]      = usePollState(servicesApi.list,     4000);
  const [hostId,  setHostIdState] = React.useState(null);

  const hosts = svcResp?.hosts || [];
  React.useEffect(() => {
    if (hostId == null && hosts.length) setHostIdState(pickDefaultHost(hosts));
  }, [hosts, hostId]);

  const setHostId = React.useCallback((id) => {
    setHostIdState(id);
    persistHost(id);
  }, []);

  const activeHost = hosts.find((h) => h.id === hostId) || hosts[0] || null;

  const value = React.useMemo(
    () => ({ system, systemErr, svcResp, svcErr, hostId, setHostId, activeHost }),
    [system, systemErr, svcResp, svcErr, hostId, setHostId, activeHost],
  );
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

// ────────────────────────────────────────────────────────────────────────────
// Hooks
// ────────────────────────────────────────────────────────────────────────────

export function useSystem() {
  const ctx = React.useContext(DataCtx);
  if (!ctx) throw new Error('useSystem must be inside <DataProvider>');
  return [ctx.system, ctx.systemErr];
}

export function useServices() {
  const ctx = React.useContext(DataCtx);
  if (!ctx) throw new Error('useServices must be inside <DataProvider>');
  return [ctx.svcResp, ctx.svcErr];
}

export function useHost() {
  const ctx = React.useContext(DataCtx);
  if (!ctx) throw new Error('useHost must be inside <DataProvider>');
  return {
    hosts: ctx.svcResp?.hosts || [],
    hostId: ctx.hostId,
    activeHost: ctx.activeHost,
    setHostId: ctx.setHostId,
  };
}

// Escape hatch for any future widget that wants a custom cadence.
export function usePoll(fn, ms) {
  return usePollState(fn, ms);
}
