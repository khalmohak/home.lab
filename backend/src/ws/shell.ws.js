// WebSocket upgrade handler. Two endpoints share the same shellService:
//
//   /api/v1/services/:id/shell   →  per-service shell (docker exec OR host bash w/ unit context)
//   /api/v1/shell                →  global host shell, no context
import { WebSocketServer } from 'ws';
import { shellService }    from '../services/shell.service.js';
import { parseServiceId }  from '../lib/parseId.js';
import { authService }     from '../services/auth.service.js';

const SERVICE_SHELL_RE = /^\/api\/v1\/services\/([^/]+)\/shell$/;
const GLOBAL_SHELL_RE  = /^\/api\/v1\/shell$/;

export function attachWs(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    let url;
    try { url = new URL(req.url, 'http://x'); }
    catch { socket.destroy(); return; }

    // Honor the same auth requirement as HTTP routes. Browsers can't set
    // Authorization headers on WebSocket connects, so the client passes the
    // token as a query param.
    if (authService.required()) {
      const token = url.searchParams.get('token');
      if (!authService.verify(token)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    const cols = Math.max(20, Math.min(400, Number(url.searchParams.get('cols')) || 80));
    const rows = Math.max(5,  Math.min(200, Number(url.searchParams.get('rows')) || 24));
    const rawUser = (url.searchParams.get('user') || 'mohak').toLowerCase();
    const user = ['root', 'mohak'].includes(rawUser) ? rawUser : 'mohak';

    // Per-service shell.
    const svc = SERVICE_SHELL_RE.exec(url.pathname);
    if (svc) {
      const id = decodeURIComponent(svc[1]);
      let parsed;
      try { parsed = parseServiceId(id); }
      catch { socket.destroy(); return; }
      wss.handleUpgrade(req, socket, head, (ws) => {
        shellService.attach(ws, { kind: parsed.kind, ref: parsed.ref, cols, rows, user })
          .catch((err) => sendAndClose(ws, `attach failed: ${err.message}`));
      });
      return;
    }

    // Global host shell.
    if (GLOBAL_SHELL_RE.test(url.pathname)) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        shellService.attach(ws, { kind: 'host', ref: null, cols, rows, user })
          .catch((err) => sendAndClose(ws, `attach failed: ${err.message}`));
      });
      return;
    }

    socket.destroy();
  });
}

function sendAndClose(ws, msg) {
  try { ws.send(`\r\n\x1b[31m[shell] ${msg}\x1b[0m\r\n`); ws.close(); } catch {}
}
