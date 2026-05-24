import React from 'react';
import { ServiceCard } from './ServiceCard.jsx';

const CATEGORY_ORDER = ['media', 'automation', 'data', 'infra', 'storage', 'network', 'other'];

function rankCategory(c) {
  const i = CATEGORY_ORDER.indexOf(c);
  return i === -1 ? CATEGORY_ORDER.length : i;
}

const STATUS_RANK = { up: 0, unhealthy: 1, idle: 2, static: 3, down: 4, missing: 5 };

export function ServiceGrid({ services, filter, query, hostBase, onOpen }) {
  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter(s => {
      if (filter === 'all') {
        // skip nothing
      } else if (filter === 'unhealthy') {
        if (!['down', 'unhealthy'].includes(s.status)) return false;
      } else if (filter === 'docker' || filter === 'systemd') {
        if (s.kind !== filter) return false;
      } else if (filter === 'running') {
        if (s.status !== 'up') return false;
      }
      if (q && !`${s.name} ${s.category} ${s.description || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, filter, query]);

  const groups = React.useMemo(() => {
    const map = new Map();
    for (const s of filtered) {
      const k = s.category || 'other';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(s);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) =>
        (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) ||
        (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) ||
        a.name.localeCompare(b.name)
      );
    }
    return [...map.entries()].sort((a, b) => rankCategory(a[0]) - rankCategory(b[0]));
  }, [filtered]);

  if (!filtered.length) {
    return (
      <div className="font-mono text-xs text-text-dimmer p-10 text-center border border-dashed border-border rounded-xl">
        no services match
      </div>
    );
  }

  return (
    <>
      {groups.map(([category, items]) => (
        <section key={category}>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-text-dim my-5 flex items-center gap-3 before:content-['//'] before:text-text-faint">
            <span>{category}</span>
            <span className="flex-1 h-px bg-gradient-to-r from-border-strong to-transparent" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {items.map(s => (
              <ServiceCard key={s.id || s.name} svc={s} hostBase={hostBase} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
