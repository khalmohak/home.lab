# Security model

**Short version:** home.lab is a single-user homelab tool. It is **not**
multi-tenant, **not** hardened for hostile networks, and **must not** be
exposed to the public internet.

## What the backend can do

To make pages like the Process Explorer, Storage browser, Docker manager,
systemd manager, and Global Terminal work, the backend container runs with:

| Capability                                  | Why                                                          |
| ------------------------------------------- | ------------------------------------------------------------ |
| `network_mode: host`, `pid: host`           | See real host ports and PIDs from `/proc`                    |
| `CAP_SYS_PTRACE` + `apparmor=unconfined`    | `readlink /proc/<pid>/fd/*` for open-files & sockets         |
| `/var/run/docker.sock` rw                   | Start/stop/restart any container, exec into containers       |
| `/run/systemd` + `/var/run/dbus` rw         | Manage systemd units (start/stop/enable/reload/edit)         |
| `/:/host/rootfs` rw                         | Read **and write** arbitrary files anywhere on the host      |
| `/etc/systemd/system`, `/etc/cron.d` rw     | Create/edit timer & cron jobs that run as root               |
| Bind-mounted `$HOST_USER_HOME`              | Read SSH keys, git creds, shell history, browser cookies     |
| Global terminal (xterm WebSocket)           | Shell-as-root on the host with `NOPASSWD` sudo               |

In effect: **anyone who can reach the dashboard can do anything root can do
on the host.** That's the whole point — it's a homelab admin panel — but it
also defines the threat model.

## Deployment expectations

home.lab is designed to run on a **trusted LAN** behind one of:

- A reverse proxy that enforces authentication (Authentik, Authelia,
  oauth2-proxy, Tailscale Serve, Cloudflare Access, etc.)
- A VPN (Tailscale, WireGuard, ZeroTier) that limits who can reach it
- Local-only access (`127.0.0.1` only)

The built-in login (`/api/v1/auth/*`) is a thin convenience layer for
single-user setups. It is **not** a substitute for a real auth gateway on
hostile networks.

## Required `.env` hygiene

- Never commit `.env`. It is in `.gitignore`.
- `PG_PASSWORD` and `NEO4J_PASSWORD` are required — `docker compose up`
  refuses to start without them.
- Rotate `NEO4J_PASSWORD` if you ever shared a snapshot of the `data/`
  directory; Neo4j sets the initial password from the env on first boot.

## Reporting vulnerabilities

If you find a vulnerability that goes beyond the documented threat model
(e.g. an unauthenticated path traversal, an RCE that bypasses the login
gate), please open a GitHub Security Advisory rather than a public issue.

## Things home.lab intentionally does **not** do

- Sandbox the AI agent's tool calls. The agent shares the backend's full
  privilege set. Review the proposed tool calls in the UI before approving
  destructive actions, and don't point it at an unknown model endpoint.
- Encrypt the on-disk SQLite databases. They contain settings, secrets, and
  conversation history. Treat the `data/` directory as sensitive.
- Defend against CSRF on the JSON API. The auth bearer-token model assumes
  the browser context isn't shared with untrusted origins.
