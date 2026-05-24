import React from 'react';
import { Terminal as TermIcon, UserCog, ChevronDown } from 'lucide-react';
import { Sheet, Terminal } from './ui/index.js';
import { settingsApi } from '../services/index.js';
import { cn } from '../lib/cn.js';

const STORAGE_KEY = 'homelab.terminal.user';
const KNOWN_USERS = ['mohak', 'root'];

// Sheet wrapper around the generic Terminal component. Adds:
//   - user-switcher (mohak default, root via dropdown)
//   - default-user is loaded from the terminal.default_user setting
//   - pending-command injection (set by Ask AI's "run" button)
export function GlobalTerminal({ open, onClose, pendingCommand }) {
  const [user, setUser] = React.useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) || 'mohak'; } catch { return 'mohak'; }
  });
  const [defaultUser, setDefaultUser] = React.useState('mohak');

  // Pull preferred default user from settings the first time we open.
  React.useEffect(() => {
    if (!open) return;
    settingsApi.get('terminal.default_user')
      .then((s) => {
        const v = s.value || s.default || 'mohak';
        setDefaultUser(v);
        // If the user hasn't manually overridden, reflect the setting.
        try { if (!localStorage.getItem(STORAGE_KEY)) setUser(v); } catch {}
      })
      .catch(() => {});
  }, [open]);

  const setUserPersisted = (u) => {
    setUser(u);
    try { localStorage.setItem(STORAGE_KEY, u); } catch {}
  };

  // termKey forces Terminal to remount when user changes OR a new pending
  // command is queued — each Terminal mount opens a fresh WS.
  const termKey = `${user}-${pendingCommand?.key || 'noop'}`;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose?.()}
      size="xl"
      title="host terminal"
      description="bash/zsh shell on the host PID namespace."
      header={
        <header className="flex items-center justify-between px-6 py-3 border-b border-border">
          <div className="flex items-center gap-2.5">
            <TermIcon size={16} className={user === 'root' ? 'text-down' : 'text-up'} />
            <span className="font-mono text-sm text-text-bright tracking-tight">host terminal</span>
            <UserSwitcher user={user} onChange={setUserPersisted} defaultUser={defaultUser} />
            <span className="font-mono text-[10.5px] text-text-dimmer ml-1">⌘J</span>
          </div>
          <button onClick={onClose} className="row-action" aria-label="close">✕</button>
        </header>
      }
    >
      <div className="flex-1 min-h-0 p-4">
        {open && (
          <Terminal
            key={termKey}
            url={`/api/v1/shell?user=${user}`}
            injectOnOpen={pendingCommand?.command}
            hint={user === 'root'
              ? 'root shell — \x1b[31mbe careful\x1b[0m · ctrl+shift+c copy · ctrl+shift+v paste'
              : 'mohak (uid 1000) · sudo NOPASSWD available · ctrl+shift+c copy · ctrl+shift+v paste'}
          />
        )}
      </div>
    </Sheet>
  );
}

function UserSwitcher({ user, onChange, defaultUser }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors',
          user === 'root'
            ? 'border-down/40 bg-down/10 text-down hover:bg-down/15'
            : 'border-border bg-surface text-text-dim hover:text-text',
        )}
      >
        <UserCog size={12} />
        {user}
        <ChevronDown size={11} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1 z-10 min-w-[180px] rounded-lg border border-border bg-surface shadow-[0_8px_30px_rgba(0,0,0,0.5)] overflow-hidden">
          {KNOWN_USERS.map((u) => (
            <button
              key={u}
              onClick={() => { onChange(u); setOpen(false); }}
              className={cn(
                'w-full flex items-center justify-between gap-3 px-3 py-2 font-mono text-[12px] transition-colors text-left',
                u === user
                  ? 'bg-surface-3 text-text-bright'
                  : 'text-text-dim hover:text-text hover:bg-surface-2',
              )}
            >
              <span className="inline-flex items-center gap-2">
                <span className={cn('h-1.5 w-1.5 rounded-full', u === 'root' ? 'bg-down' : 'bg-up')} />
                {u}
                {u === defaultUser && (
                  <span className="text-[9px] text-text-faint uppercase tracking-wider">default</span>
                )}
              </span>
              <span className="text-[10px] text-text-dimmer">
                {u === 'root' ? 'uid 0' : 'uid 1000'}
              </span>
            </button>
          ))}
          <div className="border-t border-border px-3 py-1.5 font-mono text-[9.5px] text-text-faint">
            change default in Settings → terminal
          </div>
        </div>
      )}
    </div>
  );
}
