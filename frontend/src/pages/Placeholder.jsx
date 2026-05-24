import React from 'react';
import { Construction } from 'lucide-react';

export function Placeholder({ title, icon: Icon, description, features = [], phase }) {
  return (
    <div className="space-y-6">
      <header className="flex items-start gap-4 border-b border-border pb-5">
        {Icon && (
          <div className="grid h-12 w-12 place-items-center rounded-xl border border-border bg-surface text-text-bright shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <Icon size={22} strokeWidth={1.6} />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <h1 className="font-mono text-xl text-text-bright tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="mt-1.5 text-sm text-text-dim max-w-2xl leading-relaxed">
              {description}
            </p>
          )}
        </div>
        {phase && (
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] rounded-full border border-warn/30 bg-warn/5 px-2.5 py-1 text-warn">
            {phase}
          </span>
        )}
      </header>

      {features.length > 0 && (
        <section>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim mb-3 flex items-center gap-3 before:content-['//'] before:text-text-faint">
            <span>planned features</span>
            <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {features.map((f, i) => (
              <li
                key={i}
                className="surface-card border border-border rounded-lg px-4 py-3 flex items-start gap-3"
              >
                <span className="font-mono text-[10px] text-text-faint mt-0.5 tabular-nums">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="text-sm text-text leading-relaxed">{f}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="surface-card border border-dashed border-border rounded-xl p-8 grid place-items-center text-center">
        <Construction size={28} className="text-text-dimmer mb-3" strokeWidth={1.5} />
        <p className="font-mono text-xs text-text-dim tracking-[0.04em]">
          $ not_yet_implemented
        </p>
        <p className="mt-1 text-xs text-text-dimmer">
          P0 scaffold — this route is reserved. Implementation in a later phase.
        </p>
      </div>
    </div>
  );
}
