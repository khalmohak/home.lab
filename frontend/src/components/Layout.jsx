import React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar.jsx';
import { Topbar } from './Topbar.jsx';
import { CommandPalette } from './ui/index.js';
import { GlobalTerminal } from './GlobalTerminal.jsx';
import { AskAi } from './AskAi.jsx';

// Centralizes the always-available overlays + their keyboard shortcuts.
//   ⌘K  → command palette  (mounted by CommandPalette itself)
//   ⌘J  → global terminal
//   ⌘I  → Ask AI
// Run-in-terminal: AskAi dispatches `homelab:run-in-terminal` and we open
// the terminal with the command queued.
export function Layout() {
  const [termOpen, setTermOpen]     = React.useState(false);
  const [aiOpen,   setAiOpen]       = React.useState(false);
  const [pendingCmd, setPendingCmd] = React.useState(null);

  React.useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'j') { e.preventDefault(); setTermOpen((o) => !o); }
      else if (k === 'i') { e.preventDefault(); setAiOpen((o) => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  React.useEffect(() => {
    const onRun = (e) => {
      const command = e.detail?.command;
      if (!command) return;
      setPendingCmd({ command, key: Date.now() });
      setTermOpen(true);
    };
    window.addEventListener('homelab:run-in-terminal', onRun);
    return () => window.removeEventListener('homelab:run-in-terminal', onRun);
  }, []);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <Topbar onOpenTerminal={() => setTermOpen(true)} onOpenAi={() => setAiOpen(true)} />
        <main className="flex-1 px-6 lg:px-10 py-8 max-w-[1500px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
      <CommandPalette />
      <GlobalTerminal open={termOpen} onClose={() => setTermOpen(false)} pendingCommand={pendingCmd} />
      <AskAi          open={aiOpen}   onClose={() => setAiOpen(false)} />
    </div>
  );
}
