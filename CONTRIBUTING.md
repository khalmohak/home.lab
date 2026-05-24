# Contributing to home.lab

Thanks for picking this up. home.lab is a single-maintainer hobby project,
so the process is intentionally light.

## Before you open a PR

1. **Open an issue first** for anything bigger than a typo or one-file bug
   fix. It's much easier to align on direction up front than to rework a
   large PR.
2. **Keep PRs focused.** One feature or one fix per PR. Refactors stay
   separate from behavior changes.
3. **Match the existing style.** Two-space indent, ES modules, no semis
   ban — just keep it readable. The backend follows the layering in
   [`backend/API.md`](backend/API.md); please don't bypass it.

## Local development

```bash
cp .env.example .env
# fill in PG_PASSWORD and NEO4J_PASSWORD
docker compose up --build
```

Backend listens on `:3737`, frontend on `:3838`. With host networking the
Vite dev proxy in `frontend/vite.config.js` also works if you prefer
running the frontend outside Docker.

## Adding a backend endpoint

See the checklist at the bottom of [`backend/API.md`](backend/API.md). The
short version: a route is one line, the controller parses input and shapes
the response, and a service holds the actual logic. Don't call repos from
controllers and don't touch `req`/`res` from services.

## Adding a frontend page

Pages live under `frontend/src/pages/` and are registered in
`frontend/src/pages/registry.jsx`. Use the existing pages as references —
they share the `Layout` component and a small set of primitives under
`frontend/src/components/ui/`.

## Reporting bugs

A useful bug report has:

- What you did (steps or a screenshot of the action)
- What happened (error message, network response, console log)
- What you expected to happen
- The output of `docker compose ps` and the relevant lines from
  `docker compose logs backend`

## Security issues

Please **don't** file public issues for security problems. See
[`SECURITY.md`](SECURITY.md).
