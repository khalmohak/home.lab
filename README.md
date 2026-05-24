# home.lab

> A single-pane admin dashboard for your homelab — Docker, systemd,
> Postgres, storage, processes, logs, schedules, secrets, and an AI agent
> that can drive all of it.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-22-339933)](backend/Dockerfile)
[![Stack](https://img.shields.io/badge/stack-React%20%2B%20Express%20%2B%20SQLite%20%2B%20Neo4j-1f2937)](#architecture)

home.lab is the dashboard you actually want for the box under your desk:
the one that started as a Plex server, picked up Postgres, then n8n, then
a few docker stacks, and now you can't remember which compose file lives
where. It exposes every moving part of the host through one UI — and an
agent that can use that same UI as a tool.

> ⚠️ **Read [`SECURITY.md`](SECURITY.md) before deploying.** home.lab runs
> with full root mount, the docker socket, ptrace, and AppArmor disabled.
> That's how it works — but it means you should never put it on the open
> internet without an auth gateway in front of it.

## Features

- **Service grid** — every docker container, systemd unit, and tracked
  app on one page. Click a card → side drawer with **status, logs, actions,
  shell, config**.
- **Docker manager** — containers, compose stacks (auto-discovered),
  images, volumes, networks, and a Monaco-based compose editor.
- **Postgres manager** — databases, roles, query runner with `EXPLAIN`,
  live `pg_stat_activity`, `pg_dump` backups + scheduled dumps via systemd
  timers, schema/table drilldown.
- **systemd manager** — list/filter every `.service`, `.timer`, `.socket`;
  start/stop/enable/reload, edit unit files, view drop-ins, journal tail,
  and a form-driven "new unit" wizard.
- **Storage explorer** — per-mount cards, treemap, big-files finder,
  fstab manager, SMART data per drive.
- **Process explorer** — live top-style table, sort by CPU/RAM/IO, per-PID
  open files + sockets, kill with `SIGTERM`/`SIGKILL`.
- **Unified logs** — docker logs, journald, and arbitrary files in one
  searchable tail with saved log views.
- **Schedules** — cron drop-ins + systemd timers in one form.
- **Secrets** — encrypted store the AI agent can read on demand.
- **Files** — full host filesystem browser (mkdir/rename/delete/upload).
- **AI agent** — LangGraph + any OpenAI-compatible model, with a tool-use
  loop bound to the same APIs the UI uses. Conversations and memories live
  in Neo4j; per-thread state in SQLite via `SqliteSaver`. Every tool call
  is interruptible and reviewable.

## Quick start

Requirements: Docker + docker compose, native Postgres running on the host
(typically the `postgresql` apt package), and a Linux host with systemd.

```bash
git clone https://github.com/<your-username>/home.lab.git
cd home.lab
cp .env.example .env
$EDITOR .env            # set PG_PASSWORD and NEO4J_PASSWORD at minimum
docker compose up --build -d
```

Open <http://localhost:3838>.

First-run: create the dashboard login from the Settings page (or skip auth
entirely if you're behind an external gateway), then drop your OpenAI /
OpenRouter / Azure key into the AI settings to enable the agent.

## Architecture

```
┌──────────────────────────┐  WebSocket (shell, sse)
│  Frontend (React + Vite) │ ─────────────────────────┐
│  nginx on :3838          │                          ▼
└────────────┬─────────────┘            ┌──────────────────────────┐
             │  HTTP /api/v1/*          │  Backend (Express, ESM)  │
             └─────────────────────────▶│  Node 22 on :3737        │
                                        │                          │
   ┌────────────────────────────────────┤  • controllers / routes  │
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

Conventions for the backend are documented in
[`backend/API.md`](backend/API.md) — read that before adding endpoints.

## Configuration

All runtime config goes through environment variables. The complete set
with descriptions lives in [`.env.example`](.env.example); the highlights:

| Variable          | Default       | Notes                                            |
| ----------------- | ------------- | ------------------------------------------------ |
| `HOST_USER`       | `mohak`       | User the global terminal logs in as              |
| `HOST_UID/GID`    | `1000/1000`   | Must match the host user                         |
| `HOST_USER_HOME`  | `/home/mohak` | Bind-mounted at the same path inside the backend |
| `BACKEND_PORT`    | `3737`        | JSON API + WebSockets                            |
| `FRONTEND_PORT`   | `3838`        | nginx-served SPA                                 |
| `PG_PASSWORD`     | *(required)*  | Native Postgres on the host                      |
| `NEO4J_PASSWORD`  | *(required)*  | Set on first Neo4j boot — change before sharing  |

The OpenAI key and base URL are stored in the dashboard's settings table,
not in env, so the AI panel keeps working across redeploys without
rebuilds. Set them once from the Settings page.

## Project layout

```
backend/
├── src/
│   ├── app.js, server.js   — boot
│   ├── routes/             — URL → controller
│   ├── controllers/        — parse input, shape response
│   ├── services/           — actual logic (docker, systemd, pg, ai-*)
│   ├── data/               — sqlite repos, migrations
│   ├── lib/                — errors, auth middleware, cache
│   └── ws/                 — WebSocket upgrades (xterm shells)
└── API.md                  — backend conventions

frontend/
└── src/
    ├── App.jsx, main.jsx
    ├── pages/              — one folder/file per route
    ├── components/         — Layout, ui/, drawers, terminal, agent/
    └── services/           — typed-ish API client per resource
```

## Roadmap

Roughly the order things are getting built / hardened:

- Backup status panel (restic/borg discovery + snapshot timeline)
- Reverse-proxy manager (NPM SQLite read + add-host wizard)
- Network & firewall (live UFW rules, port map, "open port" wizard)
- Updates dashboard (apt + outdated container images + needrestart)
- AI agent: entity graph (services depend on services, secrets attach to
  hosts) and richer memory recall

The original brain-dump lives in [`plan.txt`](plan.txt) if you want the
full uncut wishlist.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). TL;DR: open an issue first for
anything non-trivial, keep PRs focused, follow the layering in
`backend/API.md`.

## License

[MIT](LICENSE) © 2026 Mohak Gupta.
