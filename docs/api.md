# REST API

## Personal API keys

Create a key in Settings → Integrations → Personal API keys. Copy its secret once.
Carbon stores only its hash. **All Projects** covers Inbox and all current and
future projects the owner can access. **Selected projects** limits the key to
the chosen project subtrees. Choose at least one project in this mode.

Choose **Edit permissions** beside a key, adjust its scopes or project access,
then **Save permissions**. The same token works with the new permissions from
the next request. Its expiry stays unchanged. When an administrator disables
member key creation, members can still reduce existing grants or revoke keys.

A human session can send `PATCH /api/keys/{id}` for its own key. Supply
`scopes`, `projectIds` or both in a JSON object. Omitted fields stay unchanged.
Use `"projectIds": null` for All Projects or an array of 1–100 accessible project
IDs for Selected projects. The response contains only `{"ok": true}`.

Personal keys expose GET/POST `/api/tasks`, GET/PATCH `/api/tasks/{id}`,
POST `/api/tasks/{id}/complete`, GET/POST `/api/tasks/{id}/comments`,
PATCH/DELETE `/api/tasks/{id}/comments/{comment_id}` and GET `/api/comments`.
`tasks:read` permits reads, `tasks:write` permits edits/completion/comments, and
`inbox:write` permits creation. Restricted keys must supply `project_id` when creating.
Moving an item outside a selected subtree is denied. Current user permissions still
apply if a share is changed or revoked. Sync, blobs, AI and account/admin routes are
not part of this personal-key contract and reject these credentials. Older integration
keys retain their existing route contract; revoke and replace them when migrating.

The [OpenAPI contract](openapi.json) describes the personal-key task API.

```sh
# Set CARBON_URL and CARBON_API_KEY in your environment, then:
curl --fail-with-body "$CARBON_URL/api/tasks?limit=100&offset=0" \
  -H "Authorization: Bearer $CARBON_API_KEY"
curl --fail-with-body "$CARBON_URL/api/tasks" \
  -H "Authorization: Bearer $CARBON_API_KEY" -H 'Content-Type: application/json' \
  -d '{"title":"Example task","project_id":"YOUR_PROJECT_ID"}'
```

Follow `next_offset` until `has_more=false`. Limit defaults to 100 and caps at 1000;
responses also have a byte budget. HTTP 401 means expired/revoked/invalid credentials;
403 means insufficient scope, subtree or user permissions; 413 means oversized input
or output; 429 means capacity/quota rejection (honor `Retry-After`). GETs can be retried.
After an uncertain create/comment response, inspect state before retrying: POSTs do
not promise idempotency. Rotate by creating a replacement, testing a read, updating
your client, then revoking the old key. Never embed secrets in URLs or source code.


## Integration tokens

The routes below describe existing integration tokens and session access. Personal
keys support only the task routes listed above. API writes sync to other clients.

## Base URL & multi-tenancy

- **Single-tenant / self-host:** the base is your server origin, e.g.
  `https://carbon.example.com`. All routes below are under `/api`.
- **Multi-tenant hosting:** each workspace is a subdomain — `https://<tenant>.carbon.example.com`.
  Use the tenant subdomain as the base; the API is identical per tenant.

## Authentication

| Method             | Header                                     | Who                | Scopes             |
| ------------------ | ------------------------------------------ | ------------------ | ------------------ |
| **Session Bearer** | `Authorization: Bearer carbons_xxx`        | signed-in humans   | all scopes         |
| **API token**      | `Authorization: Bearer carbon_xxx`         | integrations, bots | the token's scopes |
| **Basic auth**     | `Authorization: Basic base64(user:pass)`   | **`POST /api/login` only** | starts MFA / session |

Human API access uses a **session token** minted after password + 2FA (or a trusted
device). Basic auth is **not** accepted on sync/admin/task routes — that would bypass
2FA. Create integration tokens in **Settings → API tokens** (admin only). A token
**acts as its owning user** and is limited to its scopes.

**Open mode** (zero users → synthetic `local` admin, no credentials) is **off by
default**. Set `ALLOW_OPEN_MODE=1` only for a private LAN / first-run box — never on
anything internet-facing. It is ignored when `BASE_DOMAIN` is set.

### Sign-in + 2FA

1. `POST /api/login` with Basic + JSON `{ device_id, device_name?, device_token? }`.
2. Response is one of:
   - `{ token, user, device_token }` — device trusted (or open mode `{ open: true }` when enabled)
   - `{ status: "needs_enrollment", challenge }` — set up email and/or authenticator
   - `{ status: "needs_2fa", challenge, factors }` — verify with TOTP, email OTC, or recovery code
     (`factors` are booleans only; the profile is omitted until MFA completes)
3. Challenge endpoints under `/api/mfa/*` use `Authorization: Bearer mfac_…`.
4. Successful enroll/verify returns a `carbons_…` session and trusts `device_id` forever
   until the user, a tenant admin, or `npm run mfa-admin` resets trust.

**`device_token` (`carbond_…`) is what skips 2FA — not `device_id`.** The id is a public
label (the owner sees it in Settings, and it rides along in location reports); the token is
a server-issued secret, stored hashed, and **rotated on every login**: each response that
trusts the device carries the replacement, which the client must persist in place of the
old one. A client that omits it, or sends a stale one, just gets `needs_2fa` — the previous
token stays usable for a few minutes so a login whose response was lost can retry. After a
handful of bad tokens the shortcut closes for that account for 15 minutes (`DEVICE_TRUST_FAIL_MAX`,
default 5); 2FA still works throughout. Trusts created before device tokens existed no
longer skip 2FA — the device re-verifies once and is issued a token.

### Scopes

- `tasks:read` — read tasks.
- `tasks:write` — edit / complete tasks, comment, attach.
- `inbox:write` — create new tasks (drop into inbox). The narrowest useful scope for a
  one-way "capture" integration like an HA automation.

Admin-only routes (`/api/admin/*`) reject API tokens — they require a human **session**
from a tenant `admin` (`requireAdmin`). `/host/tenants/*` is separate: it's the host
operator's control plane, gated by its own `host_admins` basic-auth table, not a tenant
admin account. `/host/signup/*` and `/host/delete/*` are public (rate-limited, email +
one-time code).

## Task endpoints

```bash
# Read tasks. ?perspective=inbox|today|flagged  | ?project=<id> | ?status=active
curl -H "Authorization: Bearer carbon_xxx" \
  "$BASE/api/tasks?perspective=today"

# Create a task (inbox:write). Accepts: title (required), note, project_id, due_date, flagged, priority.
curl -X POST "$BASE/api/tasks" \
  -H "Authorization: Bearer carbon_xxx" -H "Content-Type: application/json" \
  -d '{"title":"Front door battery low","due_date":"2026-06-25T20:00:00Z","priority":3}'

# Read one task
curl -H "Authorization: Bearer carbon_xxx" "$BASE/api/tasks/<id>"

# Update fields (tasks:write)
curl -X PATCH "$BASE/api/tasks/<id>" \
  -H "Authorization: Bearer carbon_xxx" -H "Content-Type: application/json" \
  -d '{"flagged":true,"note":"call first"}'

# Complete (tasks:write) — honours recurrence (spawns the next occurrence)
curl -X POST "$BASE/api/tasks/<id>/complete" -H "Authorization: Bearer carbon_xxx"

# Read one task with its thread, subtasks, assignees and attachments
curl -H "Authorization: Bearer carbon_xxx" "$BASE/api/tasks/<id>?include=all"

# Comment (tasks:write) — @username in the body (or "mentions": [username|id])
# pushes those people and runs mentioned bot agents
curl -X POST "$BASE/api/tasks/<id>/comments" \
  -H "Authorization: Bearer carbon_xxx" -H "Content-Type: application/json" \
  -d '{"body":"done — see photo. @ann can you check?"}'

# Read the thread (tasks:read); ?since=<ISO> for only newer comments
curl -H "Authorization: Bearer carbon_xxx" "$BASE/api/tasks/<id>/comments"

# Edit / delete your own comment (tasks:write)
curl -X PATCH "$BASE/api/tasks/<id>/comments/<comment_id>" \
  -H "Authorization: Bearer carbon_xxx" -H "Content-Type: application/json" -d '{"body":"edited"}'
curl -X DELETE "$BASE/api/tasks/<id>/comments/<comment_id>" -H "Authorization: Bearer carbon_xxx"

# Comment activity across everything you can see (tasks:read). for=me keeps only
# comments that @mention you or are on tasks assigned to / owned by you (never your own).
# Pass the returned `cursor` back as `since` to get only what's new.
curl -H "Authorization: Bearer carbon_xxx" "$BASE/api/comments?for=me&since=2026-10-15T00:00:00Z"

# Attach a file (tasks:write) — two-step content-addressed upload
HASH="$(sha256sum photo.jpg | awk '{print $1}')"

# 1) Upload bytes by hash (idempotent)
curl -X POST "$BASE/api/blobs/$HASH" \
  -H "Authorization: Bearer carbon_xxx" \
  --data-binary "@photo.jpg"

# 2) Attach metadata to the task
curl -X POST "$BASE/api/tasks/<id>/attachments" \
  -H "Authorization: Bearer carbon_xxx" -H "Content-Type: application/json" \
  -d "{\"filename\":\"photo.jpg\",\"mimeType\":\"image/jpeg\",\"size\":12345,\"hash\":\"$HASH\"}"
```

`POST /api/tasks` currently accepts `title` (required), plus `note`, `project_id`, `due_date`,
`flagged`, `priority`, and `metadata` (arbitrary JSON object or string). `PATCH /api/tasks/:id`
accepts `title`, `note`, `status`, `due_date`, `defer_date`, `flagged`, `priority`, `parent_id`,
`geo`, `color`, `recurrence`, `review_interval`, and `metadata`.

Comments come back as `{id, item_id, author: {id, username, display_name, is_bot}, body,
mentions: [person], created_at, updated_at, attachments?}`; `GET /api/comments` adds
`task: {id, title, status}` to each, plus `me`, `cursor` and `has_more`.

## Talking to agents through task comments

A task's comment thread is a conversation channel between people and agents:

1. In **Settings → Agents**, create an **External webhook** agent. Give it a webhook URL if
   your framework wants to be called on each trigger, or leave it empty for an agent that
   polls (such as the carbon-connector MCP server).
2. Press the key button on the agent to issue it an API key (task API only, shown once).
3. Assign a task to the agent or `@mention` it in a comment. The agent finds the request
   with `GET /api/comments?for=me`, reads `GET /api/tasks/{id}?include=all`, and answers with
   `POST /api/tasks/{id}/comments`. When it `@mentions` you, you get a push notification.

An agent may comment only on tasks it is assigned to or mentioned on, may complete only tasks
assigned to it, and may edit or delete only its own comments.

## Natural-language agent endpoints (`/api/agent/*`)

A granular, context-small surface for a **small LLM** to do
natural-language task management — the server fuzzy-matches names and batches writes so the
model just passes plain names. Same scopes as above. Full contract + worked call sequences:
[`carbon-agent-api.md` §6](carbon-agent-api.md).

| Method    | Path                        | Scope         | Purpose                                                                                  |
| --------- | --------------------------- | ------------- | ---------------------------------------------------------------------------------------- |
| GET       | `/api/agent/lists`          | `tasks:read`  | Projects as `{id,name}` (`?detail=1` adds counts)                                        |
| GET       | `/api/agent/tags`           | `tasks:read`  | Tags as `{id,name,hasGeo}`                                                               |
| GET       | `/api/agent/items`          | `tasks:read`  | Minimal `{id,title,tags,done}`; filter `?list=&tag=&q=&status=`                          |
| GET       | `/api/agent/items/:id`      | `tasks:read`  | One item + tags + list                                                                   |
| POST      | `/api/agent/resolve`        | `tasks:read`  | Fuzzy-resolve a `list`/`tag`/`task` name → ranked candidates                             |
| POST      | `/api/agent/tasks/batch`    | `inbox:write` | Create many tasks; resolve/create list + tags by name                                    |
| POST      | `/api/agent/tasks/complete` | `tasks:write` | Complete by id/fuzzy query → `{matched,unmatched}`                                       |
| POST      | `/api/agent/tasks/update`   | `tasks:write` | Batch patch by id/query (note, flag, priority, due/defer/reminder, `recurrence`, status) |
| POST      | `/api/agent/tasks/tag`      | `tasks:write` | Bulk add/remove tags on a list/tag/queries                                               |
| POST      | `/api/agent/tags/geo`       | `tasks:write` | Set/clear a tag's geofence (explicit or geocoded)                                        |
| GET       | `/api/agent/nearby`         | `tasks:read`  | Tasks by `tag`/`zone`/`lat`+`lng`                                                        |
| GET       | `/api/agent/users`          | `tasks:read`  | People a task can be shared with / assigned to (non-bot)                                 |
| POST      | `/api/agent/tasks/share`    | `tasks:write` | Share task(s) with users by name (`remove` to unshare)                                   |
| POST      | `/api/agent/tasks/assign`   | `tasks:write` | Assign task(s) to users by name (`remove` to unassign)                                   |
| GET       | `/api/agent/timer`          | `tasks:read`  | Active session context (`session`, `task`, `paused`, `suspended`)                |
| GET       | `/api/agent/timer/sessions` | `tasks:read`  | Session blocks in a date range (`?from=`/`?to=`, default last 7 days)            |
| POST      | `/api/agent/timer/start`    | `tasks:write` | Start a v2 task/project session (`id`/`query`, optional `project:true`)          |
| POST      | `/api/agent/timer/stop`     | `tasks:write` | Stop the active session                                                          |
| POST      | `/api/agent/timer/pause`    | `tasks:write` | Pause now (`minutes`) or retroactively (`before:true`)                           |
| POST      | `/api/agent/timer/resume`   | `tasks:write` | Resume break pause, or a parked session via `session_id`                         |
| POST      | `/api/agent/timer/note`     | `tasks:write` | Add a time note (`title`, optional `body`/`metadata`) to the active session      |
| DELETE    | `/api/agent/timer/notes/:id`| `tasks:write` | Remove a time-note marker (`?mode=reference\|note`)                              |
| GET       | `/api/agent/config`         | `tasks:read`  | `{enabled, keywords}` — drives the in-app Add box                                        |
| POST      | `/api/agent/command`        | `inbox:write` | Run an in-app NL command (LLM tool-loop, acts as the user) → `{reply, executed, usage}`  |
| POST      | `/api/agent/filter`         | `tasks:read`  | NL → advanced-filter expression builder (`{expr}`)                                       |
| POST      | `/api/agent/geocode`        | `tasks:read`  | Place lookup helper for location inputs (`{candidates}`)                                 |
| GET/PATCH | `/api/admin/nl-settings`    | admin         | Pick the NL agent, keyword list, enable flag                                             |
| GET       | `/api/admin/nl-usage`       | admin         | Aggregate token usage by request kind                                                    |

**In-app NL commands (Stage 2):** when the Add box's first word matches a configured keyword
(default `can, add, check off, mark off, mark as`), the entry posts to `/api/agent/command`
instead of creating a literal task. The server runs the chosen direct-LLM agent in a tool loop
(executing the `/api/agent/*` operations in-process), builds the reply from the results, tracks
token usage, and the new/changed items sync back. Configure it in **Settings → Natural-language
commands**.

Geocoding for "nearest Supermarket" is pluggable (OpenStreetMap by default) and configured with
`CARBON_GEOCODE_ENABLED` (on for single-tenant self-host, off under a base domain),
`CARBON_NOMINATIM_URL`, `CARBON_OVERPASS_URL`, `CARBON_GEOCODE_UA`, `CARBON_GEOCODE_RADIUS_M`.

## Location / geofence endpoints

```bash
# HA zone enter/leave → fire location reminders (tasks:write)
curl -X POST "$BASE/api/geo/event" \
  -H "Authorization: Bearer carbon_xxx" -H "Content-Type: application/json" \
  -d '{"person":"person.you","zone":"Home","event":"enter"}'

# Raw GPS fix → match location-tagged tasks (tasks:write)
curl -X POST "$BASE/api/gps" \
  -H "Authorization: Bearer carbon_xxx" -H "Content-Type: application/json" \
  -d '{"person":"person.you","lat":-37.81,"lng":144.96}'
```

`person` resolves to a Carbon user via their linked `ha_person` (Settings → HA person);
if omitted, the token's owning user is used. See [`home-assistant.md`](home-assistant.md).

## Push & identity (used by the web client; rarely called directly)

- `GET /api/me` / `PATCH /api/me` — current user; PATCH sets `display_name`,
  planning prefs, `ha_person`.
- `GET /api/users` — public roster projection (no password hashes).
- `GET /api/push/vapid`, `POST /api/push/subscribe|unsubscribe`, `POST /api/push/fcm` —
  Web Push / FCM registration.
- `GET|HEAD|POST /api/blobs/:hash` — content-addressed attachment blobs (sha256 hash).

## Health & host role

`GET /api/health` returns `{ status, version, role, locked, ... }` where `role` ∈
`single | apex | app | tenant | unknown` (drives multi-tenant client routing). No auth.
`expiresAt` is included **only when `locked` is true** (SPA RenewGate); unlocked workspaces
do not disclose subscription end dates.

## Administration

- `/api/admin/users` (CRUD), `/api/admin/tokens` (CRUD), `/api/admin/agents` (CRUD + `/test`,
  and `POST /api/admin/agents/{id}/keys` to issue an agent a task-API key).
- `/api/billing` (GET status + plans) and `/api/billing/subscribe` (POST `{planId, cardToken,
  email}`) — tenant-admin subscription/renew. Reachable even when the workspace is locked, so an
  admin can self-serve a renewal from the gate.
- `/host/signup/start` + `/host/signup/verify` (public, rate-limited; email + one-time code) and
  `/host/tenants/*` (host-admin, separate `host_admins` basic-auth table) — multi-tenant control
  plane. `PATCH /host/tenants/:id` accepts `{status, plan, expiresAt, locked, blobQuotaMb,
  maxUsers, allowPrivateEndpoints, hostLmAvailable}` (Lock/Unlock + Set-Expiry, plus quota/seat
  caps).

## Security notes

- All API traffic should be served over **HTTPS** — tokens travel in the `Authorization`
  header and must not cross the network in the clear.
- Within a tenant the trust model is "shared workspace": any authenticated member can
  read/write items shared with them per the CRDT. Keep `tasks:write` tokens off untrusted
  automations, and prefer the narrowest scope an integration needs (`inbox:write` for
  capture-only).
- **CORS** defaults to `*` (local/dev). On a hosted `BASE_DOMAIN` deploy set `CORS_ORIGINS`
  to your apex and native-shell origins. Behind a reverse proxy set `TRUST_PROXY=1` so
  per-IP rate limits use the address the proxy appends, not a client-spoofable XFF chain.
- For how tenant data is isolated, encrypted in transit, and kept on-device in local-only
  mode, see [`data-security.md`](data-security.md).
