import React from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/cn.js';

// Generic SSE log stream viewer. Subscribes to any URL emitting
//   event: stdout/stderr   data: <json-encoded line>
//   event: end             data: <json {code}>
//   event: error           data: <json {error}>
//
// Props:
//   url        — SSE endpoint (string)
//   open       — only connect when true (drawer tabs use this)
//   maxLines   — buffer cap (default 2000)
//   className  — outer wrapper
//   showHeader — show controls (default true)
//   onError    — optional callback
export function LogStream({
  url,
  open = true,
  maxLines = 2000,
  className,
  showHeader = true,
  onError,
}) {
  const [lines, setLines]       = React.useState([]);
  const [filter, setFilter]     = React.useState('');
  const [follow, setFollow]     = React.useState(true);
  const [connected, setConnected] = React.useState(false);
  const [error, setError]       = React.useState(null);
  const scrollRef = React.useRef(null);
  const linesRef  = React.useRef([]);

  React.useEffect(() => {
    if (!open || !url) return;
    setLines([]); linesRef.current = []; setError(null);

    const es = new EventSource(url);
    const push = (stream, text) => {
      linesRef.current = [...linesRef.current.slice(-(maxLines - 1)),
                          { stream, text, ts: Date.now() }];
      setLines(linesRef.current);
    };
    es.addEventListener('stdout', (e) => { try { push('stdout', JSON.parse(e.data)); } catch {} });
    es.addEventListener('stderr', (e) => { try { push('stderr', JSON.parse(e.data)); } catch {} });
    es.addEventListener('error',  (e) => {
      try {
        const d = JSON.parse(e.data || '{}');
        setError(d.error || 'log stream error');
        onError?.(d.error);
      } catch { setError('log stream error'); }
    });
    es.addEventListener('end', () => { setConnected(false); es.close(); });
    es.onopen  = () => setConnected(true);
    es.onerror = () => setConnected(false);
    return () => es.close();
  }, [url, open, maxLines]);

  React.useEffect(() => {
    if (!follow || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines, follow]);

  const filtered = React.useMemo(() => {
    if (!filter) return lines;
    try {
      const re = new RegExp(filter, 'i');
      return lines.filter((l) => re.test(l.text));
    } catch {
      const q = filter.toLowerCase();
      return lines.filter((l) => l.text.toLowerCase().includes(q));
    }
  }, [lines, filter]);

  return (
    <div className={cn('flex flex-col h-full', className)}>
      {showHeader && (
        <div className="flex items-center gap-2 mb-3">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="filter (regex or substring)…"
            className="flex-1 rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-xs text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none transition-all"
          />
          <button
            onClick={() => setFollow((f) => !f)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-[11px] transition-colors',
              follow ? 'border-up/40 bg-up/10 text-up' : 'border-border bg-surface text-text-dim hover:text-text',
            )}
          >
            <ChevronDown size={12} className={cn(follow && 'animate-bounce')} />
            {follow ? 'following' : 'paused'}
          </button>
          <button
            onClick={() => { setLines([]); linesRef.current = []; }}
            className="rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-[11px] text-text-dim hover:text-text hover:border-border-strong transition-colors"
          >
            clear
          </button>
          <span className={cn(
            'font-mono text-[10px] tracking-[0.08em] uppercase ml-1',
            connected ? 'text-up' : 'text-text-dimmer',
          )}>
            ● {connected ? 'live' : 'idle'}
          </span>
        </div>
      )}

      {error && (
        <div className="mb-3 rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">
          {error}
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          if (!atBottom && follow) setFollow(false);
        }}
        className="flex-1 min-h-0 rounded-lg border border-border bg-bg font-mono text-[11.5px] leading-[1.55] overflow-y-auto"
      >
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-text-dimmer">
            {connected ? 'waiting for output…' : lines.length ? 'filter excluded everything' : 'no output yet'}
          </div>
        ) : (
          <div className="px-3 py-2">
            {filtered.map((l, i) => (
              <div
                key={i}
                className={cn(
                  'whitespace-pre-wrap break-all',
                  l.stream === 'stderr' && 'text-down',
                  /\b(error|fatal|panic)\b/i.test(l.text) && 'text-down',
                  /\b(warn|warning)\b/i.test(l.text) && 'text-warn',
                )}
              >
                {l.text}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
