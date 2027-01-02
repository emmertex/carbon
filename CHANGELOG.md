# Changelog

## v2.0.2

- Move a new timer’s start back by 5, 15 or 30 minutes from the timer bar. If less time is free, the buttons show the available whole minutes without overlapping earlier work.

## v2.0.0 · testing

- Expand and collapse whole branches in Today, Inbox, Flagged, All Tasks and saved views. Focus still makes the selected item the parent for new tasks. Plan and Forecast retain their own GTD grouping.
- Search local tasks, projects, notes and recipes with Ctrl/Cmd+K. Open Filter, Sort or Display directly. Clear active filters even with controls hidden.
- Browse Notes and Recipes by project in a list or gallery. Pin documents, edit titles and link tasks and documents in either direction. Dependency and parent relationships are unchanged.
- Edit structured recipes, paste text, adjust servings, follow steps with visual timers and generate a linked shopping list. Fixed package weights and fractional servings.
- Open time reports for common work periods with a single click. Plan now uses the local day for carry-over.
- Preview backup counts before merging. Older supported databases migrate in a temporary copy first. Offline imports can map work to this device.
- Schema 28 adds item links. Upgrade the server first for link sync. Older clients continue exchanging existing operations. See [the upgrade checklist](docs/v2-upgrade.md).

## v1.3.6
**Smoother in large workspaces**

- Saving after an edit is nearly instant, no matter how big your workspace is.
- The sidebar counts update in the background, so typing and clicking no longer stall while they recount.
- The local database shrinks noticeably on the first launch of this version, which speeds up loading and searching it.

## v1.3.5
**Faster**

- Adding a subtask, and most edits in large workspaces, respond several times faster.
- The first sync on a new device or browser finishes in a few rounds instead of dozens.

## v1.3.4
**Talk to agents through task comments**

- Agents can now read a task's comments, see new comments addressed to them across all tasks, and edit or delete their own comments through the API.
- @mentions in comments posted through the API now notify people and start mentioned agents.
- Admins can issue an agent its own API key from Settings → Agents. An External webhook agent with no URL waits for the agent to check in instead of posting an error.

**Server reliability**

- Fixed a case where a failed calendar (CalDAV) sync could restart the server.
- Background jobs (reminders, calendar sync, federation, agents) no longer lose their database connection when many workspaces are active.
- Reduced server memory growth and improved sync performance under heavy use.

**Security and performance**

- Fixed sharing and federation permission issues, strengthened two-factor login protection, and one-time use of authenticator codes.
- Reminders and push notifications are sent faster, and devices that can no longer receive notifications are cleaned up.
- Re-subscribing no longer creates a duplicate billing subscription.
- The desktop app now enforces a Content Security Policy.

## v1.3.3
**Maintenance**

- Updated libraries and dependencies across web, server, desktop, and Android.

## v1.3.2
**Completing Projects**

- Projects that are completed, are now hidden from the PROJECTS list. 
- Click the project icon, to show all archived projects.

## v1.3.1
**Minor UI improvements**

- In Time Tracking, selectable Projects and Tags are limited to only those that are valid for the time period. 
- Cleaned up all tasks lists, Filters and Show are hidden, and more compact overall.

## v1.3.0
**More complete project reviews**

- Review nested tasks, open full details, defer work, and add subtasks as you go.
- Review projects in one familiar workspace, with optional prompts, saved progress across devices, and an inline finish summary.
- Simplified reviews for empty projects, with a shortcut to the project.

## v1.2.3
**Android display and release optimization**

- Added backward-compatible edge-to-edge support and updated system-bar,
  display-cutout, and keyboard inset handling.
- Removed the unused Cordova system-bar plugin from optimized releases to
  eliminate its deprecated navigation-bar color API usage.
- Enabled release code optimization, obfuscation, and resource shrinking.
- Preserved the background geolocation service package name to prevent a
  startup crash in optimized Play Store builds.
- Added a build check to prevent the unused Cordova system-bar plugin from
  returning, plus a release verification checklist.

## v1.2.1
**Login Issues**
- Improved login error messages for Tauri Apps
- Fixed race condition causing duplicate OTC emails

## v1.2.0
**Guided project reviews**

- **Review one project at a time** — projects due for review now open in a guided
  session with project progress and an open-task count. Return to the review list
  to choose a different project.
- **Five-point checklist** — check task relevance, new tasks to add, tasks to
  complete or drop, project status, and the next concrete action before marking
  a project reviewed.
- **Deep Dive into Tasks** — step through a project's open tasks, read their notes,
  and complete, drop, or skip each task. Return to the checklist when ready.
- **Session completion** — marking a project reviewed advances to the next due
  project. After the last project, a completion screen shows how many you reviewed.

**Sidebar polish**

- Folder task counts now align with the counts on project rows.
- Tag counts exclude completed items and update when tasks are completed or reopened.
- Single Action projects now use a checklist icon, distinct from Sequential projects.

## v1.1.4
**Note Editor**
- On all platforms other than Android, images could not be added inline (fixed)
- Note editor overlap and whitespace fixed
**Server Side Fix**
- Server translates older database formats for client version.
- CORS fixes

## v1.1.3
**Clean up for public launch, bump library versions**
v1.1.0 -> v1.1.3 are related to CI only

## v1.0.0
**First stable release — notebooks, recipes, recovery, and polish**

Folds what would have been v0.10.0 (never tagged) plus everything landed since then.

### Notebooks & note rows
- **Notes projects** — the Active / Done / Dropped / Note pill now offers **Notes** on a
  project. A notes project keeps its children as notes: new items default to `note`
  everywhere (quick add, outliner, sibling/subtask), and its editor shows only Colour
  and Sharing. Switching back to Active restores the normal project controls; nothing
  is cleared, and existing children keep whatever type they had.
- **Note rows are cards** — every note row (in any project, not just a notes one) is
  ~2.5× the height of a task row and shows three lines: its first image, the title,
  and the first two lines of the body. A note with no image *and* no body falls back
  to the plain task-row height rather than reserving three blank rows.
- **Row thumbnails** — the first image in a note is downscaled to a small JPEG and
  stored as its own blob, referenced from the new `items.thumb` field. Lists render
  from that, never from the full-size original. Existing notes get one on the next
  sync that can see their image. Thumbnail regeneration re-queues overlapping work
  instead of dropping newer needs, and clears orphan thumbs when images are removed.
- **Note expand UX** — opening a note fullscreen closes the detail pane with a clear
  Return path; TipTap failures fall back to source mode instead of the app-wide reload
  screen.

### Blob cache policy
- **Three fetch modes** (Settings → Sync server) — per device, choose how much is
  pulled down ahead of time: **On Load** (nothing in advance), **Thumbnails** (the
  default — note lists render complete and offline for kilobytes, full-size images
  wait until opened), or **All** (a full offline copy). Anything not prefetched still
  arrives on first display. The first two prune the cache to an MB budget,
  least-recently-opened first.
- **Clear cached files** frees space on demand, and now reports what it did. It never
  drops a blob the server hasn't received yet (the device holds the only copy) and
  keeps thumbnails under Thumbnails/All, where the next sync would just re-fetch
  them — but under **On Load** it drops thumbnails too, so the button isn't a no-op
  on a workspace whose cache is mostly previews.

### Recipes
- **Recipe notes** — flip a note to Recipe mode for a scaled read view: servings
  pills, ingredients beside procedure, and an Optimise path that rewrites messy
  Markdown into a parseable recipe (longer LLM timeout so local reasoning models
  aren't cancelled mid-thought).
- **Import prompt** — a copy-able browser-assistant prompt turns a recipe page into
  Markdown that pastes straight in and scales cleanly (cup convention from Settings →
  Recipes).
- **Structured recipes** — ingredient groups (`###` under Ingredients), method stages
  (`###` under Procedure), and a trailing **Notes** section stay out of the ingredient
  parser so amounts in notes scale as prose without lighting the Optimise banner.
- Long recipes no longer overlay the detail pane's later sections (Attachments, Tags,
  Sharing).

### Recovery & sharing
- **Recently Deleted** — after the undo snackbar (or a reload), restore a deleted task
  or a whole cascade from a sidebar view of the last 30 days (`g` `d`). Restores are
  ordinary edits, so they sync and join the undo stack.
- **Shared-item edits** — owners keep write access under shared projects, including
  collaborator-created children and recurring spawns; complete/edit gaps in that path
  are closed.
- **Auth & federation hardening** — soft-delete and admin password reset revoke sessions
  (and API tokens on delete); deleted users cannot authenticate; federation write-scope
  no longer accepts reparenting out-of-scope items in; debug flags default off; safe
  fetch blocks more IPv4-mapped forms.

## v0.9.1
**Bug fixes from Advanced-mode testing**
- **Delete no longer crashes the app** — removing a task, subtask, or note via the
  row menu (or detail Delete) used to throw React #300 and hit the error boundary
  after a successful soft-delete. Selection clears and detail-pane hooks stay ordered.
- **Notes editor focus** — clicking into a note’s body now reliably focuses TipTap /
  source mode, so Enter no longer submits stray notes via the project QuickAdd.
- **Escape cancels blank siblings** — Escape (and Enter on an empty pending row)
  discards an in-progress Untitled sibling/subtask instead of saving it.
- **Time totals match the report** — Task Detail no longer double-counts session +
  task rows on inbox/orphan tasks; projects use pause-adjusted session time. Time
  Tracked date defaults use the local calendar day (not UTC).
- **Nearby without location** — shows an explanation and “Enable location” instead
  of silently redirecting to Today.
- **Perspective delete** — settings sync no longer bumps the item DB revision (which
  wiped list caches and froze the UI for seconds while recounting every view).
- Settings copy for **Assistant in add box** now describes keyword commands and
  `#tag` / `@user` / `!priority` tokens rather than implying free-text NLP.

## v0.9.0
**Mandatory Sync 2FA (email + authenticator backup)**
- Sync accounts require two-factor authentication: enroll an **email** one-time code
  and/or an **authenticator app** (TOTP with QR + manual secret / otpauth URI). Either
  factor unlocks a new device — they are backups of each other, not stacked.
- **Trusted devices** skip 2FA after the first successful verification and stay trusted
  indefinitely until the user, a workspace admin, or the server console resets trust.
- Sign-in flow prompts immediately for enrollment when 2FA is not set up (including
  existing accounts on next login). New devices always challenge.
- Settings → **Security**: manage factors, recovery codes, trusted devices, and
  “sign out everywhere”. Admins can set a user’s email, issue a one-use recovery code,
  or reset MFA / device trust.
- Basic auth is limited to `POST /api/login` so a password alone cannot bypass 2FA;
  humans use session tokens, integrations keep scoped `carbon_*` API tokens.
- Hosted signup copies the verified contact email onto the admin as an enrolled factor.
- Break-glass CLI: `npm run mfa-admin -w @carbon/server -- issue-session|issue-recovery|reset-mfa|reset-trust …`
- Local-only and open mode (no users) are unchanged.

## v0.8.2
**GPS tracks on time sessions (background on Android)**
- Opt-in **Record GPS while time-tracking** (Settings → Reminders & location).
  While a timer runs, the device records a denoised track (≤1 minute between
  points; move must exceed 5× reported accuracy) and, on stop or project park,
  attaches it as a JSON blob on a time note with a small metadata summary
  (point count, distance, bbox, blob hash) — keeping the CRDT ops log small.
- **Android**: uses free `@capgo/background-geolocation` with a foreground-service
  notification so tracks continue with the screen off. Web/desktop fall back to
  foreground watching only.
- Timer bar shows a satellite indicator (and point count) while recording.
- New appearance themes: **Nord** / **Nord Light** (cool arctic) and
  **Catppuccin** / **Catppuccin Light** (soft pastel), alongside the existing
  neutral, Gruvbox, Ayu, and ePaper palettes.

## v0.8.1
**Time tracking API, time notes, and item metadata**
- Agent/REST timer API now drives the full v2 time-tracking engine (sessions,
  pauses, resume, parked projects) instead of the unused legacy single-timer
  start/stop. New endpoints: context, session list, pause/resume, and time notes.
- **Time notes**: while tracking, add a note from the timer bar (or
  `POST /api/agent/timer/note`). Creates a real note under the active task — or
  at the project root when only a session is running — and pins a timestamped
  marker in the time block. Deleting from the block offers *from block only* or
  *delete note*; deleting the note from the task list leaves the block marker
  labelled *(deleted note)*.
- Items gain an optional **`metadata`** JSON field (API + sync; no editor yet).
  Side panels show a **See metadata** link when set — useful for stashing things
  like GPX travel data on a tracker note until a dedicated UI exists.

## v0.8.0
**Time tracking: merge, split and segment editing**
- Accidentally stopped and restarted tracking? If you restart a project within
  5 minutes of stopping it, the timer bar offers to **merge with the last block** —
  the timer continues from the original start and the gap becomes untracked time
  inside the block.
- Expanded blocks on the Time tracked screen offer **Merge with previous block**
  when the same project's previous block ended within 8 hours.
- Untracked time within a block is now listed **per gap**, in order between the
  task segments. Leading/trailing gaps can be **trimmed** off the block; deleting
  a gap in the middle **splits the block in two**, with segments, pauses and
  completions kept on the correct side.
- Task segments inside a block are now editable after the fact, within the
  block's bounds: click a segment for **Start offset** (untracked minutes before
  it) and **Task time** (its length) in whole minutes, plus **Snap to previous**
  and **Fill to next** one-tap buttons. Segments can be **removed** (the time
  becomes untracked), and tasks can be **added into any untracked gap** from a
  picker of the block's project tasks.
- Tapping a block's bar opens a much taller, touch-friendly editor: tap a segment
  to get start/end **drag handles** with 1-minute snapping, clamped against
  neighbouring segments, pauses and the block edges — working in parallel with
  the numeric fields, which mirror the drag live.
- All edits round to whole minutes silently, are conflict-safe under sync, and
  never touch the currently-recording segment (the live block still merges fine).

## v0.7.6
**UI consistency pass**
- One control language across the app. All single-choice options (task status, order
  mode, tag hold status, Nested/Flat, view switchers, filter mode, and every settings
  choice group) now use the same split-pill segmented control; separate pill toggles
  remain only for independent on/off filters. Pills, icon buttons, inputs, and selects
  share single definitions in a new `ui/` component library instead of per-file copies.
- Settings no longer feels like a different app: billing, the card form, and the sync
  danger zone were rebuilt on the shared controls and theme tokens, replacing hardcoded
  reds/ambers/greens/whites with the theme's danger/warning/success colours.
- Accent-coloured buttons now use the theme's accent text colour instead of forced
  white, so button labels stay legible on light accents (green, amber, orange).
- Dropdowns are consistently styled (bordered, themed, focus ring) while keeping the
  native picker underneath for mobile friendliness.
- Segmented controls scroll instead of clipping on narrow phone screens.
- Fixed native dropdown popups (and date/time pickers) rendering as a white OS panel
  with white text in dark themes on Linux: dark themes now declare
  `color-scheme: dark`, so the browser paints native widgets in the matching scheme,
  with themed option colours as a fallback for renderers that ignore it.

## v0.7.5
**Mobile sync fix**
- Fixed sync failing permanently with *"tried to bind a value of an unknown type"* on
  fresh devices — most visibly the Android app after a reset/resync. Record-ops written
  before newer schema columns existed (e.g. attachments before `item_id` was added)
  carry data JSON without those keys, and the ingest upserts bound the missing values
  raw, which SQLite rejects. Long-lived browser sessions never hit this because their
  sync cursor was already past the legacy ops; a first full pull from history always did.
  All record upserts now default missing nullable fields to NULL.
- Sync can no longer be wedged forever by a single bad op: an unappliable op is skipped
  (and logged to the console) instead of rolling back the whole batch — previously the
  cursor could never advance past it, so every retry re-hit the same op.
- Item-op ingest hardened the same way: object field values are stored as their JSON
  string, booleans as 0/1, and a missing `fields` key is tolerated.
- Android build script now uses JDK 21 — Capacitor 8 requires it, and builds under
  JDK 17 failed with "invalid source release: 21" (so APKs built since the Capacitor 8
  bump may not have included what they were meant to).

## v0.7.4
**Release Fix**


## v0.7.3
**Sync visibility and local-data recovery**
- Sync errors are now spelled out in Settings → Sync instead of hiding in a tooltip on
  the cloud icon (which never showed on touch devices). The panel shows live sync state,
  the actual failure message, and when the last successful sync happened.
- Added a **Reset local data** button (Settings → Sync): erases this device's local
  database and re-downloads everything from the server. This is the recovery path when
  projects or tasks are missing or the local copy is corrupt/half-migrated — a symptom
  that could otherwise survive a sign-out/sign-in because the bad local data was kept.
- Signing in now offers **Merge** (keep local tasks and combine with the account — the
  previous default) or **Replace** (discard local and pull the account fresh) whenever
  the device already has local data. Clean installs sign in silently as before.
- Signing out now asks whether to **keep** the local copy for offline use or **erase**
  it, so nothing is left behind on shared devices.

## v0.7.2
**Natural-language assistant overhaul**
- Everyday phrasings now work in the quick-add bar and Telegram: past-tense completion
  ("I got the milk"), remove/delete (drops the task rather than faking completion),
  rename, priority/flag changes, and clearing dates. Dictated speech is handled too —
  filler words are ignored and self-corrections applied.
- Whole-list and whole-tag completion ("tick everything off my shopping list", "untick
  my weekly items") now actually works server-side — previously the prompt promised it
  but the call silently matched nothing.
- Date questions answered: "what's due tomorrow in work?" / "what's overdue?" — the
  items tool gained due_before/due_after filters, returning dated items soonest-first.
- More reliable scheduling with small local models: due/reminder times are now written
  as local time with a UTC offset instead of asking the model to do UTC conversion
  arithmetic itself (a common source of off-by-a-day dates).
- Tool-loop hardening: exact duplicate mutation calls are skipped (no more double-added
  tasks from looping models), a provider error mid-command now reports what actually
  happened instead of a generic failure, and raw JSON fallback actions no longer leak
  into Telegram replies.
- NL commands now request low temperature and low reasoning effort for faster, more
  deterministic runs (tunable via CARBON_NL_TEMPERATURE / CARBON_NL_REASONING_EFFORT;
  providers that reject these parameters are detected automatically and skipped).
- "remind" added to the default Add-box trigger keywords, so "remind me to…" entries
  route to the assistant on fresh installs.

## v0.7.1
**Security, billing, and reliability hardening**
- Added Basic-auth brute-force throttling, scoped per workspace so one tenant cannot
  lock out another tenant's users with the same username.
- Hardened billing flows: Square webhook retries no longer lose paid invoices for
  not-yet-persisted subscriptions, duplicate webhook deliveries short-circuit before
  side effects, and failed subscribe/cancel paths return stable errors while logging
  upstream detail server-side.
- Added a self-host database backup script using SQLite `VACUUM INTO`, documented
  scheduled backups and restore steps, and set a SQLite busy timeout for better
  concurrent reliability.
- Improved server error handling so unexpected host or tenant exceptions return
  generic JSON errors instead of leaking internal details.
- Split rarely used web screens out of the main bundle and added a top-level React
  error boundary plus an accessible shared modal primitive for onboarding/import
  dialogs.
- Tightened compact-layout gesture checks and reduced avoidable sidebar/plan-list
  re-renders.

## v0.7.0
**Introducing Notes**
- Notes are a special type of Tasks
- They do not autocomplete when parents are tasks and completed
- They have almost no 'task' functionality, designed for notes first
- Notes can be converted to Tasks, and Tasks to Notes, losing no data

## v0.6.3
**Bump all libraries**
- Bumped versions of all libraries to the latest

## v0.6.2
**Security hardening & CalDAV fixes**
- Fixed all-day CalDAV tasks/events landing on the wrong calendar day (and showing a
  bogus specific time instead of "all day") when your server and device are in different
  timezones — the common case for most self-hosted setups. All-day dates now anchor to
  your own timezone instead of the server's.
- Task dependency links ("blocks" / "blocked by") now correctly sync to the server and
  your other devices — they were previously accepted locally but silently dropped on
  push in multi-user setups.
- Hardened federation (cross-workspace sharing): a linked workspace can no longer act
  outside what was actually shared with it, deny-listing a peer now cuts an
  already-active link immediately, and a few other trust-boundary edges were tightened.
- Comment permissions tightened — commenting/@mentioning now correctly requires access
  to the task, closing a gap that could otherwise also trigger an AI agent on a task you
  couldn't see.
- Hardened the outbound-request guard (agent endpoints, webhooks, CalDAV) against
  redirect-based bypass and DNS-rebinding.
- A round of smaller reliability, performance, and error-handling fixes across sync,
  billing, push notifications, the Telegram bot, and the AI agent tool loop.


## v0.6.1
**Performance and Reliability**
- Added option to purge completed tasks (soft-delete, not removed from database)  
- Added reminders to purge when large amounts of completed tasks (to keep performance)
- More batched queries, to increase performance
- Lots and lots of sanity checks and other hardening


## v0.6.0
**Federation & cross-workspace sharing**
- Share a project and its subtree with **another workspace** — on the same Carbon server or a
  different Carbon host — with edits flowing **both ways** (read or write).
- **Three gates, off by default.** A server-host ceiling (`FEDERATION_MODE`:
  off / intra_server / cross_server, overridable per workspace), a workspace-admin policy
  (workspace-only / admin-approved whitelist / user-approved), and per-user approval. Nothing
  leaves a workspace unless all three allow it.
- **Approve in your Inbox.** An incoming share offer arrives as a "from Carbon" task with
  Approve / Decline — no separate notifications screen. Declining notifies the sender and clears
  the pending link.
- **Settings → Federation** panel: set the policy, manage the peer whitelist (admin), send an
  offer, and view/revoke links. You can also share to a workspace straight from a task.
- **Find people:** between two same-server workspaces that have whitelisted each other, pick a
  recipient from a directory instead of typing their address.
- **Attachments** are fetched on demand from the owning peer and hash-verified before caching.
  Tags aren't federated, and AI agents never run on federated content.
- **Unsharing retracts:** moving an item out of a shared subtree (or revoking) now removes the
  peer's copy instead of leaving a stale one.
- Cross-server (different-host) transport is **new** — behind NAT you'll need a reverse proxy or
  Tailscale, and it's worth verifying in your own setup. See [docs/federation.md](docs/federation.md).
- Under the hood: a reusable **system-notice** mechanism (the server can drop a marked task into
  your Inbox) that federation approvals use and future billing/invoice messages can reuse.

## v0.5.5
**UI Polishing**  
- Made CalDAV Settings less technically worded

**Performance**  
Heaps more clean up and optimisation.  
What matters is the results..  

|Operation|Original|Now|
|---|---|---|
|interaction:add|1009 ms|193 ms (5.2×)|
|interaction:complete|574 ms|139 ms (4.1×)|
|interaction:switch|439 ms|243 ms (1.8×)|
|query:forecast.data|261 ms|96 ms (2.7×)|
|query:container.data|26 ms|2.9 ms (9×)|
|scroll frames >50ms jank|~13|5|

**More Thorough Testing**
- Better and more complete performance tests
- True 2 server, and 2 browser testing using playwright for end to end tests


## v0.5.4
**UI Polishing**
- Show task count on Plan
- Don't show decimal minutes in side panel for time tracked
- Sync Interval for CalDAV and ical are now in Minutes, not Seconds
- Collapse Calendar Sync by default in Right Panel

**Performance**
- Added prepared statement cache, about 5x improvement to performance
- Sidebar calculations in background, no interaction delay when computing task counts

**iCal and CalDAV Changes**
- Never allow pulling past events
- Protect against potential push-pull-> loop with sync
- Timezone Corrections

## v0.5.3
**Calendar Sync Enhancements**
- Support iCal
- Support Repeating Events in CalDAV
- Only fetch current and future calendar events

## v0.5.2
**Time Tracker Enhancements**
- Track Start and End time of each task within a time block
- Record Task Completion time
- Track Pause Start and End times
- Report Wall Time, Task Time and Project Time as individual stats
- Report all above, as well as tags on each task, in exported CSV

## v0.5.1

- Automated multi-platform release pipeline: tagging in the private dev repo now
  mirrors a squashed snapshot to the public repo, which builds and publishes
  desktop (Linux + Windows) and Android artifacts to a GitHub Release.
- Desktop auto-update via the Tauri updater (silent download, confirmed install).
- Android sideload builds link out to the newest GitHub-released APK.
- About page now shows App version and Server version separately.

## v0.5.0 - Carbon Perspective

- Perspective views and related improvements.
