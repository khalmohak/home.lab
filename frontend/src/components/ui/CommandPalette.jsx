import React from 'react';
import { Command } from 'cmdk';
import * as Dialog from '@radix-ui/react-dialog';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowRight, CornerDownLeft } from 'lucide-react';
import { useServices } from '../../api.jsx';
import { PAGES } from '../../pages/registry.jsx';
import { cn } from '../../lib/cn.js';

// ⌘K / Ctrl+K palette. Sources:
//   - pages (router navigation)
//   - services (open the service drawer via a custom event)
//   - quick actions (passed in via `extraActions` prop, optional)
//
// To open the drawer for a service from outside the home page, we dispatch
// a window-level event the home page listens for. Falls back to navigating
// to /services with the id in the URL hash so the table can highlight it.
export function CommandPalette() {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [svcResp] = useServices();
  const navigate = useNavigate();

  React.useEffect(() => {
    const onKey = (e) => {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const services = svcResp?.services || [];

  const onPickPage = (path) => {
    navigate(path);
    setOpen(false);
  };
  const onPickService = (svc) => {
    window.dispatchEvent(new CustomEvent('homelab:open-service', { detail: { id: svc.id } }));
    if (location.pathname !== '/') navigate('/');
    setOpen(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed left-1/2 top-[15%] z-50 w-[92vw] max-w-2xl -translate-x-1/2 rounded-xl border border-border bg-surface shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none focus:outline-none overflow-hidden"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <Dialog.Description className="sr-only">
            Jump to a page or a service. Type to filter, ↑↓ to navigate, ↵ to select, esc to close.
          </Dialog.Description>

          <Command
            label="Command palette"
            shouldFilter
            className="font-mono"
          >
            <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
              <Search size={14} className="text-text-dimmer" />
              <Command.Input
                placeholder="type to jump to a page, service, or action…"
                value={query}
                onValueChange={setQuery}
                className="flex-1 bg-transparent text-sm text-text placeholder:text-text-dimmer outline-none"
                autoFocus
              />
              <span className="font-mono text-[10px] tracking-[0.08em] text-text-dimmer">ESC</span>
            </div>

            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              <Command.Empty className="px-4 py-8 text-center text-xs text-text-dimmer">
                no matches.
              </Command.Empty>

              <Command.Group heading="pages" className="text-[10px] uppercase tracking-[0.18em] text-text-faint px-2 pt-2 pb-1">
                {PAGES.map((p) => {
                  const Icon = p.icon;
                  return (
                    <CommandItem
                      key={p.path}
                      value={`page ${p.label} ${p.path}`}
                      onSelect={() => onPickPage(p.path)}
                    >
                      <Icon size={13} strokeWidth={1.7} className="text-text-dimmer" />
                      <span className="flex-1">{p.label}</span>
                      <span className="font-mono text-[10px] text-text-faint">{p.path}</span>
                    </CommandItem>
                  );
                })}
              </Command.Group>

              {services.length > 0 && (
                <Command.Group heading="services" className="text-[10px] uppercase tracking-[0.18em] text-text-faint px-2 pt-3 pb-1">
                  {services.slice(0, 200).map((s) => (
                    <CommandItem
                      key={s.id}
                      value={`service ${s.name} ${s.ref} ${s.kind} ${s.category}`}
                      onSelect={() => onPickService(s)}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full shrink-0',
                          s.status === 'up'        && 'bg-up shadow-[0_0_6px_rgba(61,220,151,0.5)]',
                          s.status === 'unhealthy' && 'bg-warn',
                          s.status === 'down'      && 'bg-down',
                          s.status === 'idle'      && 'bg-warn opacity-60',
                          (!s.status || s.status === 'missing' || s.status === 'static') && 'bg-mute',
                        )}
                      />
                      <span className="flex-1">{s.name}</span>
                      <span className="font-mono text-[10px] text-text-faint">{s.kind}</span>
                      <span className="font-mono text-[10px] text-text-dimmer truncate max-w-[180px]">{s.ref}</span>
                    </CommandItem>
                  ))}
                </Command.Group>
              )}
            </Command.List>

            <div className="flex items-center gap-4 border-t border-border px-4 py-2 font-mono text-[10px] text-text-faint">
              <span className="inline-flex items-center gap-1">↑↓ navigate</span>
              <span className="inline-flex items-center gap-1"><CornerDownLeft size={10}/> select</span>
              <span className="ml-auto">⌘K to toggle</span>
            </div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CommandItem({ children, value, onSelect }) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className={cn(
        'flex items-center gap-3 rounded-md px-3 py-2 text-sm text-text-dim',
        'data-[selected=true]:bg-surface-3 data-[selected=true]:text-text-bright',
        'cursor-pointer',
      )}
    >
      {children}
      <ArrowRight size={11} className="opacity-0 data-[selected=true]:opacity-100 text-info" />
    </Command.Item>
  );
}
