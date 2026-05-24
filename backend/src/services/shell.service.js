// Interactive shells over WebSocket. Two flavors:
//   - docker exec (in a target container)
//   - host shell (bash/zsh inside the backend container with pid=host, dropped
//     to a chosen user via su)
//
// User modes for the host shell:
//   - 'mohak' (default) — uid 1000, login shell, /home/mohak bind-mounted
//     so .zshrc / .bashrc / .ssh / history all work. NOPASSWD sudo is granted.
//   - 'root'            — straight root bash
import pty from 'node-pty';
import { getContainer } from '../data/docker.repo.js';

export const shellService = {
  async attach(ws, { kind, ref, cols, rows, user }) {
    const sendErr = (msg) => {
      try { ws.send(`\r\n\x1b[31m[shell] ${msg}\x1b[0m\r\n`); } catch {}
    };
    if (kind === 'docker') return attachDocker(ws, ref, cols, rows, sendErr);
    return attachHost(ws, ref, cols, rows, user || 'mohak', sendErr);
  },
};

async function attachDocker(ws, ref, cols, rows, sendErr) {
  let container;
  try { container = getContainer(ref); }
  catch (e) { sendErr(`bad container: ${e.message}`); ws.close(); return; }

  const shellCmd = [
    'sh', '-c',
    'if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh; fi',
  ];

  let exec, stream;
  try {
    exec = await container.exec({
      Cmd: shellCmd,
      AttachStdin:  true,
      AttachStdout: true,
      AttachStderr: true,
      Tty:          true,
      Env: ['TERM=xterm-256color', `COLUMNS=${cols}`, `LINES=${rows}`],
    });
    stream = await exec.start({ hijack: true, stdin: true, Tty: true });
  } catch (e) {
    sendErr(`exec failed: ${e.message}`);
    ws.close();
    return;
  }
  try { await exec.resize({ h: rows, w: cols }); } catch {}

  stream.on('data',  (chunk) => { try { ws.send(chunk); } catch {} });
  stream.on('end',   () =>      { try { ws.close(1000, 'process ended'); } catch {} });
  stream.on('error', (e) =>     { sendErr(`stream error: ${e.message}`); try { ws.close(); } catch {} });

  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      const s = data.toString();
      const ctl = tryParseControl(s);
      if (ctl?.type === 'resize') {
        exec.resize({ h: ctl.rows, w: ctl.cols }).catch(() => {});
        return;
      }
      stream.write(s);
    } else {
      stream.write(data);
    }
  });
  ws.on('close', () => { try { stream.destroy(); } catch {} });
}

function spawnAs(user, cols, rows) {
  if (user === 'root') {
    return pty.spawn('/bin/bash', ['-l'], {
      name: 'xterm-256color', cols, rows,
      cwd:  '/root',
      env: { ...process.env, TERM: 'xterm-256color' },
    });
  }
  // mohak — pick zsh if .zshrc is around (host bind-mount), else bash.
  // `su - <user>` runs the user's login shell with their environment loaded.
  return pty.spawn('/bin/su', ['-', user], {
    name: 'xterm-256color', cols, rows,
    env: { ...process.env, TERM: 'xterm-256color' },
  });
}

async function attachHost(ws, ref, cols, rows, user, sendErr) {
  let term;
  try {
    term = spawnAs(user, cols, rows);
  } catch (e) {
    sendErr(`pty spawn failed: ${e.message}`);
    ws.close();
    return;
  }

  // Banner only for the per-service drawer shell (ref provided). The global
  // terminal stays clean — let the user's prompt take over.
  if (ref) {
    try {
      const lines = [
        `\x1b[2;37m# shell as ${user} · context: ${ref}\x1b[0m`,
        `\x1b[2;37m# tip: journalctl -u ${ref} -f\x1b[0m`,
      ];
      ws.send(lines.join('\r\n') + '\r\n');
    } catch {}
  }

  term.onData((data) => { try { ws.send(data); } catch {} });
  term.onExit(({ exitCode }) => { try { ws.close(1000, `exit ${exitCode}`); } catch {} });

  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      const s = data.toString();
      const ctl = tryParseControl(s);
      if (ctl?.type === 'resize') {
        try { term.resize(ctl.cols, ctl.rows); } catch {}
        return;
      }
      term.write(s);
    } else {
      term.write(data);
    }
  });
  ws.on('close', () => { try { term.kill(); } catch {} });
}

function tryParseControl(s) {
  if (s.length >= 256 || !s.startsWith('{') || !s.endsWith('}')) return null;
  try { return JSON.parse(s); } catch { return null; }
}
