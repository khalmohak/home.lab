import React from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { Activity, Plug, X, RotateCw } from 'lucide-react';
import { cn } from '../../lib/cn.js';

// Generic xterm.js terminal connected to a WebSocket URL.
// Frame protocol (matches backend/src/lib/shell.js):
//   - server → client: raw bytes (utf-8 or binary) written directly to xterm
//   - client → server: raw input bytes, OR JSON control frame:
//       {"type":"resize","cols":<n>,"rows":<n>}
//
// Props:
//   url        — ws:// or wss:// endpoint
//   onClose    — optional callback when WS closes
//   className  — outer wrapper classes
//   theme      — optional partial xterm theme override
//   showHeader — show the connection-state header (default true)
//
// Example:
//   <Terminal url={`ws://${host}/api/services/${id}/shell?cols=80&rows=24`} />
const DEFAULT_THEME = {
  background: '#07080a',
  foreground: '#e7ecef',
  cursor:     '#3ddc97',
  cursorAccent: '#07080a',
  selectionBackground: 'rgba(127, 184, 255, 0.35)',
  black:   '#1f242c',
  red:     '#f06c6c',
  green:   '#3ddc97',
  yellow:  '#f5b942',
  blue:    '#7fb8ff',
  magenta: '#c084fc',
  cyan:    '#67e8f9',
  white:   '#e7ecef',
  brightBlack:   '#535963',
  brightRed:     '#ff9b9b',
  brightGreen:   '#7ff5be',
  brightYellow:  '#ffd27a',
  brightBlue:    '#a3cffe',
  brightMagenta: '#d6a8fe',
  brightCyan:    '#94f3fc',
  brightWhite:   '#ffffff',
};

export function Terminal({
  url,
  onClose,
  className,
  theme,
  showHeader = true,
  hint,
  injectOnOpen,   // optional: when WS opens, write this string (auto-appends \n)
}) {
  const hostRef = React.useRef(null);
  const [status, setStatus] = React.useState('connecting'); // connecting | open | closed | error
  const [closeReason, setCloseReason] = React.useState(null);
  const [reconnectTick, setReconnectTick] = React.useState(0);

  React.useEffect(() => {
    if (!url || !hostRef.current) return;

    setStatus('connecting');
    setCloseReason(null);

    const term = new XTerm({
      fontFamily: '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, Consolas, monospace',
      fontSize: 12.5,
      lineHeight: 1.25,
      cursorBlink: true,
      cursorStyle: 'bar',
      scrollback: 5000,
      allowProposedApi: true,
      theme: { ...DEFAULT_THEME, ...(theme || {}) },
      convertEol: false,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(hostRef.current);
    requestAnimationFrame(() => { try { fit.fit(); } catch {} });

    // Construct WS URL — if `url` is relative, resolve against current host.
    const resolved = url.startsWith('ws://') || url.startsWith('wss://')
      ? url
      : (() => {
          const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
          // Inject cols/rows if the URL doesn't have them.
          const u = new URL(url, `${proto}//${location.host}`);
          if (!u.searchParams.has('cols')) u.searchParams.set('cols', term.cols);
          if (!u.searchParams.has('rows')) u.searchParams.set('rows', term.rows);
          return u.toString();
        })();

    const ws = new WebSocket(resolved);
    ws.binaryType = 'arraybuffer';

    ws.onopen  = () => {
      setStatus('open');
      if (injectOnOpen) {
        const text = injectOnOpen.endsWith('\n') ? injectOnOpen : injectOnOpen + '\n';
        // small delay so the shell prompt has time to render before we paste.
        setTimeout(() => { try { ws.send(text); } catch {} }, 80);
      }
    };
    ws.onerror = () => setStatus('error');
    ws.onclose = (ev) => {
      setStatus('closed');
      setCloseReason(ev.reason || `code ${ev.code}`);
      onClose?.(ev);
    };
    ws.onmessage = (e) => {
      const data = typeof e.data === 'string' ? e.data : new Uint8Array(e.data);
      term.write(data);
    };

    const inputDisp = term.onData((d) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(d);
    });
    const resizeDisp = term.onResize(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
      }
    });

    const ro = new ResizeObserver(() => { try { fit.fit(); } catch {} });
    ro.observe(hostRef.current);

    // Copy / paste shortcuts that don't conflict with the shell's ctrl-C.
    term.attachCustomKeyEventHandler((ev) => {
      if (!ev.ctrlKey || !ev.shiftKey) return true;
      if (ev.code === 'KeyC') {
        const sel = term.getSelection();
        if (sel) navigator.clipboard?.writeText(sel).catch(() => {});
        ev.preventDefault();
        return false;
      }
      if (ev.code === 'KeyV') {
        navigator.clipboard?.readText().then((t) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(t);
        }).catch(() => {});
        ev.preventDefault();
        return false;
      }
      return true;
    });

    term.focus();

    return () => {
      ro.disconnect();
      try { inputDisp.dispose(); resizeDisp.dispose(); } catch {}
      try { ws.close(); } catch {}
      try { term.dispose(); } catch {}
    };
  }, [url, reconnectTick]);

  const statusBadge = {
    connecting: { color: 'text-warn',     icon: Plug,     label: 'connecting'  },
    open:       { color: 'text-up',       icon: Activity, label: 'connected'   },
    closed:     { color: 'text-text-dim', icon: X,        label: 'closed'      },
    error:      { color: 'text-down',     icon: X,        label: 'error'       },
  }[status] || {};
  const Icon = statusBadge.icon;

  return (
    <div className={cn('flex flex-col h-full', className)}>
      {showHeader && (
        <div className="mb-3 flex items-center gap-3">
          <span className={cn('inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.06em] uppercase', statusBadge.color)}>
            {Icon && <Icon size={12} strokeWidth={1.8} />}
            {statusBadge.label}
          </span>
          {closeReason && status === 'closed' && (
            <span className="font-mono text-[10.5px] text-text-dimmer truncate">· {closeReason}</span>
          )}
          <div className="flex-1" />
          {(status === 'closed' || status === 'error') && (
            <button
              onClick={() => setReconnectTick(t => t + 1)}
              className="inline-flex items-center gap-1.5 rounded-md border border-info/40 bg-info/10 px-2.5 py-1.5 font-mono text-[11px] text-info hover:bg-info/15 transition-colors"
            >
              <RotateCw size={12} />
              reconnect
            </button>
          )}
          <span className="font-mono text-[10.5px] text-text-dimmer hidden sm:inline">
            {hint || 'ctrl+shift+c copy · ctrl+shift+v paste'}
          </span>
        </div>
      )}
      <div ref={hostRef} className="flex-1 min-h-0 rounded-lg border border-border bg-bg p-2.5 overflow-hidden" />
    </div>
  );
}
