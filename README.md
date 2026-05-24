<!--
  GitHub topic suggestions (add via the repo's "About" sidebar → Topics):
    homelab, homelab-dashboard, self-hosted, selfhosted, dashboard,
    docker, docker-compose, docker-management, systemd, postgres,
    postgresql-admin, server-management, sysadmin, devops, monitoring,
    react, expressjs, langgraph, ai-agent, llm-agent, neo4j
-->

# home.lab

> The single-pane admin dashboard for your homelab — **Docker, systemd,
> Postgres, storage, processes, logs, schedules, secrets**, and an **AI
> agent that can drive all of it**. Self-hosted, open source, one
> `docker compose up`.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Self-hosted](https://img.shields.io/badge/self--hosted-yes-success)](#deployment)
[![Node](https://img.shields.io/badge/node-22-339933?logo=node.js&logoColor=white)](backend/Dockerfile)
[![React](https://img.shields.io/badge/react-18-61dafb?logo=react&logoColor=black)](frontend/package.json)
[![LangGraph](https://img.shields.io/badge/agent-LangGraph-1f2937)](backend/src/services/ai-agent.js)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

home.lab is the dashboard you actually want for the box under your desk —
the one that started as a Plex server, picked up Postgres, then n8n, then
a handful of compose stacks, and now you can't remember which file lives
where. It surfaces **every moving part of the host through one UI**:
containers, units, databases, disks, processes, ports, cron jobs, logs,
secrets, the works. And then it gives an LLM agent the same tools you
have, so you can ask "why did `n8n` restart five times last night?"
instead of opening four terminals.

> ⚠️ **Read [`SECURITY.md`](SECURITY.md) before deploying.** home.lab runs
> with full root mount, the docker socket, `CAP_SYS_PTRACE`, and AppArmor
> disabled. That's how it works — but it means you should never put it on
> the open internet without an auth gateway in front of it.

---

## Table of contents

- [Why home.lab?](#why-homelab)
- [Feature tour](#feature-tour)
  - [Overview / service grid](#overview--service-grid)
  - [Docker manager](#docker-manager)
  - [Postgres manager](#postgres-manager)
  - [systemd manager](#systemd-manager)
  - [Storage explorer](#storage-explorer)
  - [Process explorer](#process-explorer)
  - [Files](#files)
  - [Logs](#logs)
  - [Schedules](#schedules-cron--timers)
  - [Updates](#updates)
  - [Secrets](#secrets)
  - [AI agent + memories + pitfalls](#ai-agent--memories--pitfalls)
- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Comparison with similar tools](#comparison-with-similar-tools)
- [FAQ](#faq)
- [Roadmap](#roadmap)
- [Project layout](#project-layout)
- [Contributing](#contributing)
- [License](#license)

---

## Why home.lab?

There's no shortage of homelab tools — Portainer for Docker, Cockpit for
systemd, pgAdmin for Postgres, Nginx Proxy Manager for reverse proxies,
Dozzle for logs, Glances for processes. The problem is you end up
running **five dashboards** and three of them haven't been updated since
2022. home.lab is one app that:

- **Treats the host as the unit, not a single subsystem.** Click any
  service card — docker container *or* systemd unit — and the same
  drawer gives you status, logs, actions, shell, and config.
- **Has the depth of the dedicated tools where it counts.** The Postgres
  page isn't a status pill; it's a real admin UI with a Monaco query
  runner, live `pg_stat_activity`, `pg_dump` scheduling, and per-table
  drilldown.
- **Lets an agent use the same tools you do.** Every page is an API; the
  AI agent calls those APIs through a LangGraph tool-use loop with
  interruptible, reviewable tool calls.
- **Is genuinely yours.** MIT-licensed, one repo, no telemetry, no
  "team" tier, no SSO upsell.

---

## Feature tour

### Overview / service grid

The home page. Every docker container and systemd-managed app shows up
as a card with live status. Click one and a side **drawer** opens with
five tabs:

- **Status** — uptime, restarts, exposed ports, image digest / unit
  state.
- **Logs** — last 500 lines, tail toggle, level filter (streams `docker
  logs -f` or `journalctl -u … -f` over SSE).
- **Actions** — start / stop / restart / kill / pull-and-recreate for
  docker; reload / enable / disable / mask for systemd.
- **Shell** — full xterm.js terminal exec'd into the container (or a
  scoped `systemd-run` shell for units).
- **Config** — view & edit the compose file or unit file in Monaco with
  a diff preview before save.

The grid filters by `running` / `issues` / `docker` / `systemd`, and a
**command palette** (`⌘K`) jumps directly to any service.

### Docker manager

Five tabs, all live:

- **Containers** — full list with CPU / mem / net, inline start / stop /
  restart / recreate / logs / exec.
- **Stacks** — auto-discovers `docker-compose.yml` under `/opt/stacks`,
  `/srv`, and `$HOME/stacks`; per-stack `up` / `down` / `pull` /
  `recreate`. The compose editor uses Monaco with `docker compose config`
  validation before save.
- **Images** — list, last-used, dangling, `docker image prune` with a
  preview of what will go.
- **Volumes** — size on disk, attached containers, prune unused.
- **Networks** — attached containers, port maps.

### Postgres manager

Talks to a **native Postgres** on the host (the one you `apt install`-ed,
not a sidecar). Six tabs:

- **Databases** — size, owner, encoding, active connections; create /
  rename / drop; `pg_dump` button; `VACUUM ANALYZE` action; per-DB
  drilldown into schemas → tables → columns/indexes/sample rows.
- **Roles** — list users + grants; create role with checkboxes for
  `LOGIN` / `SUPERUSER` / `CREATEDB` / `REPLICATION`; set/reset password.
- **Query runner** — Monaco editor with syntax highlighting, results
  table, `EXPLAIN` button, saved snippets.
- **Activity** — live `pg_stat_activity`, long-running query
  highlighter, "kill query" action.
- **Settings** — key `pg_settings` rows, reload config, current WAL.
- **Backups** — list dumps under `/var/backups/postgres/`, "dump now"
  button, scheduled dump section that writes systemd timers.

### systemd manager

- List every `.service`, `.timer`, `.socket` with filter by state.
- Per unit: start / stop / restart / reload, enable / disable, view the
  unit file + drop-ins, tail the journal, mask toggle.
- **Timers** tab — next/last run, calendar spec preview, "run now".
- **New Unit** wizard — form-driven (`User`, `WorkingDirectory`,
  `ExecStart`, `Restart`); writes to `/etc/systemd/system/*.service` and
  `daemon-reload`s.

### Storage explorer

- Per-mount cards (you'll typically see `/`, `/recovery`, and whatever
  you mount under `/media`).
- **Treemap** of any directory — `du --max-depth=1 -b` walked
  recursively, cached.
- **Big-files finder** — top N over a size threshold, paginated.
- **Mount manager** — view `/etc/fstab`, see what's not mounted, "mount
  now" / "remount".
- **SMART data** per drive — reallocated sectors, temperature, hours.

### Process explorer

- Live `top`-style table, sort by CPU / RAM / IO, group by container or
  user.
- Per-PID drilldown: open files, network connections, kill
  (`SIGTERM` / `SIGKILL`).
- Requires `CAP_SYS_PTRACE` + AppArmor unconfined on the container —
  already wired in `docker-compose.yml`.

### Files

A full filesystem browser scoped to the **host** (via the `/host/rootfs`
mount). mkdir, rename, delete, upload. Useful when you just need to drop
a file into `/etc/foo.d/` without `ssh`-ing in.

### Logs

Unified tail across:

- `docker logs` (per-container)
- `journalctl` (per-unit, with priority filter)
- Arbitrary file paths (`/var/log/postgresql/*`, your own)

Live tail + regex search + level filter + saved log views ("Plex
errors", "n8n executions", …). Streams over SSE.

### Schedules (cron + timers)

One page for `crontab(5)` and `systemd.timer(5)`:

- Reads `/etc/crontab`, `/etc/cron.d/*`, and discoverable user crontabs.
- Reads systemd timers (overlaps with the systemd page; both surfaces
  edit the same files).
- Add / edit / delete from a form with cron-expression preview ("next 5
  fires at …").

### Updates

- `apt list --upgradable` with the security flag.
- **Outdated container images** — compares local digest vs remote and
  flags stacks needing `compose pull`.
- `needrestart` output, surfaced as "restart needed" pills.
- One-click `apt upgrade` (confirm) and per-stack `compose pull && up
  -d`.

### Secrets

Encrypted key/value store the AI agent can read on demand (via the
`secret_get` tool). Secrets are namespaced so the agent can ask for
`postgres/mohak` without seeing your SSH key. Storage is in the same
SQLite file as the dashboard's other state.

### AI agent + memories + pitfalls

Three pages that together form the agent surface:

- **agent** — a chat UI backed by a **LangGraph** tool-use loop. The
  loop nodes are *agent* (the model) and *tools* (the same actions the
  dashboard pages call). State persists per-conversation via
  `SqliteSaver`, so a turn API only needs the new user message. Tool
  calls render as cards: name, args, result, and an "interrupt" button
  before destructive actions run.
- **memories** — long-form, tagged notes the agent reads on each turn
  ("the `teak-db` Postgres has the n8n schema in it", "do not restart
  Plex during evening hours"). Stored in **Neo4j** so memories can grow
  edges to entities (services, hosts) later.
- **pitfalls** — a tool-error log so the agent learns from mistakes.
  Each entry records the tool, args, error string, and a human-written
  note about why it failed. Surfaces in the agent's system prompt.

Works with **any OpenAI-compatible endpoint** — OpenAI, Azure OpenAI,
OpenRouter, vLLM, llama.cpp's OpenAI shim, LM Studio, Ollama's OpenAI
proxy, etc. Configured from the in-app Settings page.

---

## Architecture

```
┌──────────────────────────┐  WebSocket (shell, sse)
│  Frontend (React + Vite) │ ─────────────────────────┐
│  nginx on :3838          │                          ▼
└────────────┬─────────────┘            ┌──────────────────────────┐
             │  HTTP /api/v1/*          │  Backend (Express, ESM)  │
             └─────────────────────────▶│  Node 22 on :3737        │
                                        │                          │
   ┌────────────────────────────────────┤  • routes / controllers  │
   │                                    │  • services (logic)      │
   │  AI agent (LangGraph)              │  • data (sqlite, docker, │
   │   • tool-use loop                  │    systemd, pg, fs)      │
   │   • OpenAI-compatible client       │  • lib (errors, auth)    │
   │                                    │  • ws (xterm shells)     │
   └────────────────────────────────────┴─┬────────────────────────┘
                                          │
        ┌───────────────────┬─────────────┼────────────────┬──────────────┐
        ▼                   ▼             ▼                ▼              ▼
   SQLite (state)     Neo4j (graph)   Native PG14      Docker socket   /host/rootfs
   data/homelab.db    convos + mem    on :5433         actions/exec    full FS access
   + agent.db
```

**Backend stack:** Node 22, Express, ES modules, [better-sqlite3] for
state, [dockerode] for containers, [pg] for Postgres, [node-pty] for
real PTY shells over WebSocket, [systeminformation] for host metrics,
[LangGraph] + `@langchain/openai` for the agent loop, [Zod] for tool
schemas.

**Frontend stack:** React 18, Vite, Tailwind v4, React Router 7, Radix
primitives (dialog/tabs/tooltip), [Monaco] (SQL + compose editor),
[xterm.js] (terminals), [cmdk] (command palette), [sonner] (toasts),
[lucide-react] (icons).

Backend conventions are documented in [`backend/API.md`](backend/API.md).

[better-sqlite3]: https://github.com/WiseLibs/better-sqlite3
[dockerode]: https://github.com/apocas/dockerode
[pg]: https://github.com/brianc/node-postgres
[node-pty]: https://github.com/microsoft/node-pty
[systeminformation]: https://github.com/sebhildebrandt/systeminformation
[LangGraph]: https://github.com/langchain-ai/langgraphjs
[Zod]: https://github.com/colinhacks/zod
[Monaco]: https://github.com/microsoft/monaco-editor
[xterm.js]: https://github.com/xtermjs/xterm.js
[cmdk]: https://github.com/pacocoursey/cmdk
[sonner]: https://github.com/emilkowalski/sonner
[lucide-react]: https://github.com/lucide-icons/lucide

---

## Quick start

### Requirements

- **Linux host with systemd.** (macOS / Windows hosts won't work — too
  many features touch `/proc`, `/run/systemd`, `journalctl`, and
  AppArmor.)
- **Docker** + the **compose plugin** (`docker compose`, not the legacy
  `docker-compose` script).
- **Native Postgres** running on the host. Recommended:
  `sudo apt install postgresql-14`. The dashboard expects to find it on
  `127.0.0.1:5433` by default — adjust `PG_PORT` if yours is on 5432.
- ~1 GB of RAM for Neo4j on top of whatever your services already use.

### Install

```bash
git clone https://github.com/<your-username>/home.lab.git
cd home.lab
cp .env.example .env
$EDITOR .env            # set PG_PASSWORD and NEO4J_PASSWORD at minimum
docker compose up --build -d
```

Open **<http://localhost:3838>**.

### First-run checklist

1. Visit `/settings` → **Auth** and set a username/password (or skip if
   you're behind an external auth gateway like Authentik/Tailscale).
2. Visit `/settings` → **AI** and drop in your OpenAI / OpenRouter /
   Azure / local model key and base URL.
3. Visit `/services` and click the first card to confirm the drawer
   shells out into a real container or unit.
4. Visit `/postgres` → **Databases** to confirm the native Postgres
   connection works. If it doesn't, the most common culprit is
   `pg_hba.conf` rejecting `127.0.0.1` — see [FAQ](#faq).

---

## Configuration

Everything goes through environment variables. The full list with
defaults lives in [`.env.example`](.env.example); the variables you'll
actually edit:

| Variable          | Default       | Notes                                            |
| ----------------- | ------------- | ------------------------------------------------ |
| `HOST_USER`       | `mohak`       | User the global terminal logs in as              |
| `HOST_UID/GID`    | `1000/1000`   | Must match the host user                         |
| `HOST_USER_HOME`  | `/home/mohak` | Bind-mounted at the same path inside the backend |
| `BACKEND_PORT`    | `3737`        | JSON API + WebSockets                            |
| `FRONTEND_PORT`   | `3838`        | nginx-served SPA                                 |
| `PG_HOST`         | `127.0.0.1`   |                                                  |
| `PG_PORT`         | `5433`        | Change if your apt Postgres is on 5432           |
| `PG_USER`         | `postgres`    |                                                  |
| `PG_PASSWORD`     | *(required)*  | Compose refuses to start without it              |
| `NEO4J_PASSWORD`  | *(required)*  | Set on first Neo4j boot — change before sharing  |

The OpenAI key and base URL are stored in the dashboard's settings table
(not env) so the AI panel keeps working across redeploys without
rebuilds.

### Behind a reverse proxy

home.lab uses **host networking** by default — no port mapping needed,
the SPA is reachable directly on `${FRONTEND_PORT}`. To put it behind
Nginx / Caddy / Traefik / NPM, point your proxy at
`http://127.0.0.1:${FRONTEND_PORT}` and make sure WebSocket upgrades are
forwarded (terminals + log tails depend on them).

### Without Neo4j

The backend boots fine if Neo4j is down — the AI agent pages return a
clear "Neo4j unreachable" message but the rest of the dashboard keeps
working. If you don't care about the agent, you can remove the `neo4j`
service from `docker-compose.yml` entirely.

---

## Comparison with similar tools

home.lab is opinionated toward "everything for one host on one page".
Here's how it overlaps and differs from the usual suspects:

| Tool                    | What it does                       | What home.lab adds                              |
| ----------------------- | ---------------------------------- | ----------------------------------------------- |
| **Portainer / Yacht / Dockge** | Docker UI                  | systemd, Postgres, processes, logs, AI agent    |
| **Cockpit**             | systemd + host admin (RHEL-ish)    | Docker stacks, deeper Postgres, modern UI       |
| **pgAdmin / DBeaver**   | Postgres admin                     | Lives next to the rest of your homelab          |
| **Dozzle**              | docker log tail                    | Same tail + journald + arbitrary files          |
| **Glances / Netdata**   | metrics                            | Metrics are minimal; we focus on *actions*      |
| **Nginx Proxy Manager** | reverse proxy UI                   | (Planned integration that *reads* NPM's SQLite) |
| **Homer / Heimdall / Dashy** | static link dashboards        | Live actions, not just hyperlinks               |
| **Open WebUI / LibreChat** | chat UIs for local LLMs         | Chat that can *do things* to your host          |

home.lab does **not** replace observability stacks like Grafana / Loki /
Prometheus — it's an admin panel, not a metrics pipeline. Run them
side-by-side.

---

## FAQ

### Is this safe to expose to the public internet?

**No.** Not without an auth gateway in front of it. The backend has root
on the host by design. See [`SECURITY.md`](SECURITY.md).

### Does it work on macOS / Windows / a Synology / TrueNAS?

**No.** The backend depends on Linux systemd, `journalctl`,
`/proc/<pid>/fd`, AppArmor, and `cap_add: SYS_PTRACE`. WSL2 *might*
work for casual use but isn't tested.

### Why a native Postgres instead of a sidecar?

Because the original target was a homelab where Postgres was already
installed via `apt` and contained real data (n8n, Teak, etc.). The
dashboard talks to it via host networking on `127.0.0.1` to avoid a
second authoritative Postgres. If you'd prefer a sidecar, point
`PG_HOST`/`PG_PORT` at whatever you like.

### Can I use a local LLM (Ollama, llama.cpp, LM Studio, vLLM)?

**Yes.** Anything that exposes an OpenAI-compatible `/v1/chat/completions`
endpoint works. Set the base URL and a placeholder API key in
`/settings` → AI. Tool use requires the model to support the OpenAI
function-calling schema — Llama 3.1 / 3.3, Qwen 2.5, GPT-OSS, and the
Anthropic / DeepSeek / Mistral hosted models all work fine.

### Why Neo4j and not just SQLite for memories?

Memories will eventually grow edges — a memory about a Postgres database
should link to the service node for that DB; a memory about a SSH key
should link to the host. A property graph is the natural fit. For now
the schema is essentially flat and you could rip out Neo4j without much
pain.

### How is this different from running a bunch of Cloudflare-tunneled CLI commands?

Auditability + state. Every action goes through a typed service layer
that can log, gate, and surface errors. The AI agent's tool calls are
reviewable and interruptible. And the UI is faster than typing
`docker compose -f /opt/stacks/x/docker-compose.yml restart`.

### Does it support multiple hosts?

There's a host switcher in the topbar wired into the data model, but the
multi-host execution path isn't built out yet. For now, run one
instance per host. Multi-host orchestration is on the roadmap.

### I broke something. How do I reset the dashboard's state?

```bash
docker compose down
sudo rm -rf data/homelab.db* data/homelab-ai-agent.db* data/neo4j
docker compose up --build -d
```

This wipes service metadata, settings, secrets, AI thread state, and
the memory graph. Nothing on the host itself is touched.

---

## Roadmap

Roughly the order things are getting built / hardened:

- **Reverse-proxy panel** — read NPM's SQLite + Caddy config, surface
  conflicts, add-host wizard.
- **Network & firewall** — live UFW rule list, listening-ports map
  cross-referenced with container ownership, open-port wizard.
- **Backup status** — restic / borg discovery, snapshot timeline,
  alert if a source has gone N days without a snapshot.
- **AI agent v2** — entity graph (services depend on services, secrets
  attach to hosts), richer memory recall, multi-step plan preview.
- **Multi-host** — agent over SSH, federated service grid.

The original brain-dump lives in [`plan.txt`](plan.txt) if you want the
full uncut wishlist.

---

## Project layout

```
backend/
├── src/
│   ├── app.js, server.js       — boot
│   ├── routes/                 — URL → controller
│   ├── controllers/            — parse input, shape response
│   ├── services/               — actual logic (docker, systemd, pg, ai-*)
│   ├── data/                   — sqlite repos, migrations
│   ├── lib/                    — errors, auth middleware, cache
│   └── ws/                     — WebSocket upgrades (xterm shells)
├── API.md                      — backend conventions
└── Dockerfile

frontend/
├── src/
│   ├── App.jsx, main.jsx
│   ├── pages/                  — one folder/file per route
│   │   ├── docker/             — Containers / Stacks / Images / … tabs
│   │   ├── postgres/           — Databases / Roles / Query / Activity / …
│   │   ├── systemd/            — Units / Timers / New unit
│   │   └── storage/            — Disks / Volumes
│   ├── components/             — Layout, ui/, drawers, terminal, agent/
│   └── services/               — API client, one file per resource
├── nginx.conf                  — SPA + /api/ + WebSocket proxy
└── Dockerfile

data/                           — gitignored (SQLite + Neo4j volumes)
docker-compose.yml
.env.example
```

---

## Contributing

PRs welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md). TL;DR: open an
issue first for anything non-trivial, keep PRs focused, follow the
layering in `backend/API.md`.

If you build a page or integration you think belongs in mainline, ping
me in the issue — happy to add it.

## License

[MIT](LICENSE) © 2026 Mohak Gupta.

---

<p align="center"><sub>
  Built for the homelab community. If home.lab saved you an SSH session
  today, a ⭐ on GitHub is appreciated.
</sub></p>
