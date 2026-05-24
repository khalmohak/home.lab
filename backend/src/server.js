// Bootstrap — creates the Express app, wraps in an http.Server so we can
// hang the WebSocket upgrade handler off it, then listens.
import http from 'node:http';
import { createApp } from './app.js';
import { attachWs }  from './ws/shell.ws.js';
import { config }    from './config.js';
import './data/db.js';   // side-effect: open SQLite + run migrations + seed

const app    = createApp();
const server = http.createServer(app);

attachWs(server);

server.listen(config.port, () => {
  console.log(`[homelab-backend] listening on :${config.port}`);
});
