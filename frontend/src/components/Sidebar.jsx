import React from 'react';
import { NavLink } from 'react-router-dom';
import { ChevronsLeft, ChevronsRight, Terminal } from 'lucide-react';
import { PAGES, GROUPS } from '../pages/registry.jsx';
import { cn } from '../lib/cn.js';

const STORAGE_KEY = 'homelab.sidebar.collapsed';

export function Sidebar() {
  const [collapsed, setCollapsed] = React.useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
  });
  React.useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0'); } catch {}
  }, [collapsed]);

  const grouped = React.useMemo(() => {
    return GROUPS.map(g => ({
      ...g,
      items: PAGES.filter(p => p.group === g.id),
    })).filter(g => g.items.length);
  }, []);

  return (
    <aside
      className={cn(
        'sticky top-0 h-screen flex flex-col shrink-0 border-r border-border bg-surface/40 backdrop-blur-sm transition-[width] duration-200',
        collapsed ? 'w-[60px]' : 'w-[220px]',
      )}
    >
      {/* logo */}
      <div className="h-[60px] flex items-center px-4 border-b border-border gap-2.5">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-up/10 text-up shrink-0">
          <Terminal size={16} strokeWidth={2} />
        </div>
        {!collapsed && (
          <div className="font-mono text-sm tracking-tight text-text-bright">
            home<span className="text-up">.</span>lab
          </div>
        )}
      </div>

      {/* nav groups */}
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-4">
        {grouped.map(g => (
          <div key={g.id}>
            {!collapsed && g.label && (
              <div className="px-2.5 mb-1.5 font-mono text-[9.5px] uppercase tracking-[0.22em] text-text-faint">
                {g.label}
              </div>
            )}
            <ul className="space-y-0.5">
              {g.items.map(p => {
                const Icon = p.icon;
                return (
                  <li key={p.path}>
                    <NavLink
                      end={p.path === '/'}
                      to={p.path}
                      title={collapsed ? p.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'group flex items-center gap-3 rounded-md px-2.5 py-2 font-mono text-[12.5px] tracking-[0.02em] transition-colors relative',
                          collapsed && 'justify-center px-0',
                          isActive
                            ? 'bg-surface-3 text-text-bright shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
                            : 'text-text-dim hover:text-text hover:bg-surface-2',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            size={16}
                            strokeWidth={1.7}
                            className={cn('shrink-0', isActive && 'text-info')}
                          />
                          {!collapsed && (
                            <>
                              <span className="flex-1 truncate">{p.label}</span>
                              {p.status === 'planned' && (
                                <span className="text-[9px] tracking-wider text-text-faint">
                                  {p.phase}
                                </span>
                              )}
                              {p.status === 'live' && (
                                <span className="h-1.5 w-1.5 rounded-full bg-up shadow-[0_0_6px_rgba(61,220,151,0.6)]" />
                              )}
                            </>
                          )}
                          {isActive && (
                            <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-info" />
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* footer / collapse toggle */}
      <button
        onClick={() => setCollapsed(c => !c)}
        className={cn(
          'border-t border-border px-3 py-2.5 flex items-center gap-2 font-mono text-[11px] text-text-dim hover:text-text hover:bg-surface-2 transition-colors',
          collapsed && 'justify-center',
        )}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <ChevronsRight size={14} /> : <ChevronsLeft size={14} />}
        {!collapsed && <span>collapse</span>}
      </button>
    </aside>
  );
}
