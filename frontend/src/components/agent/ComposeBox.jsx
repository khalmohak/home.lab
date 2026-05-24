import React from 'react';
import { Send, StopCircle } from 'lucide-react';
import { cn } from '../../lib/cn.js';

export function ComposeBox({ value, onChange, onSubmit, onCancel, busy, disabled }) {
  const ref = React.useRef(null);

  // Autoresize the textarea up to ~10 lines.
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(240, el.scrollHeight) + 'px';
  }, [value]);

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!busy && value.trim()) onSubmit();
    }
  };

  return (
    <div className="border-t border-border bg-surface/40 backdrop-blur-sm">
      <div className="px-6 py-4">
        <div className={cn(
          'flex gap-2 items-end rounded-lg border bg-bg/60 p-2 transition-colors',
          busy ? 'border-info/40' : 'border-border-strong focus-within:border-info/40'
        )}>
          <textarea
            ref={ref}
            data-agent-compose
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={disabled ? 'create a conversation to start chatting…' : 'ask the agent — Enter to send, Shift+Enter for newline'}
            rows={1}
            disabled={disabled}
            className="flex-1 bg-transparent resize-none outline-none text-[13.5px] text-text-bright placeholder:text-text-faint font-sans py-2 px-2 min-h-[28px] max-h-60"
          />
          {busy ? (
            <button
              onClick={onCancel}
              className="shrink-0 size-9 rounded-md border border-down/40 bg-down/10 hover:bg-down/20 flex items-center justify-center transition-colors"
              aria-label="stop"
              title="stop"
            >
              <StopCircle size={15} className="text-down" />
            </button>
          ) : (
            <button
              onClick={onSubmit}
              disabled={disabled || !value.trim()}
              className={cn(
                'shrink-0 size-9 rounded-md flex items-center justify-center transition-colors',
                value.trim() && !disabled
                  ? 'bg-info/15 border border-info/40 hover:bg-info/25 text-info'
                  : 'bg-surface-2 border border-border-strong text-text-faint cursor-not-allowed'
              )}
              aria-label="send"
              title="send (Enter)"
            >
              <Send size={14} />
            </button>
          )}
        </div>
        <div className="mt-1.5 px-1 flex justify-between text-[10.5px] font-mono text-text-faint">
          <span>read-only shell + pg + secrets · destructive commands need explicit confirmation</span>
          <span>Enter to send · Shift+Enter newline</span>
        </div>
      </div>
    </div>
  );
}
