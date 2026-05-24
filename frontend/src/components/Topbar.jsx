import React from 'react';
import { useLocation } from 'react-router-dom';
import { Wifi, Server, Clock as ClockIcon, SquareTerminal, Sparkles, LogOut } from 'lucide-react';
import { authApi } from '../services/index.js';
import { toast } from 'sonner';
import { PAGES } from '../pages/registry.jsx';
import { HostSwitcher } from './HostSwitcher.jsx';
import { useSystem, useHost } from '../api.jsx';

function useClock() {
  const [now, setNow] = React.useState(new Date());
  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function fmtUptime(sec) {
  if (!sec || sec < 0) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

export function Topbar({ onOpenTerminal, onOpenAi }) {
  const [authStatus, setAuthStatus] = React.useState(null);
  React.useEffect(() => {
    authApi.status().then(setAuthStatus).catch(() => {});
  }, []);

  const logout = async () => {
    try { await authApi.logout(); } catch {}
    authApi.setToken(null);
    toast.success('signed out');
    window.dispatchEvent(new CustomEvent('homelab:unauthorized'));
  };
  const location = useLocation();
  const page = PAGES.find(p => p.path === location.pathname) || PAGES[0];
  const [system] = useSystem();
  const { hosts, hostId, setHostId } = useHost();

  const now = useClock();
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const host = system?.host;

  return (
    <div className="sticky top-0 z-10 h-[60px] flex items-center gap-4 px-6 border-b border-border bg-bg/70 backdrop-blur-md">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-mono text-[11px] text-text-faint">~/</span>
        <span className="font-mono text-sm text-text-bright tracking-tight truncate">
          {page.label}
        </span>
        <span className="ml-1 h-[14px] w-[7px] bg-up rounded-sm animate-blink shadow-[0_0_10px_rgba(61,220,151,0.45)]" />
      </div>

      <div className="flex-1" />

      <div className="flex items-center gap-1">
        <TopbarButton onClick={onOpenAi} icon={Sparkles} hint="ask ai (⌘I)" />
        <TopbarButton onClick={onOpenTerminal} icon={SquareTerminal} hint="host terminal (⌘J)" />
      </div>

      {hosts.length > 0 && (
        <HostSwitcher hosts={hosts} value={hostId} onChange={setHostId} compact />
      )}

      {host && (
        <div className="hidden md:flex items-center gap-4 font-mono text-[11px] text-text-dim">
          <span className="inline-flex items-center gap-1.5">
            <Server size={12} className="text-text-dimmer" />
            <span className="text-text">{host.hostname}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Wifi size={12} className="text-text-dimmer" />
            <span>up {fmtUptime(host.uptimeSec)}</span>
          </span>
        </div>
      )}

      <div className="inline-flex items-center gap-1.5 font-mono text-[12px] text-text tabular-nums">
        <ClockIcon size={12} className="text-text-dimmer" />
        {time}
      </div>

      {authStatus?.required && (
        <button
          onClick={logout}
          title={`signed in as ${authStatus.username} · sign out`}
          className="grid h-7 w-7 place-items-center rounded-md text-text-dim hover:text-down hover:bg-down/10 transition-colors ml-1"
        >
          <LogOut size={13} strokeWidth={1.7} />
        </button>
      )}
    </div>
  );
}

function TopbarButton({ icon: Icon, hint, onClick }) {
  return (
    <button
      onClick={onClick}
      title={hint}
      className="grid h-7 w-7 place-items-center rounded-md text-text-dim hover:text-text-bright hover:bg-surface-2 transition-colors"
    >
      <Icon size={13} strokeWidth={1.7} />
    </button>
  );
}
