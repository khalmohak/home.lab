import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn.js';

// Generic right-side slide-out panel.
//
// Usage:
//   <Sheet
//     open={open}
//     onOpenChange={setOpen}
//     title="..."
//     description="for screen readers"
//     header={<CustomHeader />}     // optional, replaces default title row
//     headerActions={<Buttons />}    // optional, right side of header
//     size="md"                      // sm | md | lg | xl | full
//   >
//     <Tabs>...</Tabs>
//   </Sheet>

const SIZES = {
  sm:   'max-w-[420px]',
  md:   'max-w-[720px]',
  lg:   'max-w-[960px]',
  xl:   'max-w-[1200px]',
  full: 'max-w-none',
};

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  header,
  headerActions,
  children,
  size = 'md',
  closeOnInteractOutside = true,
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-40 bg-bg/70 backdrop-blur-sm" />
        <Dialog.Content
          className={cn(
            'drawer-content fixed right-0 top-0 z-50 h-screen w-full',
            'flex flex-col border-l border-border bg-bg shadow-[0_0_60px_rgba(0,0,0,0.8)] outline-none',
            SIZES[size] || SIZES.md,
          )}
          onInteractOutside={(e) => { if (!closeOnInteractOutside) e.preventDefault(); }}
        >
          {/* a11y: every Dialog.Content needs Title + Description (sr-only ok) */}
          {!header && title && (
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
          )}
          {description && (
            <Dialog.Description className="sr-only">{description}</Dialog.Description>
          )}
          {!description && title && (
            <Dialog.Description className="sr-only">{title}</Dialog.Description>
          )}

          {header ? (
            header
          ) : title ? (
            <header className="flex items-center justify-between gap-4 px-6 py-4 border-b border-border">
              <h2 className="font-mono text-base text-text-bright tracking-tight truncate">{title}</h2>
              <div className="flex items-center gap-2">
                {headerActions}
                <Dialog.Close asChild>
                  <button className="grid h-8 w-8 place-items-center rounded-md border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong transition-colors">
                    <X size={14} />
                  </button>
                </Dialog.Close>
              </div>
            </header>
          ) : null}

          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const SheetClose = Dialog.Close;
