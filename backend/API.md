# Homelab Dashboard — Backend API Conventions

## Layering

```
routes/        thin       — URL → controller method
controllers/   thin       — parse input, call service, shape response
services/      thick      — business logic, side effects, orchestration
data/          thin       — raw access to SQLite, docker socket, filesystem, systemd
lib/           pure       — cross-cutting utilities (cache, errors, asyncHandler)
ws/            thin       — WebSocket upgrade handlers
```

A controller **never** talks directly to a repo or external system.
A service **never** sees `req`/`res`.
Routes contain **no logic** beyond `router.METHOD(path, controller.method)`.

## URL conventions

### Versioning
Everything lives under **`/api/v1/`**. Increment when breaking changes ship.

### Resources
- Plural nouns: `/services`, `/hosts`, `/fs/files` (not `/service`, `/host`).
- Kebab-case for multi-word: `/proxy-hosts`, never camelCase or snake_case.
- Sub-resources nested: `/services/:id/logs`, `/services/:id/config`.

### Verbs
| Verb     | Use for                                              |
|----------|------------------------------------------------------|
| `GET`    | list (`/services`) or read one (`/services/:id`)     |
| `POST`   | create (`/hosts`) or trigger non-CRUD action         |
| `PATCH`  | partial update (`/services/:id`)                      |
| `PUT`    | replace / idempotent upsert (`/fs/file`)              |
| `DELETE` | remove (`/hosts/:id`)                                 |

### Action endpoints
For verbs that don't fit CRUD (`start`, `restart`, `kill`, …), use a single
**`POST /resource/:id/actions`** endpoint with the verb in the body:

```http
POST /api/v1/services/docker:n8n/actions
Content-Type: application/json

{ "action": "restart" }
```

Avoid `/services/:id/restart` style — one fewer route, easier to extend.

### Streams
- **SSE**: `GET /resource/:id/<stream-name>` (e.g. `/services/:id/logs`).
  Standard events: `event: stdout` / `stderr` / `end` / `error`.
- **WebSocket**: same shape (`/services/:id/shell`).

### Query parameters
- Filters as query params: `?status=up&kind=docker`. Multi-value = repeat (`?kind=docker&kind=systemd`).
- Pagination (when needed): `?limit=N&offset=M` or `?cursor=...`.
- Always validate + coerce in the controller. Never trust query types.

## Responses

### Success
- `200 OK` — success with body
- `201 Created` — resource created (return the new resource)
- `204 No Content` — success, no body (delete, no-result actions)

Body shape is the resource itself (`{...}`) or a list (`[{...}]`). No
unnecessary envelopes.

### Errors
Always JSON. Standard shape:

```json
{ "error": "human-readable message", "code": "optional_machine_code" }
```

Status codes:

| Code | Use                                                          |
|------|--------------------------------------------------------------|
| 400  | malformed input, validation failure                          |
| 404  | resource not found                                            |
| 409  | conflict (e.g. unique constraint)                             |
| 422  | semantically valid but unprocessable                          |
| 500  | unhandled error (caught by error middleware)                  |
| 503  | external system unavailable (docker daemon, systemd, …)       |

Throwing `new HttpError(404, 'not found')` from any layer maps cleanly.

## File naming

```
routes/<resource>.routes.js
controllers/<resource>.controller.js
services/<topic>.service.js
data/<topic>.repo.js  OR  data/db.js for SQLite-backed repos
lib/<utility>.js
ws/<resource>.ws.js
```

One default export per file when there's a single artifact (router, error
class). Named exports for collections (controllers, repos).

## Adding a new endpoint — checklist

1. Decide URL (kebab-case plural noun under `/api/v1/`).
2. Add route in `routes/<resource>.routes.js`.
3. Add controller method (`controllers/<resource>.controller.js`).
4. Add service method (`services/<topic>.service.js`) — all logic lives here.
5. If new data access is needed, add to `data/...`.
6. If it can fail in a known way, throw `HttpError(status, message)`.
7. Update this doc if the convention itself changes.
