import React from 'react';
import { ChevronRight, Copy } from 'lucide-react';
import { cn } from '../../lib/cn.js';

// Collapsible JSON viewer with copy-path support. Lightweight, no virtualization
// — keep your JSON < 5k nodes for performance.
export function JsonTree({ data, name = '', initialDepth = 1, className }) {
  return (
    <div className={cn('font-mono text-[12px] leading-[1.55]', className)}>
      <Node value={data} name={name} depth={0} initialDepth={initialDepth} path="$" />
    </div>
  );
}

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function Node({ value, name, depth, initialDepth, path }) {
  const t = typeOf(value);
  const isLeaf = !(t === 'object' || t === 'array');
  const [open, setOpen] = React.useState(depth < initialDepth);

  if (isLeaf) return <Leaf name={name} value={value} path={path} type={t} />;

  const entries = t === 'array'
    ? value.map((v, i) => [i, v])
    : Object.entries(value);
  const empty = entries.length === 0;
  const preview = t === 'array' ? `[${entries.length}]` : `{${entries.length}}`;

  return (
    <div>
      <div
        onClick={() => !empty && setOpen(o => !o)}
        className={cn(
          'group flex items-start gap-1 -mx-1.5 px-1.5 py-0.5 rounded',
          !empty && 'cursor-pointer hover:bg-surface',
        )}
      >
        <ChevronRight
          size={11}
          strokeWidth={2}
          className={cn(
            'mt-1 shrink-0 text-text-dimmer transition-transform',
            open && 'rotate-90',
            empty && 'opacity-0',
          )}
        />
        {name !== '' && (
          <>
            <span className="text-info">{typeof name === 'number' ? name : `"${name}"`}</span>
            <span className="text-text-faint">:</span>
          </>
        )}
        <span className="text-text-dimmer">{preview}</span>
        <PathCopy path={path} />
      </div>
      {open && !empty && (
        <div className="pl-4 border-l border-border/60 ml-2.5">
          {entries.map(([k, v]) => (
            <Node
              key={String(k)}
              value={v}
              name={k}
              depth={depth + 1}
              initialDepth={initialDepth}
              path={`${path}${t === 'array' ? `[${k}]` : `.${k}`}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Leaf({ name, value, path, type }) {
  return (
    <div className="group flex items-start gap-1 -mx-1.5 px-1.5 py-0.5 hover:bg-surface rounded">
      <span className="w-[11px] shrink-0" />
      {name !== '' && (
        <>
          <span className="text-info shrink-0">{typeof name === 'number' ? name : `"${name}"`}</span>
          <span className="text-text-faint">:</span>
        </>
      )}
      <ValueRender value={value} type={type} />
      <PathCopy path={path} />
    </div>
  );
}

function ValueRender({ value, type }) {
  switch (type) {
    case 'string':
      return <span className="text-warn break-all">"{value}"</span>;
    case 'number':
      return <span className="text-up tabular-nums">{value}</span>;
    case 'boolean':
      return <span className={value ? 'text-up' : 'text-down'}>{String(value)}</span>;
    case 'null':
      return <span className="text-text-dimmer">null</span>;
    case 'undefined':
      return <span className="text-text-dimmer">undefined</span>;
    default:
      return <span className="text-text-dim break-all">{String(value)}</span>;
  }
}

function PathCopy({ path }) {
  const [done, setDone] = React.useState(false);
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(path).then(() => { setDone(true); setTimeout(() => setDone(false), 1000); });
      }}
      title={`copy path: ${path}`}
      className="ml-1 opacity-0 group-hover:opacity-100 transition-opacity text-text-dimmer hover:text-text"
    >
      <Copy size={10} />
      {done && <span className="ml-1 text-up text-[10px]">copied</span>}
    </button>
  );
}
