import React from 'react';
import { FolderTree } from 'lucide-react';
import { FileBrowser } from '../components/ui/index.js';

// Quick-jump pins live in the FileBrowser sidebar. Static for now — could be
// promoted to localStorage + a "pin this folder" command later.
const PINNED = [
  { root: 'host', path: '/home/mohak',     label: '~' },
  { root: 'host', path: '/etc',            label: '/etc' },
  { root: 'host', path: '/var/log',        label: '/var/log' },
  { root: 'host', path: '/opt/stacks',     label: '/opt/stacks' },
  { root: 'host', path: '/var/lib/docker', label: 'docker volumes' },
  { root: 'data', path: '/',               label: 'dashboard data' },
];

const LAST_KEY = 'homelab.files.last';
function loadLast() {
  try { return JSON.parse(localStorage.getItem(LAST_KEY)) || null; } catch { return null; }
}

export function FilesPage() {
  const last = React.useMemo(() => loadLast() || { root: 'host', path: '/home/mohak' }, []);

  const onPathChange = React.useCallback((root, path) => {
    try { localStorage.setItem(LAST_KEY, JSON.stringify({ root, path })); } catch {}
  }, []);

  return (
    <div className="flex flex-col h-[calc(100vh-94px)] gap-3">
      <header className="flex items-start gap-3 border-b border-border pb-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl border border-border bg-surface text-text-bright">
          <FolderTree size={18} strokeWidth={1.6} />
        </div>
        <div className="min-w-0">
          <h1 className="font-mono text-lg text-text-bright tracking-tight">files</h1>
          <p className="mt-0.5 text-[12.5px] text-text-dim">
            <kbd className="text-text">⌘L</kbd> address bar ·{' '}
            <kbd className="text-text">/</kbd> filter ·{' '}
            <kbd className="text-text">⌘[</kbd> back · <kbd className="text-text">⌘]</kbd> forward ·{' '}
            <kbd className="text-text">F2</kbd> rename · <kbd className="text-text">Del</kbd> delete · right-click for more ·{' '}
            mouse-back goes to parent
          </p>
        </div>
      </header>

      <div className="flex-1 min-h-0">
        <FileBrowser
          initialRoot={last.root}
          initialPath={last.path}
          enableWriteOps
          enableRecent
          pinned={PINNED}
          onPathChange={onPathChange}
        />
      </div>
    </div>
  );
}
