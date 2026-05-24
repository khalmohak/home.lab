import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, X } from 'lucide-react';
import { cn } from '../../lib/cn.js';

// Confirmation modal for destructive actions. Supports optional typed
// confirmation ("type `plex-data` to confirm") for the really-dangerous ones.
//
// Usage:
//   const [open, setOpen] = useState(false);
//   <ConfirmDialog
//     open={open} onOpenChange={setOpen}
//     title="Drop database?"
//     description="This permanently deletes the 'logs' database."
//     confirmLabel="drop"
//     variant="danger"
//     typedConfirmation="logs"
//     onConfirm={async () => { await api.dropDB(); }}
//   />

const VARIANTS = {
  danger: {
    icon: 'text-down',
    border: 'border-down/40',
    bg: 'bg-down/5',
    button: 'border-down/40 bg-down/10 text-down hover:bg-down/20',
  },
  warn: {
    icon: 'text-warn',
    border: 'border-warn/40',
    bg: 'bg-warn/5',
    button: 'border-warn/40 bg-warn/10 text-warn hover:bg-warn/20',
  },
  info: {
    icon: 'text-info',
    border: 'border-info/40',
    bg: 'bg-info/5',
    button: 'border-info/40 bg-info/10 text-info hover:bg-info/20',
  },
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'confirm',
  cancelLabel = 'cancel',
  variant = 'danger',
  typedConfirmation = null,
  onConfirm,
}) {
  const [typed, setTyped] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const v = VARIANTS[variant] || VARIANTS.danger;
  const ready = !typedConfirmation || typed === typedConfirmation;

  React.useEffect(() => { if (!open) { setTyped(''); setBusy(false); } }, [open]);

  const confirm = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try { await onConfirm?.(); onOpenChange?.(false); }
    finally { setBusy(false); }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-50 bg-bg/80 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5 shadow-[0_0_80px_rgba(0,0,0,0.7)] outline-none focus:outline-none"
          onKeyDown={(e) => { if (e.key === 'Enter') confirm(); }}
        >
          <div className="flex items-start gap-3">
            <div className={cn('grid h-9 w-9 place-items-center rounded-lg border', v.border, v.bg)}>
              <AlertTriangle size={16} className={v.icon} strokeWidth={1.8} />
            </div>
            <div className="flex-1 min-w-0">
              <Dialog.Title className="font-mono text-base text-text-bright tracking-tight">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1.5 text-sm text-text-dim leading-relaxed">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <button className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text transition-colors">
                <X size={14} />
              </button>
            </Dialog.Close>
          </div>

          {typedConfirmation && (
            <div className="mt-4 space-y-1.5">
              <label className="block font-mono text-[10.5px] uppercase tracking-[0.16em] text-text-dimmer">
                type <code className="text-text">{typedConfirmation}</code> to confirm
              </label>
              <input
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={typedConfirmation}
                className="w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-sm text-text placeholder:text-text-dimmer outline-none focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all"
              />
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text hover:border-border-strong transition-colors">
                {cancelLabel}
              </button>
            </Dialog.Close>
            <button
              disabled={!ready || busy}
              onClick={confirm}
              className={cn(
                'rounded-md border px-3.5 py-1.5 font-mono text-[12px] transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                v.button,
              )}
            >
              {busy ? '…' : confirmLabel}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
