import React from 'react';
import { Plus, MessageSquare, Trash2, BookMarked, Sparkles } from 'lucide-react';
import { cn } from '../../lib/cn.js';

function fmtRel(epoch) {
  const diff = (Date.now() / 1000) - epoch;
  if (diff < 60)    return 'now';
  if (diff < 3600)  return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export function ConversationRail({
  conversations, activeId, onSelect, onNew, onDelete, onOpenMemories,
}) {
  return (
    <aside className="w-64 shrink-0 border-r border-border bg-surface/30 flex flex-col">
      <div className="px-3 py-3 border-b border-border space-y-2">
        <div className="flex items-center gap-2 px-1">
          <Sparkles size={14} className="text-info" />
          <span className="font-mono text-[11px] uppercase tracking-wider text-text-dim">agent</span>
        </div>
        <button
          onClick={onNew}
          className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-md border border-border-strong bg-surface-2 hover:bg-surface-3 hover:border-info/40 text-[12.5px] font-mono text-text-bright transition-colors"
        >
          <Plus size={13} /> new chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
        {conversations === null ? (
          <div className="px-2 py-3 text-[11px] font-mono text-text-dimmer">loading…</div>
        ) : conversations.length === 0 ? (
          <div className="px-2 py-3 text-[11px] font-mono text-text-dimmer">no conversations yet</div>
        ) : conversations.map((c) => {
          const active = c.id === activeId;
          return (
            <div
              key={c.id}
              className={cn(
                'group flex items-center gap-2 pl-2 pr-1 py-1.5 rounded-md cursor-pointer transition-colors',
                active ? 'bg-info/10 border border-info/30' : 'border border-transparent hover:bg-surface-2'
              )}
              onClick={() => onSelect(c.id)}
            >
              <MessageSquare size={12} className={active ? 'text-info shrink-0' : 'text-text-faint shrink-0'} />
              <div className="flex-1 min-w-0">
                <div className={cn('text-[12px] truncate', active ? 'text-text-bright' : 'text-text-dim')}>
                  {c.title || 'untitled'}
                </div>
                <div className="text-[10px] font-mono text-text-faint">
                  {fmtRel(c.updated_at)} · {(c.model || 'default').split('/').pop()}
                </div>
              </div>
              <button
                className="opacity-0 group-hover:opacity-100 p-1 text-text-dimmer hover:text-down transition"
                onClick={(e) => { e.stopPropagation(); onDelete(c.id); }}
                aria-label="delete conversation"
              >
                <Trash2 size={11} />
              </button>
            </div>
          );
        })}
      </div>

      <div className="border-t border-border p-2">
        <button
          onClick={onOpenMemories}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-surface-2 text-text-dim hover:text-text-bright text-[12px] font-mono transition-colors"
        >
          <BookMarked size={13} />
          memories
        </button>
      </div>
    </aside>
  );
}
