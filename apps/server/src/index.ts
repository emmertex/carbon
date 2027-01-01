import { taskPage } from "./tasks-page";
import { isDeepStrictEqual } from "node:util";
import { pullSyncPage, type BackfillCursor } from "./sync-pull";
import {
  existsSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  statSync,
  readdirSync,
} from "node:fs";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { dirname, resolve, join } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { landingRoutes } from "./landing";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { buildCorsMw } from "./cors";
import { bodyLimit } from "hono/body-limit";
import { clientIp, CARBON_REAL_IP_HEADER } from "./client-ip";
import {
  migrate,
  ensureDeviceId,
  ingestOps,
  ingestRecordOps,
  compactNoteOps,
  compactSettingRecordOps,
  visibleItemIds,
  subtreeIds,
  hasWriteAccess,
  listUsers,
  getUser,
  getUserByUsername,
  createUser,
  updateUser,
  softDeleteUser,
  createItem,
  updateItem,
  setCompleted,
  addComment,
  getComment,
  updateComment,
  deleteComment,
  listAttachmentsFor,
  addAttachment,
  listComments,
  listAssigneesForItem,
  getItem,
  getChildren,
  allItems,
  blobReferenceInventory,
  inbox,
  today,
  flagged,
  tasksInZone,
  tasksAtLocation,
  type Op,
  type RecordOp,
  type ItemPatch,
  type Comment,
  type UserRole,
} from "@carbon/core";
import { openDb } from "./sqlite";
import {
  sanitizeOps,
  sanitizeRecordOps,
  oversizedSyncArray,
  MAX_SYNC_BATCH,
} from "./sync-guard";
import { validateSyncBody } from "./sync-validate";
import {
  filterOpsByShape,
  filterRecordOpsByShape,
  REJECTED_DETAIL_CAP,
} from "./sync-fields";
import { ConcurrencyGate, KeyedConcurrency } from "./concurrency";
import {
  credentialFromVars,
  canPushWrites,
  hasScope,
  checkDestination,
  isDenied,
  canReadItem,
  sessionCredentialFor,
} from "./authorize";
import {
  ensureServerTables,
  bootstrapUsers,
  basicAuth,
  requireAdmin,
  requireSession as requireHumanSession,
  requireMfaChallenge,
  requireScope,
  publicUser,
  setPassword,
  hashPassword,
  createToken,
  SCOPES,
  listTokens,
  revokeToken,
  revokeAllTokens,
  createSession,
  revokeSession,
  revokeAllSessions,
  getHaPerson,
  setHaPerson,
  resolveUserByHaPerson,
  saveGps,
  getGps,
  saveZone,
  getUserLocation,
  saveDeviceLocation,
  listDeviceLocations,
  deleteDeviceLocation,
  DEVICE_STALE_MS,
  startGpsScheduler,
  type AuthVars,
} from "./auth";
import {
  getMfaStatus,
  mfaReady,
  useTrustedDevice,
  trustDevice,
  listTrustedDevices,
  revokeTrustedDevice,
  revokeAllTrustedDevices,
  createMfaChallenge,
  sendMfaEmailCode,
  MfaEmailSendLimitError,
  verifyMfaEmailCode,
  startTotpEnroll,
  confirmTotpEnroll,
  verifyTotpCode,
  setUserEmail,
  setVerifiedEmail,
  isValidEmail,
  issueRecoveryCodes,
  consumeRecoveryCode,
  countUnusedRecoveryCodes,
  resetMfa,
  consumeMfaChallenge,
  bumpChallengeAttempts,
  validateMfaChallenge,
  mfaAttemptsAllowed,
} from "./mfa";
import {
  saveSubscription,
  removeSubscription,
  notifyTask,
  sendToUser,
  startReminderScheduler,
} from "./push";
import { saveFcmToken, removeFcmToken } from "./fcm";
import {
  listAgents,
  getAgent,
  createAgent,
  updateAgent,
  deleteAgent,
  testAgent,
  triggerAgents,
  getNlSettings,
  setNlSettings,
  getAgentUsage,
  isTimeoutError,
} from "./agents";
import {
  getHostLmConfig,
  buildHostAgentRow,
  resolveAgent as resolveNlAgent,
  isHostAgent,
  checkHostRateLimit,
} from "./host-lm";
import { runAgentCommand, MUTATING_TOOLS } from "./agent-command";
import { runFilterCommand } from "./agent-filter";
import { runRecipeOptimise, type MeasureConvention } from "./agent-recipe";
import { getUserTimezone, setUserTimezone } from "./user-prefs";
import {
  ensureCaldavDeviceId,
  getCaldavConfigRow,
  upsertCaldavConfig,
  deleteCaldavConfig,
  publicCaldavConfig,
  testCaldav,
  runSync,
  startCaldavScheduler,
  type CaldavConfigPatch,
} from "./caldav";
import { registerAgentApi } from "./agent-api";
import { buildAgentApiDeps } from "./agent-ops";
import {
  listOpenNotices,
  getNotice,
  actOnNotice,
  createSystemNotice,
} from "./notices";
import { checkPurgeSuggestions } from "./purge-notices";
import {
  resolveHostCeiling,
  federationRoutes,
  FEDERATION_JSON_BODY_LIMIT,
  registerFederationConfigRoutes,
  bindOfferDelivery,
  runAllFederationExchanges,
  fetchFederatedBlob,
  makeDeliverToPeer,
  listPeers,
  getSyncEpoch,
  type FederationMode,
  type DeliverToPeer,
  type BlobStore,
  type SameHostPeer,
} from "./federation";
import {
  ensureTelegramTables,
  startTelegramBot,
  createTelegramCode,
  getTelegramLinkForUser,
  unlinkTelegramUser,
  type TelegramBot,
} from "./telegram";
import { safeFetch } from "./safe-fetch";
import {
  initTenantDb,
  createTenantRegistry,
  subdomainFromHost,
  hostLabel,
  RESERVED_SUBDOMAINS,
  type TenantCtx,
  type TenantRegistry,
  type FetchApp,
} from "./tenant";
import {
  openControlDb,
  bootstrapHostAdmins,
  hostAdminAuth,
  listTenants,
  listActiveTenants,
  resolveTenantLocation,
  getTenantById,
  getTenantBySubdomain,
  setTenantStatus,
  setTenantPlan,
  setTenantExpiry,
  setTenantLock,
  setTenantBlobQuota,
  setTenantDbQuota,
  setTenantMaxUsers,
  setTenantAdminEmail,
  setTenantAllowPrivate,
  setTenantHostLmAvailable,
  setTenantFederationMode,
  deleteTenant,
  provisionTenant,
  validateSubdomain,
  tenantLockState,
  createPendingSignup,
  getPendingSignup,
  verifyPendingSignup,
  deletePendingSignup,
  gcPendingSignups,
  createPendingDelete,
  verifyPendingDelete,
  resolveDeleteToken,
  deletePendingDelete,
  gcPendingDeletes,
  type HostVars,
  type TenantRecord,
} from "./control";
import { personalKeyGuard, withinKeyProjects } from "./personal-keys";
import { billingProvider as resolveBillingProvider } from "./billing-provider";
import { sendOtcCode, sendBillingReceipt, sendDeleteOtcCode } from "./email";
// Version is single-sourced from the repo-root package.json. esbuild inlines this JSON
// into the bundle at build time; tsx resolves it directly in dev.
import rootPkg from "../../../package.json";
import {
  listPlans,
  getPlan,
  getSubscription,
  recordPaidPeriod,
  upsertSubscription,
  setSubscriptionStatus,
  claimBillingEvent,
  releaseBillingEvent,
  withTenantLock,
  subscriptionBlocksNew,
} from "./billing";
import {
  isSquareConfigured,
  squareClientConfig,
  createCustomer,
  updateCustomer,
  createCard,
  createSubscription,
  cancelSubscription,
  retrieveSubscription,
  verifyWebhookSignature,
  planForVariation,
} from "./square";

const PORT = Number(process.env.PORT ?? 3069);
const DB_PATH = resolve(process.env.DATABASE_PATH ?? "./data/carbon.db");
const BLOBS_DIR = resolve(
  process.env.BLOBS_DIR ?? join(dirname(DB_PATH), "blobs"),
);
const STATIC_DIR = process.env.STATIC_DIR ?? "../web/dist";
const VERSION = rootPkg.version;
// Apex domain that enables subdomain-per-tenant routing (e.g. "carbon.etx.sx").
// Unset => pure single-tenant self-host: every request hits the default tenant.
// Normalised defensively: a scheme/path/port is stripped so BASE_DOMAIN=
// "https://carbon.etx.sx/" still yields the bare host used for Host-header matching.
const BASE_DOMAIN =
  (process.env.BASE_DOMAIN?.trim() || "")
    .replace(/^https?:\/\//, "")
    .replace(/[/:].*$/, "")
    .toLowerCase() || undefined;
// Dedicated offline/local-only host (no account, no sync): app.<BASE_DOMAIN>.
const APP_HOST = process.env.APP_HOST?.trim() || "app";
const CONTROL_DB_PATH = resolve(
  process.env.CONTROL_DB_PATH ?? join(dirname(DB_PATH), "control.db"),
);
const TENANTS_DIR = resolve(
  process.env.TENANTS_DIR ?? join(dirname(DB_PATH), "tenants"),
);
// Days of access a self-service signup gets before the workspace locks (renew gate).
const SIGNUP_TRIAL_DAYS = Math.max(
  1,
  Number(process.env.SIGNUP_TRIAL_DAYS) || 30,
);

// Federation host ceiling (Gate 1). The maximum federation scope this host permits:
//   off           — L1 only, no federation anywhere on this host (default)
//   intra_server  — same-host cross-tenant (L2) allowed, external (L3) blocked
//   cross_server  — L2 + L3 allowed
// Per-tenant `federation_mode` (control DB) can pin a tenant below this. Single-tenant
// self-host (BASE_DOMAIN unset / the 'default' tenant) has no peer, so it resolves to off.
const FEDERATION_MODE_ENV: "off" | "intra_server" | "cross_server" = (() => {
  const raw = process.env.FEDERATION_MODE?.trim().toLowerCase();
  return raw === "intra_server" || raw === "cross_server" ? raw : "off";
})();

// ----- Telegram bot (optional, per-server) ----------------------------------
// One bot for the whole server. Users link their individual Carbon user via a one-time code
// from Settings → Telegram, then drive the same NL agent over chat. Disabled when the token
// is unset. The webhook is auto-registered at <TELEGRAM_WEBHOOK_URL>/telegram/webhook.
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim() || undefined;
const TELEGRAM_WEBHOOK_URL =
  process.env.TELEGRAM_WEBHOOK_URL?.trim() || undefined;
const TELEGRAM_WEBHOOK_SECRET =
  process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || undefined;
const TELEGRAM_BOT_USERNAME =
  process.env.TELEGRAM_BOT_USERNAME?.trim() || undefined;
// Assigned once the async startup (getMe + setWebhook) resolves; the webhook route reads it.
let telegramBot: TelegramBot | null = null;

type Env = { Variables: AuthVars };

/**
 * Build the full set of /api/* routes for ONE tenant, bound to its DB. The route
 * bodies are unchanged from the single-tenant server: they close over `db`,
 * `serverDeviceId`, `vapidPublicKey`, and `BLOBS_DIR`, which we destructure from
 * the tenant context here. The returned app is mounted/forwarded per request.
 */
// Max attachment blob size. Override with BLOB_MAX_MB. Default 25 MB.
const MAX_BLOB_BYTES =
  Math.max(1, Number(process.env.BLOB_MAX_MB) || 25) * 1024 * 1024;

// JSON/text body cap for public unauth surfaces (signup, webhooks, federation JSON).
// Blobs keep MAX_BLOB_BYTES separately.
const JSON_BODY_LIMIT =
  Math.max(64, Number(process.env.JSON_BODY_LIMIT_KB) || 1024) * 1024;
const jsonBodyLimit = bodyLimit({
  maxSize: JSON_BODY_LIMIT,
  onError: (c) => c.json({ error: "body too large" }, 413),
});
const federationSyncBodyLimit = bodyLimit({
  maxSize: FEDERATION_JSON_BODY_LIMIT,
  onError: (c) => c.json({ error: "body too large" }, 413),
});
const blobBodyLimit = bodyLimit({
  maxSize: MAX_BLOB_BYTES,
  onError: (c) => c.json({ error: "blob too large" }, 413),
});
// A sync push carries everything a client did while offline, so it needs far more room
// than an ordinary JSON call — but still a ceiling. Override with SYNC_BODY_LIMIT_MB.
const SYNC_BODY_LIMIT =
  Math.max(1, Number(process.env.SYNC_BODY_LIMIT_MB) || 16) * 1024 * 1024;
const syncBodyLimit = bodyLimit({
  maxSize: SYNC_BODY_LIMIT,
  onError: (c) => c.json({ error: "sync body too large" }, 413),
});

// ----- sync response bounds (A2) ------------------------------------------------
// The PULL side is bounded the same way the push side is: a single /api/sync response
// can carry at most SYNC_MAX_RESPONSE_OPS ops and SYNC_MAX_RESPONSE_BYTES of op/record
// payloads, and each side's SQL scan reads at most SYNC_MAX_SCAN_ROWS rows. A client
// that hits a cap gets `truncated: true` and a cursor that advances ONLY past what was
// actually sent, so the next sync pulls the rest — the cursor is the resumption
// point, never a loss point. The web sync loop re-syncs immediately on `truncated`
// (see apps/web/src/lib/sync.ts). Sized for a normal 10k-active workspace; a 100k
// stress workspace that exceeds these drains over more rounds (see the A2 notes on
// the backfill item cap).
const SYNC_MAX_RESPONSE_OPS = Math.max(
  1,
  Number(process.env.SYNC_MAX_RESPONSE_OPS) || 50_000,
);
const SYNC_MAX_RESPONSE_BYTES =
  Math.max(1, Number(process.env.SYNC_MAX_RESPONSE_MB) || 16) * 1024 * 1024;
const SYNC_MAX_SCAN_ROWS = Math.max(
  100,
  Number(process.env.SYNC_MAX_SCAN_ROWS) || 200_000,
);
// Wall-time budget for one pull page's log scans. The row cap alone used to be pinned
// at 2000 to keep a request short, which made an initial sync over a large shared log
// take ~80 round trips of mostly-skipped rows; a time box keeps each request short
// while letting cheap (memoized) rows drain in a few rounds.
const SYNC_PULL_BUDGET_MS = Math.max(
  10,
  Number(process.env.SYNC_PULL_BUDGET_MS) || 300,
);
// The backfill (`need`) expands each requested id to its whole subtree; cap the
// MERGED item set at this many (deterministic prefix, need order preserved —
// explicit missing items first, so progress is monotonic across rounds).
const BACKFILL_MAX_ITEMS = Math.max(
  1,
  Number(process.env.BACKFILL_MAX_ITEMS) || 50_000,
);

// ----- REST list pagination (A4) -------------------------------------------------
// A2 bounded the SYNC response (the hot convergence path) with lossless resume, but
// deferred the full-list REST endpoints: `GET /api/tasks` returns every matching item,
// so a very large workspace could exceed the response cap and 413 (A2 open question #2).
// The list is now paged by item count: `limit` (default REST_PAGE_DEFAULT, hard-capped
// at REST_PAGE_MAX so one page can never blow the response budget) + `offset`. The
// response carries `total`, `has_more`, and `next_offset` so a client can walk the whole
// set page by page. Offset paging (not keyset) because the perspective/project/status
// filters are applied in JS; a concurrent create/delete between pages can shift an item
// one page, which is acceptable for this read surface.
const REST_PAGE_DEFAULT = Math.max(
  1,
  Number(process.env.REST_PAGE_DEFAULT) || 100,
);
const REST_PAGE_MAX = Math.max(
  REST_PAGE_DEFAULT,
  Number(process.env.REST_PAGE_MAX) || 1000,
);

/** Parse a non-negative integer query param, clamped to [0, max]; NaN/negative -> 0. */
function parsePageParam(raw: string | undefined, max: number): number {
  const n = raw == null ? NaN : Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(Math.min(n, max));
}

/** Parse the `limit` query param, defaulting to REST_PAGE_DEFAULT, capped at REST_PAGE_MAX. */
function parseLimitParam(raw: string | undefined): number {
  const n = raw == null ? NaN : Number(raw);
  if (!Number.isFinite(n) || n < 1) return REST_PAGE_DEFAULT;
  return Math.floor(Math.min(n, REST_PAGE_MAX));
}

// ----- request concurrency (A2) -------------------------------------------------
// Reject-on-full gates (429 + Retry-After) bound how many requests may be IN FLIGHT
// simultaneously at three scopes, so a burst from one tenant can't exhaust the host:
//  - global: the whole server (all tenants, /api + /host).
//  - per-tenant: one gate per workspace — isolates a noisy tenant from its neighbors.
//  - per-user: one counter per authenticated user within a tenant.
// `<= 0` means unlimited (the self-host default is to keep the global cap on; set 0 to
// disable a specific scope). Defaults sized for the hosted ~100-workspace target.
const MAX_CONCURRENT_REQUESTS = Math.floor(
  Number(process.env.MAX_CONCURRENT_REQUESTS) || 200,
);
const TENANT_MAX_CONCURRENT = Math.floor(
  Number(process.env.TENANT_MAX_CONCURRENT) || 20,
);
const USER_MAX_CONCURRENT = Math.floor(
  Number(process.env.USER_MAX_CONCURRENT) || 8,
);
// A2: time-based sync rate limit per credential (sliding 1-min window) — bounds how many
// sync round-trips one user/token can make per minute, independent of how many are in
// flight at once. A client that legitimately drains a backlog pushes in chunks (well under
// this); reaching it means a stuck/retry-looping client or abuse. 0 = unlimited.
const SYNC_MAX_PER_MIN = Math.floor(
  Number(process.env.SYNC_MAX_PER_MIN) || 120,
);

// ----- per-workspace database size quota (A2) ------------------------------------
// The ops/record-ops log is the dominant DB grower and is unbounded by the sync caps
// above (which bound a single request, not the store). This caps the STORE: a sync
// push that would land when the tenant DB already exceeds the quota is refused with
// 507 db_quota_exceeded (the client keeps its ops unsynced and can be unblocked by a
// host admin raising the cap or by the workspace pruning/archiving old items).
// Per-workspace override lives in control.db (tenants.db_quota_bytes); 0 = unlimited.
const DB_QUOTA_DEFAULT_BYTES =
  Math.max(0, Number(process.env.DB_QUOTA_MB) || 2048) * 1024 * 1024;

/** A2: per-workspace tag cap. Tags are shared vocabulary — a malicious push could
 *  mint 10k new tags per sync and the full tag re-send would grow without bound. A
 *  workspace may hold at most this many DISTINCT tags; new-tag ops beyond it are
 *  dropped (the pusher is told via the rejected count). 0 = unlimited. */
const TAGS_MAX_PER_WORKSPACE = Math.floor(
  Number(process.env.TAGS_MAX_PER_WORKSPACE) || 10000,
);

/** Open mode (zero users → synthetic local admin) is opt-in; default deny. */
const ALLOW_OPEN_MODE = process.env.ALLOW_OPEN_MODE === "1";

function mfaEmailSendError(c: Context, e: unknown): Response | null {
  if (e instanceof MfaEmailSendLimitError) {
    return c.json({ error: e.code }, 429);
  }
  return null;
}

// Default per-workspace blob storage cap (override with BLOB_QUOTA_MB, default 500 MB).
// Host admins can override it per workspace; a tenant's null column uses this default.
const BLOB_QUOTA_DEFAULT_BYTES =
  Math.max(0, Number(process.env.BLOB_QUOTA_MB) || 500) * 1024 * 1024;

/** Effective blob quota in bytes for a tenant: 0 = unlimited (self-host default tenant,
 *  or an explicit 0 override); a null column falls back to the server default. */
function effectiveBlobQuota(rec: TenantRecord | null): number {
  if (!rec || rec.id === "default") return 0; // single-tenant self-host is uncapped
  return rec.blob_quota_bytes == null
    ? BLOB_QUOTA_DEFAULT_BYTES
    : rec.blob_quota_bytes;
}

// Default human-user cap per hosted workspace (override with MAX_WORKSPACE_USERS,
// default 6). Host admins can override it per workspace; the single-tenant self-host
// is always uncapped.
const WORKSPACE_USERS_DEFAULT = Math.max(
  0,
  Number(process.env.MAX_WORKSPACE_USERS) || 6,
);

/** Effective human-user cap for a tenant: 0 = unlimited (self-host default tenant, or an
 *  explicit 0 override); a null column falls back to the server default. */
function effectiveMaxUsers(rec: TenantRecord | null): number {
  if (!rec || rec.id === "default") return 0; // single-tenant self-host is uncapped
  return rec.max_users == null ? WORKSPACE_USERS_DEFAULT : rec.max_users;
}

/** Effective database-size quota in bytes for a tenant: 0 = unlimited (self-host default
 *  tenant, or an explicit 0 override); a null column falls back to the server default. */
function effectiveDbQuota(rec: TenantRecord | null): number {
  if (!rec || rec.id === "default") return 0; // single-tenant self-host is uncapped
  return rec.db_quota_bytes == null
    ? DB_QUOTA_DEFAULT_BYTES
    : rec.db_quota_bytes;
}

/** Current on-disk size of a tenant DB in bytes (DB + WAL/SHM sidecar files, which are
 *  real disk usage). Returns 0 when the path is absent (in-memory test DB). */
function tenantDbSizeBytes(dbPath: string | undefined): number {
  if (!dbPath || dbPath === ":memory:") return 0;
  let total = 0;
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      total += statSync(dbPath + suffix).size;
    } catch {
      /* sidecar absent */
    }
  }
  return total;
}

/** Whether THIS tenant's agents may reach private/loopback/LAN endpoints (e.g. a
 *  self-hosted LLM). Single-tenant self-host always may; in multi-tenant mode the SSRF
 *  guard blocks private hosts unless a host admin opts the workspace in, or
 *  ALLOW_PRIVATE_AGENT_ENDPOINTS=1 forces the allow globally. */
function agentsAllowPrivate(rec: TenantRecord | null): boolean {
  if (!BASE_DOMAIN) return true; // single-tenant self-host
  if (process.env.ALLOW_PRIVATE_AGENT_ENDPOINTS === "1") return true; // global override
  if (!rec || rec.id === "default") return true; // operator's own default tenant
  return !!rec.allow_private_endpoints;
}

/** The resolved federation host ceiling (Gate 1) for a tenant: the per-tenant
 *  `federation_mode` override if set, else the FEDERATION_MODE env default.
 *  Single-tenant self-host (BASE_DOMAIN unset, or the operator's own 'default'
 *  tenant) has no meaningful peer and always resolves to `off`. Mirrors the
 *  `agentsAllowPrivate` env-default-plus-override pattern. */
function resolveFederationMode(rec: TenantRecord | null): FederationMode {
  return resolveHostCeiling({
    override: rec?.federation_mode,
    envDefault: FEDERATION_MODE_ENV,
    // No peer for single-tenant self-host or the operator's own 'default' tenant.
    isSelfHost: !BASE_DOMAIN || !rec || rec.id === "default",
  });
}

/** Total bytes stored in a (flat) content-addressed blobs directory. */
function blobsDirBytes(dir: string): number {
  let total = 0;
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return 0; // dir not created yet
  }
  for (const name of names) {
    try {
      total += statSync(join(dir, name)).size;
    } catch {
      /* file vanished mid-scan — ignore */
    }
  }
  return total;
}

// A9: lease a tenant DB for async work that outlives the request (agent runs, manual
// CalDAV sync) so an LRU eviction meanwhile defers the handle close. Bound once the
// registry exists (below); a no-op before then.
let tenantDbLease: TenantRegistry["acquireDbLease"] | null = null;
function leaseTenantDb(
  db: Parameters<TenantRegistry["acquireDbLease"]>[0],
): () => void {
  return tenantDbLease ? tenantDbLease(db) : () => {};
}

// Exported (not just module-local) so tests can reach the REAL per-tenant route table —
// the same handlers and middleware a production tenant app runs — without starting the
// server (see IS_ENTRY at the bottom; importing index.ts for its factory is a no-op
// beyond opening the default/control DBs, which the test can point at a temp dir).
export function buildTenantApp(
  ctx: TenantCtx,
  deliverToPeer: DeliverToPeer,
): FetchApp {
  const { db, serverDeviceId, vapidPublicKey } = ctx;
  const BLOBS_DIR = ctx.blobsDir;
  // The tenant's content-addressed blob store as a narrow capability, so federation's
  // blob serve/fetch (Phase 5) shares the SAME on-disk store as `GET/POST /api/blobs/:hash`
  // without duplicating the fs/path layout. `store` is only ever reached with already
  // hash-verified bytes (federation.ts `storeVerifiedBlob` re-hashes first, mirroring A4).
  const blobStore: BlobStore = {
    has: (hash) => existsSync(join(BLOBS_DIR, hash)),
    read: (hash) => {
      const path = join(BLOBS_DIR, hash);
      return existsSync(path) ? readFileSync(path) : null;
    },
    store: (hash, bytes) => writeFileSync(join(BLOBS_DIR, hash), bytes),
  };
  // Per-request: may this workspace's agents reach private/LAN endpoints? (host-admin flag)
  const allowPrivate = (): boolean =>
    agentsAllowPrivate(
      ctx.id === "default" ? null : getTenantById(controlDb, ctx.id),
    );
  // Per-request: may this workspace select the host-shared LM? Single-tenant self-host
  // (the 'default' tenant) always may — there's no control-DB row to gate it.
  const hostAvailable = (): boolean =>
    ctx.id === "default"
      ? true
      : !!getTenantById(controlDb, ctx.id)?.host_lm_available;

  const api = new Hono<Env>();
  // Cap every /api/* body before a handler can buffer it. Node reads the whole request
  // into memory first, so an unbounded route lets any authenticated caller — including
  // a low-privilege tasks:write token — OOM the host by streaming gigabytes. Runs ahead
  // of auth so an unauthenticated caller can't do it either. Two surfaces legitimately
  // exceed the JSON default and keep their own cap; /api/federation/* is already capped
  // where it's mounted (see buildTenantApp's tenantApp.use), so it passes through.
  api.use("*", async (c, next) => {
    const path = c.req.path;
    if (path.includes("/federation/")) return next();
    if (path.includes("/blobs/")) return blobBodyLimit(c, next);
    if (path === "/api/sync" || path === "/sync") return syncBodyLimit(c, next);
    return jsonBodyLimit(c, next);
  });
  // Open mode is opt-in (ALLOW_OPEN_MODE=1) and never available under BASE_DOMAIN:
  // a provisioned tenant always has an admin, and open mode if the last user were
  // deleted would expose the whole workspace to anyone on the subdomain (A2).
  // Basic auth is only accepted on /login — all other human access needs a session
  // minted after MFA (or an API token for integrations).
  api.use(
    "*",
    basicAuth(db, {
      allowOpen: !BASE_DOMAIN && ALLOW_OPEN_MODE,
      basicPaths: ["/login"],
    }),
  );
  api.use("*", personalKeyGuard(db));
  // A2: per-user concurrency bound WITHIN this tenant — one counter per authenticated
  // user, so a single user's burst (e.g. a stuck client hammering sync) can't consume
  // the whole tenant slice of the global pool. Runs after basicAuth, so only
  // authenticated requests are counted; the map prunes keys back to zero so it can't
  // grow with the roster. Rejects with 429 + Retry-After at the cap.
  const userLoad = new KeyedConcurrency(USER_MAX_CONCURRENT);
  api.use("*", async (c, next) => {
    const uid = c.get("userId");
    if (!uid) return next(); // unauthenticated — basicAuth already short-circuited
    if (!userLoad.tryEnter(uid)) return rateLimited(c, "user", 1000);
    try {
      await next();
    } finally {
      userLoad.exit(uid);
    }
  });

  // Shared storage admission for every mutating REST/agent route. Sync performs
  // its own push-only check so negotiation and pull remain available at quota.
  api.use("*", async (c, next) => {
    const path = c.req.path.replace(/^\/api/, "");
    if (
      ["GET", "HEAD", "OPTIONS", "DELETE"].includes(c.req.method) ||
      path === "/sync" ||
      /^\/(login|logout|mfa)(\/|$)/.test(path)
    )
      return next();
    const rec = ctx.id === "default" ? null : getTenantById(controlDb, ctx.id);
    const quota = effectiveDbQuota(rec);
    const size = tenantDbSizeBytes(ctx.dbPath);
    if (quota > 0 && size >= quota)
      return c.json(
        { error: "db_quota_exceeded", current_bytes: size, limit_bytes: quota },
        507,
      );
    return next();
  });

  api.get("/me", (c) => {
    const id = c.get("userId");
    const user = getUser(db, id);
    const base = user
      ? publicUser(user)
      : {
          id,
          username: c.get("username"),
          display_name: null,
          role: c.get("role"),
          is_bot: false,
          avatar_color: null,
          avatar_initial: null,
          plan_startup_min: null,
          plan_default_estimate_min: null,
        };
    const mfa = id === "local" ? null : getMfaStatus(db, id);
    return c.json({
      ...base,
      open: id === "local", // server has no accounts → running open (no login)
      ha_person: id === "local" ? null : getHaPerson(db, id),
      vapid: vapidPublicKey,
      mfa,
    });
  });

  /** Finish login: mint session + trust device. `rotated` carries the replacement
   *  secret from a trusted-device login; a fresh 2FA pass mints a new one instead. */
  function completeLogin(
    userId: string,
    deviceId: string | undefined,
    deviceName: string | undefined,
    rotated?: string,
  ): {
    token: string;
    user: ReturnType<typeof publicUser>;
    device_token?: string;
  } {
    const user = getUser(db, userId)!;
    const device_token =
      rotated ??
      (deviceId ? trustDevice(db, userId, deviceId, deviceName) : undefined);
    return {
      token: createSession(db, userId),
      user: publicUser(user),
      device_token,
    };
  }

  // Password (Basic) → session if device trusted / MFA ready path; else challenge.
  api.post("/login", async (c) => {
    const method = c.get("authMethod");
    if (method === "open") return c.json({ open: true });
    if (method !== "basic")
      return c.json({ error: "password auth required" }, 400);
    const id = c.get("userId");
    if (!getUser(db, id)) return c.json({ error: "unauthorized" }, 401);
    const body = (await c.req.json().catch(() => ({}))) as {
      device_id?: string;
      device_name?: string;
      device_token?: string;
    };
    const deviceId = body.device_id?.trim() || "";
    const deviceName = body.device_name?.trim() || undefined;
    const deviceToken = body.device_token?.trim() || "";

    if (!mfaReady(db, id)) {
      const challenge = createMfaChallenge(db, id, "enroll");
      // Omit profile until MFA/enroll finishes — password-OK alone must not disclose it.
      return c.json({ status: "needs_enrollment", challenge });
    }
    // Skipping 2FA takes the device's secret, not just its (public) id. A missing
    // or stale secret is not an error — it just means this login does the 2FA.
    if (deviceId && deviceToken) {
      const rotated = useTrustedDevice(db, id, deviceId, deviceToken);
      if (rotated)
        return c.json(completeLogin(id, deviceId, deviceName, rotated));
    }
    // Per-account failed-2FA window (across challenges): while exhausted, don't
    // mint a fresh challenge, or each /login would hand out another 5 guesses.
    if (!mfaAttemptsAllowed(db, id))
      return c.json({ error: "too_many_attempts" }, 429);
    const challenge = createMfaChallenge(db, id, "login");
    const factors = getMfaStatus(db, id).factors;
    return c.json({ status: "needs_2fa", challenge, factors });
  });

  // ----- MFA: enroll (challenge bearer) ------------------------------------

  api.post("/mfa/enroll/email/start", requireMfaChallenge, async (c) => {
    if (c.get("mfaChallengePurpose") !== "enroll") {
      return c.json({ error: "wrong challenge purpose" }, 400);
    }
    const body = (await c.req.json().catch(() => ({}))) as { email?: string };
    const email = body.email?.trim() || "";
    if (!isValidEmail(email))
      return c.json({ error: "valid email required" }, 400);
    const challengeId = c.get("mfaChallengeId")!;
    try {
      await sendMfaEmailCode(db, challengeId, email);
    } catch (e) {
      const limited = mfaEmailSendError(c, e);
      if (limited) return limited;
      console.error("[carbon] mfa email send failed:", e);
      return c.json({ error: "email_send_failed" }, 500);
    }
    return c.json({ ok: true });
  });

  api.post("/mfa/enroll/email/confirm", requireMfaChallenge, async (c) => {
    if (c.get("mfaChallengePurpose") !== "enroll") {
      return c.json({ error: "wrong challenge purpose" }, 400);
    }
    const body = (await c.req.json().catch(() => ({}))) as { code?: string };
    if (!body.code) return c.json({ error: "code required" }, 400);
    const challengeId = c.get("mfaChallengeId")!;
    const result = verifyMfaEmailCode(db, challengeId, body.code);
    if (!result.ok) return c.json({ error: result.error }, 400);
    setVerifiedEmail(db, c.get("userId"), result.email);
    return c.json({ ok: true, mfa: getMfaStatus(db, c.get("userId")) });
  });

  api.post("/mfa/enroll/totp/start", requireMfaChallenge, async (c) => {
    if (c.get("mfaChallengePurpose") !== "enroll") {
      return c.json({ error: "wrong challenge purpose" }, 400);
    }
    const username = c.get("username");
    const label = ctx.subdomain ? `${username}@${ctx.subdomain}` : username;
    const { secret, uri } = startTotpEnroll(db, c.get("userId"), label);
    return c.json({ secret, uri });
  });

  api.post("/mfa/enroll/totp/confirm", requireMfaChallenge, async (c) => {
    if (c.get("mfaChallengePurpose") !== "enroll") {
      return c.json({ error: "wrong challenge purpose" }, 400);
    }
    const body = (await c.req.json().catch(() => ({}))) as { code?: string };
    if (!body.code) return c.json({ error: "code required" }, 400);
    if (!confirmTotpEnroll(db, c.get("userId"), body.code)) {
      return c.json({ error: "bad_code" }, 400);
    }
    return c.json({ ok: true, mfa: getMfaStatus(db, c.get("userId")) });
  });

  api.post("/mfa/enroll/finish", requireMfaChallenge, async (c) => {
    if (c.get("mfaChallengePurpose") !== "enroll") {
      return c.json({ error: "wrong challenge purpose" }, 400);
    }
    const userId = c.get("userId");
    if (!mfaReady(db, userId)) {
      return c.json({ error: "enroll at least one factor" }, 400);
    }
    const body = (await c.req.json().catch(() => ({}))) as {
      device_id?: string;
      device_name?: string;
      issue_recovery_codes?: boolean;
    };
    const deviceId = body.device_id?.trim();
    if (!deviceId) return c.json({ error: "device_id required" }, 400);
    consumeMfaChallenge(db, c.get("mfaChallengeId")!);
    const result = completeLogin(userId, deviceId, body.device_name);
    const recovery_codes =
      body.issue_recovery_codes !== false
        ? issueRecoveryCodes(db, userId, "self")
        : undefined;
    return c.json({ ...result, recovery_codes });
  });

  // ----- MFA: login challenge ----------------------------------------------

  api.post("/mfa/login/email/send", requireMfaChallenge, async (c) => {
    if (c.get("mfaChallengePurpose") !== "login") {
      return c.json({ error: "wrong challenge purpose" }, 400);
    }
    const status = getMfaStatus(db, c.get("userId"));
    if (!status.email_verified || !status.email) {
      return c.json({ error: "email not enrolled" }, 400);
    }
    try {
      await sendMfaEmailCode(db, c.get("mfaChallengeId")!, status.email);
    } catch (e) {
      const limited = mfaEmailSendError(c, e);
      if (limited) return limited;
      console.error("[carbon] mfa login email send failed:", e);
      return c.json({ error: "email_send_failed" }, 500);
    }
    // Mask for the UI (show last domain-ish hint without full address).
    const at = status.email.indexOf("@");
    const hint =
      at > 1 ? `${status.email[0]}•••${status.email.slice(at)}` : "•••";
    return c.json({ ok: true, email_hint: hint });
  });

  api.post("/mfa/login/verify", requireMfaChallenge, async (c) => {
    if (c.get("mfaChallengePurpose") !== "login") {
      return c.json({ error: "wrong challenge purpose" }, 400);
    }
    const userId = c.get("userId");
    const challengeId = c.get("mfaChallengeId")!;
    const body = (await c.req.json().catch(() => ({}))) as {
      device_id?: string;
      device_name?: string;
      totp?: string;
      email_code?: string;
      recovery_code?: string;
    };
    const deviceId = body.device_id?.trim();
    if (!deviceId) return c.json({ error: "device_id required" }, 400);
    if (!mfaAttemptsAllowed(db, userId))
      return c.json({ error: "too_many_attempts" }, 429);

    let ok = false;
    if (body.totp) {
      ok = verifyTotpCode(db, userId, body.totp);
    } else if (body.email_code) {
      const result = verifyMfaEmailCode(db, challengeId, body.email_code);
      ok = result.ok;
    } else if (body.recovery_code) {
      ok = consumeRecoveryCode(db, userId, body.recovery_code);
    } else {
      return c.json(
        { error: "totp, email_code, or recovery_code required" },
        400,
      );
    }
    if (!ok) {
      bumpChallengeAttempts(db, challengeId);
      return c.json({ error: "bad_code" }, 400);
    }
    consumeMfaChallenge(db, challengeId);
    return c.json(completeLogin(userId, deviceId, body.device_name));
  });

  // ----- MFA: session-authenticated settings --------------------------------

  api.get("/mfa/status", requireHumanSession, (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ open: true });
    return c.json({
      ...getMfaStatus(db, id),
      recovery_codes_remaining: countUnusedRecoveryCodes(db, id),
      devices: listTrustedDevices(db, id),
    });
  });

  api.get("/mfa/devices", requireHumanSession, (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ devices: [] });
    return c.json({ devices: listTrustedDevices(db, id) });
  });

  api.delete("/mfa/devices/:deviceId", requireHumanSession, (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    const deviceId = decodeURIComponent(c.req.param("deviceId"));
    if (!revokeTrustedDevice(db, id, deviceId))
      return c.json({ error: "not found" }, 404);
    return c.json({ ok: true });
  });

  api.post("/mfa/devices/reset", requireHumanSession, (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    const n = revokeAllTrustedDevices(db, id);
    return c.json({ ok: true, revoked: n });
  });

  api.post("/mfa/recovery-codes", requireHumanSession, (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    if (!mfaReady(db, id)) return c.json({ error: "enroll mfa first" }, 400);
    const codes = issueRecoveryCodes(db, id, "self");
    return c.json({ codes });
  });

  // Add a second factor while already signed in (session).
  api.post("/mfa/settings/email/start", requireHumanSession, async (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    const body = (await c.req.json().catch(() => ({}))) as { email?: string };
    if (!isValidEmail(body.email ?? ""))
      return c.json({ error: "valid email required" }, 400);
    const challenge = createMfaChallenge(db, id, "enroll");
    const ch = validateMfaChallenge(db, challenge)!;
    try {
      await sendMfaEmailCode(db, ch.id, body.email!);
    } catch (e) {
      const limited = mfaEmailSendError(c, e);
      if (limited) return limited;
      console.error("[carbon] mfa settings email send failed:", e);
      return c.json({ error: "email_send_failed" }, 500);
    }
    return c.json({ challenge });
  });

  api.post("/mfa/settings/email/confirm", requireHumanSession, async (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    const body = (await c.req.json().catch(() => ({}))) as {
      challenge?: string;
      code?: string;
    };
    if (!body.challenge || !body.code)
      return c.json({ error: "challenge and code required" }, 400);
    const ch = validateMfaChallenge(db, body.challenge);
    if (!ch || ch.userId !== id || ch.purpose !== "enroll") {
      return c.json({ error: "invalid challenge" }, 400);
    }
    const result = verifyMfaEmailCode(db, ch.id, body.code);
    if (!result.ok) return c.json({ error: result.error }, 400);
    setVerifiedEmail(db, id, result.email);
    consumeMfaChallenge(db, ch.id);
    return c.json({ ok: true, mfa: getMfaStatus(db, id) });
  });

  api.post("/mfa/settings/totp/start", requireHumanSession, (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    const username = c.get("username");
    const label = ctx.subdomain ? `${username}@${ctx.subdomain}` : username;
    return c.json(startTotpEnroll(db, id, label));
  });

  api.post("/mfa/settings/totp/confirm", requireHumanSession, async (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    const body = (await c.req.json().catch(() => ({}))) as { code?: string };
    if (!body.code) return c.json({ error: "code required" }, 400);
    if (!confirmTotpEnroll(db, id, body.code))
      return c.json({ error: "bad_code" }, 400);
    return c.json({ ok: true, mfa: getMfaStatus(db, id) });
  });

  api.post("/mfa/sessions/revoke-all", requireHumanSession, async (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    const body = (await c.req.json().catch(() => ({}))) as {
      device_id?: string;
      device_name?: string;
    };
    revokeAllSessions(db, id);
    revokeAllTrustedDevices(db, id);
    const deviceId = body.device_id?.trim();
    // Re-trusting the calling device issues it a fresh secret; the client must
    // store it, or the device it just kept would need 2FA on the next login.
    const device_token = deviceId
      ? trustDevice(db, id, deviceId, body.device_name)
      : undefined;
    const token = createSession(db, id);
    return c.json({ ok: true, token, device_token });
  });

  // Revoke the current session token (sign out). Idempotent.
  api.post("/logout", (c) => {
    const header = c.req.header("Authorization");
    if (header?.startsWith("Bearer ")) {
      const secret = header.slice(7).trim();
      if (!secret.startsWith("mfac_")) revokeSession(db, secret);
    }
    return c.json({ ok: true });
  });

  api.patch("/me", async (c) => {
    const id = c.get("userId");
    if (id === "local") return c.json({ error: "no account" }, 400);
    const body = (await c.req.json().catch(() => ({}))) as {
      ha_person?: string | null;
      display_name?: string | null;
      avatar_color?: string | null;
      avatar_initial?: string | null;
      plan_startup_min?: number | null;
      plan_default_estimate_min?: number | null;
    };
    if ("ha_person" in body) setHaPerson(db, id, body.ha_person ?? null);
    // Self-service profile fields.
    const patch: Parameters<typeof updateUser>[2] = {};
    if ("display_name" in body)
      patch.display_name = body.display_name?.trim() || null;
    if ("avatar_color" in body) patch.avatar_color = body.avatar_color || null;
    if ("avatar_initial" in body)
      patch.avatar_initial =
        body.avatar_initial?.trim().slice(0, 2).toUpperCase() || null;
    const clampMin = (v: number | null | undefined) =>
      v == null || !Number.isFinite(v)
        ? null
        : Math.max(0, Math.min(600, Math.round(v)));
    if ("plan_startup_min" in body)
      patch.plan_startup_min = clampMin(body.plan_startup_min);
    if ("plan_default_estimate_min" in body)
      patch.plan_default_estimate_min = clampMin(
        body.plan_default_estimate_min,
      );
    if (Object.keys(patch).length) updateUser(db, id, patch);
    const u = getUser(db, id);
    return c.json({
      ok: true,
      ...(u ? publicUser(u) : {}),
      ha_person: getHaPerson(db, id),
    });
  });

  api.get("/users", (c) => c.json({ users: listUsers(db).map(publicUser) }));

  // ----- admin: user management ----------------------------------------------

  api.post("/admin/users", requireAdmin, async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      username?: string;
      password?: string;
      displayName?: string;
      role?: UserRole;
      isBot?: boolean;
      email?: string | null;
    };
    if (!body.username || !body.password) {
      return c.json({ error: "username and password required" }, 400);
    }
    if (getUserByUsername(db, body.username)) {
      return c.json({ error: "username already exists" }, 409);
    }
    // Enforce the per-workspace human-user cap (hosted subscriptions). Bot/agent
    // accounts don't count toward the seat limit, and self-host is uncapped.
    const isBot = body.isBot ?? false;
    if (!isBot && ctx.id !== "default") {
      const limit = effectiveMaxUsers(getTenantById(controlDb, ctx.id));
      if (limit > 0) {
        const humans = listUsers(db).filter((u) => !u.is_bot).length;
        if (humans >= limit) {
          return c.json({ error: "workspace_user_limit", limit }, 403);
        }
      }
    }
    if (body.email && !isValidEmail(body.email)) {
      return c.json({ error: "invalid email" }, 400);
    }
    const user = createUser(db, {
      username: body.username,
      displayName: body.displayName ?? body.username,
      role: body.role ?? "member",
      isBot,
    });
    setPassword(db, user.id, hashPassword(body.password));
    if (body.email) setUserEmail(db, user.id, body.email);
    return c.json(
      {
        ...publicUser(user),
        email: body.email ?? null,
        mfa: getMfaStatus(db, user.id),
      },
      201,
    );
  });

  api.patch("/admin/users/:id", requireAdmin, async (c) => {
    const id = c.req.param("id");
    if (!getUser(db, id)) return c.json({ error: "not found" }, 404);
    const body = (await c.req.json().catch(() => ({}))) as {
      displayName?: string;
      role?: UserRole;
      password?: string;
      ha_person?: string | null;
      email?: string | null;
    };
    updateUser(db, id, {
      ...(body.displayName !== undefined
        ? { display_name: body.displayName }
        : {}),
      ...(body.role !== undefined ? { role: body.role } : {}),
    });
    if (body.password) {
      setPassword(db, id, hashPassword(body.password));
      // Match MFA reset: a forced password change invalidates existing sessions.
      revokeAllSessions(db, id);
    }
    // Admins may map any user to their Home Assistant `person.*` entity (the
    // per-user PATCH /api/me only sets the caller's own mapping). This lets one
    // admin token wire up household members' geofence/GPS reminders.
    if ("ha_person" in body) setHaPerson(db, id, body.ha_person ?? null);
    if ("email" in body) {
      try {
        setUserEmail(db, id, body.email ?? null);
      } catch {
        return c.json({ error: "invalid email" }, 400);
      }
    }
    const mfa = getMfaStatus(db, id);
    return c.json({
      ...publicUser(getUser(db, id)!),
      ha_person: getHaPerson(db, id),
      email: mfa.email,
      mfa,
    });
  });

  /** Issue a single one-use recovery code for a locked-out user (shown once). */
  api.post("/admin/users/:id/recovery-code", requireAdmin, (c) => {
    const id = c.req.param("id");
    if (!getUser(db, id)) return c.json({ error: "not found" }, 404);
    const codes = issueRecoveryCodes(db, id, "admin");
    return c.json({ code: codes[0] });
  });

  /** Clear MFA + trusts so the user must re-enroll on next login. */
  api.post("/admin/users/:id/reset-mfa", requireAdmin, (c) => {
    const id = c.req.param("id");
    if (!getUser(db, id)) return c.json({ error: "not found" }, 404);
    resetMfa(db, id);
    revokeAllSessions(db, id);
    return c.json({ ok: true });
  });

  /** Revoke device trust only (user keeps enrolled factors). */
  api.post("/admin/users/:id/reset-trust", requireAdmin, (c) => {
    const id = c.req.param("id");
    if (!getUser(db, id)) return c.json({ error: "not found" }, 404);
    const n = revokeAllTrustedDevices(db, id);
    revokeAllSessions(db, id);
    return c.json({ ok: true, revoked: n });
  });

  api.delete("/admin/users/:id", requireAdmin, (c) => {
    const id = c.req.param("id");
    if (id === c.get("userId"))
      return c.json({ error: "cannot delete yourself" }, 400);
    const target = getUser(db, id);
    if (!target) return c.json({ error: "not found" }, 404);
    // Refuse to delete the last admin — otherwise the workspace becomes unmanageable
    // (and in single-tenant mode would flip to open/no-auth). (A2)
    if (target.role === "admin") {
      const admins = listUsers(db).filter(
        (u) => u.role === "admin" && !u.deleted,
      ).length;
      if (admins <= 1)
        return c.json({ error: "cannot delete the last admin" }, 400);
    }
    softDeleteUser(db, id);
    // Soft-delete alone leaves sessions/API tokens valid against getUser-by-id;
    // revoke so a deleted admin/member cannot retain access via lingering creds.
    revokeAllSessions(db, id);
    revokeAllTokens(db, id);
    return c.json({ ok: true });
  });

  // ----- sync (auth-scoping added in C4) --------------------------------------

  interface OpRow {
    seq: number;
    id: string;
    item_id: string;
    ts: number;
    device_id: string;
    fields: string;
  }
  interface RecRow {
    seq: number;
    id: string;
    entity: string;
    row_id: string;
    ts: number;
    device_id: string;
    data: string;
  }

  // A2: per-credential sync rate limit — a sliding 1-minute window of sync hits per user
  // (in-memory). The caller's own array is trimmed each call; keys whose NEWEST hit has
  // left the window are pruned by an amortised sweep (at most once per window), so the
  // map can't grow without bound and no call pays an O(n) scan. Returns the ms to wait
  // before the next allowed sync, or 0 when allowed. 0 cap = unlimited (no-op).
  const syncHits = new Map<string, number[]>();
  let syncHitsPrunedAt = Date.now();
  const syncRate = (key: string): number => {
    if (SYNC_MAX_PER_MIN <= 0) return 0;
    const now = Date.now();
    if (now - syncHitsPrunedAt >= 60_000) {
      syncHitsPrunedAt = now;
      pruneHitWindows(syncHits, now - 60_000);
    }
    const win = now - 60_000;
    let hits = syncHits.get(key) ?? [];
    hits = hits.filter((t) => t > win);
    if (hits.length >= SYNC_MAX_PER_MIN) {
      const wait = hits[0] + 60_000 - now; // oldest hit slides out of the window
      syncHits.set(key, hits);
      return Math.max(1000, wait);
    }
    hits.push(now);
    syncHits.set(key, hits);
    return 0;
  };

  api.post("/sync", async (c) => {
    const userId = c.get("userId");
    const open = userId === "local"; // no-auth single-user mode sees everything
    const body = (await c.req.json().catch(() => ({}))) as {
      syncEpoch?: number;
      backfill?: BackfillCursor;
      rosterCursor?: number;
      since?: number;
      rsince?: number;
      reviewSince?: number;
      linkSince?: number;
      ops?: Op[];
      recordOps?: RecordOp[];
      need?: string[];
    };
    const since = Number(body.since ?? 0);
    const rsince = Number(body.rsince ?? 0);

    // A2: capture pushed entry counts BEFORE any gate/sanitize, so the `rejected` field in
    // the response reports everything the server refused to ingest — a scope-denied write
    // (read-only token) AND validation/authorization-dropped entries alike. A rejected
    // push is never ingested, so the client's local copies stay unsynced and are re-pushed;
    // the count makes a silent drop visible instead of a quiet loss of work.
    const pushedOpsCount = Array.isArray(body.ops) ? body.ops.length : 0;
    const pushedRecCount = Array.isArray(body.recordOps)
      ? body.recordOps.length
      : 0;
    // A4: the ORIGINAL pushed entries, captured before any gate mutates `body`. A scope
    // denial below reassigns `body.ops = []` (it does not mutate this reference), so this
    // is the authoritative "everything the client pushed" set for the rejected-ids split —
    // rejected ids = pushed ids − ingested ids, which covers scope denials (ALL pushed),
    // shape rejections, and authorization drops in one computation.
    const pushedOpsRaw = Array.isArray(body.ops) ? body.ops : [];
    const pushedRecRaw = Array.isArray(body.recordOps) ? body.recordOps : [];

    // A2: per-credential sync rate limit (time-based, complements the in-flight gates).
    // A 429 here is actionable — it carries retry_after_ms, the sync is NOT ingested,
    // and the client re-syncs on that delay with its ops still unsynced.
    const waitMs = syncRate(userId ?? "anon");
    if (waitMs > 0) return rateLimited(c, "sync", waitMs);

    // Bound the work one push can queue, independently of its byte size.
    const oversized = oversizedSyncArray(body);
    if (oversized) {
      return c.json(
        {
          error: "too many entries in one sync",
          field: oversized,
          max: MAX_SYNC_BATCH,
        },
        413,
      );
    }

    // A2: structural validation of the body (shape/types, not just byte length).
    // A malformed push is rejected with 400 BEFORE any ingest, so nothing is
    // partially applied. The client keeps its unsynced ops and retries (a rejected
    // push is never ingested — see ./sync-validate).
    const shapeError = validateSyncBody(body);
    if (shapeError) {
      return c.json({ error: "invalid_sync_body", detail: shapeError }, 400);
    }

    // A2: per-workspace DB size quota — reject a PUSH before any ingest when the tenant
    // DB already exceeds its cap. A pull (no writes) never grows the store, so it is
    // unaffected. The refused push is not ingested, so the client keeps its ops
    // unsynced; a host admin unblocks it by raising the cap (or the workspace prunes).
    const pushing =
      (Array.isArray(body.ops) && body.ops.length > 0) ||
      (Array.isArray(body.recordOps) && body.recordOps.length > 0);
    if (pushing && body.syncEpoch !== getSyncEpoch(db)) {
      return c.json(
        {
          error: "sync_epoch_mismatch",
          syncEpoch: getSyncEpoch(db),
          detail:
            "Negotiate the current server generation before sending pending work",
        },
        409,
      );
    }
    if (pushing) {
      const rec =
        ctx.id === "default" ? null : getTenantById(controlDb, ctx.id);
      const quota = effectiveDbQuota(rec);
      if (quota > 0) {
        const size = tenantDbSizeBytes(ctx.dbPath);
        if (size >= quota) {
          return c.json(
            {
              error: "db_quota_exceeded",
              current_bytes: size,
              limit_bytes: quota,
            },
            507,
          );
        }
      }
    }

    // A1: credential-level authorization (shared module). Unknown auth methods are
    // denied outright. A token's own scopes bind: a read-only token (no write scope)
    // may still pull, but cannot push any writes — the read-only-token-via-sync
    // bypass exploited exactly this hole. Human sessions (session/open/basic) act as
    // their full user and push as before. Open mode (single trusted user) skips the gate.
    let mayPull = open;
    if (!open) {
      const cred = credentialFromVars({
        authMethod: c.get("authMethod"),
        userId,
        role: c.get("role"),
        scopes: c.get("scopes"),
      });
      if (isDenied(cred)) return c.json({ error: "forbidden" }, 403);
      mayPull = hasScope(cred, "tasks:read");
      if (!canPushWrites(cred)) {
        body.ops = [];
        body.recordOps = [];
      }
    }

    // A4: per-entry field-shape validation (every auth mode — a data contract, not an
    // access decision): a well-shaped but mistyped / unknown-field / bad-timestamp entry
    // is dropped with an actionable reason and is never ingested — it leaves no row in
    // the shared log and is never echoed to peers (see ./sync-fields). The rest of the
    // push still ingests (per-entry model, matching A2's `rejected` counts).
    const conflicts = <T extends { id: string }>(entries: T[]): Set<string> => {
      const seen = new Map<string, T>();
      const rejected = new Set<string>();
      for (const entry of entries) {
        if (seen.has(entry.id) && !isDeepStrictEqual(seen.get(entry.id), entry))
          rejected.add(entry.id);
        else seen.set(entry.id, entry);
      }
      return rejected;
    };
    const conflictingOps = conflicts(body.ops ?? []);
    const conflictingRecords = conflicts(body.recordOps ?? []);
    body.ops = body.ops?.filter((op) => !conflictingOps.has(op.id));
    body.recordOps = body.recordOps?.filter(
      (op) => !conflictingRecords.has(op.id),
    );
    const opShape = filterOpsByShape(Array.isArray(body.ops) ? body.ops : []);
    const recShape = filterRecordOpsByShape(
      Array.isArray(body.recordOps) ? body.recordOps : [],
    );

    // Validate/stamp client-pushed ops before applying (S1). Items first so that a
    // share/assignee pushed alongside a brand-new item sees that item already ingested.
    // Deliberately skipped in open mode: no-auth single-user has exactly one trusted
    // caller, so author_id/user_id/ownership spoofing isn't a threat to guard against.
    // spawnId -> completed recurring item, for copying the caller's own share onto a
    // series spawn that stays owned by the series owner (see sanitizeOps).
    const spawnSources = new Map<string, string>();
    if (!open)
      body.ops = sanitizeOps(db, userId, opShape.ops, Date.now(), spawnSources);
    else body.ops = opShape.ops;
    const pushedOps = Array.isArray(body.ops) ? body.ops : [];
    // Creates in this push (type is only set on create) — share/tag copies onto a
    // recurrence spawn need this when ownership was preserved as the series owner.
    const justCreatedIds = new Set(
      pushedOps
        .filter((o) => o.fields && "type" in o.fields)
        .map((o) => o.item_id),
    );
    // A4: per-op atomic ingest — an op that cannot be applied is reported in `skipped`
    // (and leaves no log row), never silently lost.
    const opIngest = pushedOps.length
      ? ingestOps(db, pushedOps, true)
      : { fresh: [] as Op[], skipped: [] as string[] };

    if (!open)
      body.recordOps = sanitizeRecordOps(
        db,
        userId,
        recShape.ops,
        Date.now(),
        justCreatedIds,
        spawnSources,
      );
    else body.recordOps = recShape.ops;
    const recIngest =
      Array.isArray(body.recordOps) && body.recordOps.length
        ? ingestRecordOps(db, body.recordOps, true)
        : { fresh: [] as RecordOp[], skipped: [] as string[] };
    if (recIngest.fresh.length)
      triggerAgents(
        ctx.id,
        db,
        serverDeviceId,
        recIngest.fresh,
        allowPrivate(),
        leaseTenantDb,
      ); // @mention / assignment -> agent run

    // A2 + A4: what the server refused to ingest — shape-rejected entries (with actionable
    // reasons in `detail`), authorization-dropped entries, and (defensively) ops that
    // could not be applied at ingest. The counts keep A2's semantics; `ops_ids` /
    // `record_ops_ids` carry the exact ids so the client marks ONLY the accepted entries
    // synced — a rejection is never a silent loss of work.
    const acceptedOps = Array.isArray(body.ops) ? body.ops : [];
    const acceptedRecs = Array.isArray(body.recordOps) ? body.recordOps : [];
    // Every id the client pushed that the server did NOT ingest: scope denials (all of
    // them), shape rejections, authorization drops, and ops that failed to apply. The
    // client marks only the complement (the accepted ids) synced.
    const acceptedOpIdSet = new Set(acceptedOps.map((o) => o.id));
    for (const op of pushedOpsRaw) {
      const stored = db.get<{
        item_id: string;
        device_id: string;
        fields: string;
      }>("SELECT item_id, device_id, fields FROM ops WHERE id = ?", [op.id]);
      if (
        !conflictingOps.has(op.id) &&
        stored &&
        stored.item_id === op.item_id &&
        stored.device_id === op.device_id
      ) {
        const fields = JSON.parse(stored.fields);
        if (!("owner_id" in (op.fields ?? {})) && fields.owner_id === userId)
          delete fields.owner_id;
        if (isDeepStrictEqual(fields, op.fields ?? {}))
          acceptedOpIdSet.add(op.id);
      }
    }
    // A skipped op (passed shape but failed to apply) is still in acceptedOps, so add its
    // ids explicitly: it was pushed but is not actually ingested.
    const rejectedOpIds = [
      ...new Set([
        ...pushedOpsRaw
          .map((o) => o.id)
          .filter((x): x is string => typeof x === "string")
          .filter((id) => !acceptedOpIdSet.has(id)),
        ...opIngest.skipped,
      ]),
    ];
    const acceptedRecIdSet = new Set(
      acceptedRecs
        .filter((o) => {
          const stored = db.get<{
            entity: string;
            row_id: string;
            device_id: string;
            data: string;
          }>(
            "SELECT entity, row_id, device_id, data FROM record_ops WHERE id = ?",
            [o.id],
          );
          return (
            stored &&
            stored.entity === o.entity &&
            stored.row_id === o.row_id &&
            stored.device_id === o.device_id &&
            isDeepStrictEqual(JSON.parse(stored.data), o.data)
          );
        })
        .map((o) => o.id),
    );
    const rejectedRecordOpIds = [
      ...new Set([
        ...pushedRecRaw
          .map((o) => o.id)
          .filter((x): x is string => typeof x === "string")
          .filter((id) => !acceptedRecIdSet.has(id)),
        ...recIngest.skipped,
      ]),
    ];
    const acknowledged = {
      ops: [...acceptedOpIdSet].filter((id) => !opIngest.skipped.includes(id)),
      recordOps: [...acceptedRecIdSet].filter(
        (id) => !recIngest.skipped.includes(id),
      ),
    };
    const rejected = {
      ops: rejectedOpIds.length,
      recordOps: rejectedRecordOpIds.length,
      ops_ids: rejectedOpIds,
      record_ops_ids: rejectedRecordOpIds,
      detail: [...opShape.rejected, ...recShape.rejected].slice(
        0,
        REJECTED_DETAIL_CAP,
      ),
    };

    // Prune superseded note-only ops (see compactNoteOps' safety argument). Runs
    // BEFORE building the outgoing scan so a just-pruned loser is never sent, and
    // AFTER ingest so a client's freshly-pushed note edit is considered. Server ops
    // are all durable at the hub, so no syncedOnly guard — every eligible loser goes.
    // Deletions don't renumber surviving rowids, so this client's (and every peer's,
    // federation included) `since`/push cursor stays monotonic and still returns the
    // retained winner. Gated on the push actually carrying a `note` field: new
    // supersession can only arise from a freshly-ingested note op, so idle sync polls
    // (the common case) skip the full op-log scan entirely.
    const pushedNoteItemIds = [
      ...new Set(
        pushedOps
          .filter((o) => o.fields && "note" in o.fields)
          .map((o) => o.item_id),
      ),
    ];
    if (pushedNoteItemIds.length)
      compactNoteOps(db, { itemIds: pushedNoteItemIds });
    // Same guard model as notes: prune superseded setting blobs when this push
    // carried a setting op (settings rewrite often and bloat record_ops).
    const pushedSettings = Array.isArray(body.recordOps)
      ? body.recordOps.some((o) => o.entity === "setting")
      : false;
    if (pushedSettings) compactSettingRecordOps(db);

    if (!mayPull)
      return c.json({
        ops: [],
        recordOps: [],
        users: [],
        cursor: since,
        rcursor: rsince,
        syncEpoch: getSyncEpoch(db),
        truncated: false,
        rejected,
        acknowledged,
      });
    const users: NonNullable<ReturnType<typeof getUser>>[] = [];
    let rosterCursor = body.rosterCursor ?? 0;
    const roster = db.all<{ seq: number; id: string }>(
      "SELECT rowid AS seq, id FROM users WHERE deleted = 0 AND rowid > ? ORDER BY rowid LIMIT 129",
      [rosterCursor],
    );
    let rosterBytes = 0;
    for (const row of roster.slice(0, 128)) {
      const user = getUser(db, row.id);
      if (!user) {
        rosterCursor = row.seq;
        continue;
      }
      const size = Buffer.byteLength(JSON.stringify(user)) + 1;
      if (rosterBytes + size > SYNC_MAX_RESPONSE_BYTES / 4) break;
      users.push(user);
      rosterBytes += size;
      rosterCursor = row.seq;
    }
    const rosterMore = roster.some((row) => row.seq > rosterCursor);
    const envelope = {
      users,
      rosterCursor: rosterMore ? rosterCursor : 0,
      rosterMore,
      reviewProgressSupported: true,
      syncEpoch: getSyncEpoch(db),
      rejected,
      acknowledged,
    };
    const available =
      SYNC_MAX_RESPONSE_BYTES -
      Buffer.byteLength(JSON.stringify(envelope)) -
      1024;
    if (available < 1024)
      return c.json(
        {
          error: "sync_response_too_large",
          detail: "Reduce the push batch size",
        },
        413,
      );
    try {
      const page = pullSyncPage(
        db,
        userId,
        since,
        rsince,
        body.need ?? [],
        body.backfill,
        {
          count: SYNC_MAX_RESPONSE_OPS,
          bytes: available,
          scan: SYNC_MAX_SCAN_ROWS,
          deadline: Date.now() + SYNC_PULL_BUDGET_MS,
        },
        body.reviewSince,
        body.linkSince,
      );
      return c.json({ ...page, ...envelope });
    } catch (error) {
      return c.json(
        {
          error: "sync_record_requires_repair",
          detail: error instanceof Error ? error.message : String(error),
        },
        413,
      );
    }
  });

  // ----- content-addressed blob storage ---------------------------------------

  const isHash = (h: string) => /^[a-f0-9]{64}$/.test(h);

  // A4: a stored blob file whose bytes do not hash to its name is DIVERGED (corruption /
  // operator error). It is never trusted: the read path quarantines it (renames it to
  // `<hash>.diverged-<ts>` so it is kept for forensics but can never be served) and the
  // read 404s; re-uploading the correct content repairs the reference. `true` when the
  // file at BLOBS_DIR/hash exists AND its sha256 equals hash.
  function storedBlobMatches(hash: string): boolean {
    const path = join(BLOBS_DIR, hash);
    if (!existsSync(path)) return false;
    return (
      createHash("sha256").update(readFileSync(path)).digest("hex") === hash
    );
  }

  // A4: move a diverged blob file aside under a timestamped name. Returns true if a file
  // was quarantined. Safe to call when the file is already gone (no-op).
  function quarantineDivergedBlob(hash: string): boolean {
    const path = join(BLOBS_DIR, hash);
    if (!existsSync(path)) return false;
    const quarantined = `${path}.diverged-${Date.now()}`;
    renameSync(path, quarantined);
    return true;
  }

  // A blob is content-addressed, so the hash alone grants no access — gate reads on
  // whether the caller can see an item that references it. Otherwise any signed-in
  // user could fetch any other user's attachment by hash. Bots/open see everything
  // (matches `canSee`); a blob no live attachment references is treated as absent.
  function canReadBlob(userId: string, hash: string): boolean {
    if (userId === "local" || isBot(userId)) return true;
    const rows = db.all<{
      item_id: string | null;
      parent_type: string;
      parent_id: string;
    }>(
      "SELECT item_id, parent_type, parent_id FROM attachments WHERE hash = ? AND deleted = 0",
      [hash],
    );
    const visible = visibleItemIds(db, userId);
    for (const r of rows) {
      // item_id is denormalized (migration 4); resolve it for older rows.
      const itemId =
        r.item_id ??
        (r.parent_type === "item"
          ? r.parent_id
          : db.get<{ item_id: string }>(
              "SELECT item_id FROM comments WHERE id = ?",
              [r.parent_id],
            )?.item_id);
      if (itemId && visible.has(itemId)) return true;
    }
    // Images embedded in a note body reference their blob only via Markdown
    // (`![alt](/api/blobs/{hash})`) — the Notes flow creates no attachments row.
    // The body itself syncs under item visibility, so gate the blob the same way:
    // readable when any live, visible item's note references it. LIKE is
    // case-insensitive for ASCII, matching notesZip's case-insensitive BLOB_REF.
    const noteRefs = db.all<{ id: string }>(
      "SELECT id FROM items WHERE deleted = 0 AND note LIKE '%/api/blobs/' || ? || '%'",
      [hash],
    );
    if (noteRefs.some((r) => visible.has(r.id))) return true;
    // Row thumbnails are ordinary blobs referenced only from `items.thumb` (JSON
    // {src,hash,w,h}) — no attachment row, no note-body mention. Without this they
    // would 404 for everyone but the device that generated them, and every other
    // client would fall back to downloading the full-size original. Same visibility
    // bar as the note body they were rendered from.
    const thumbRefs = db.all<{ id: string }>(
      "SELECT id FROM items WHERE deleted = 0 AND thumb LIKE '%' || ? || '%'",
      [hash],
    );
    return thumbRefs.some((r) => visible.has(r.id));
  }

  api.get("/blobs/:hash", async (c) => {
    const hash = c.req.param("hash");
    if (!isHash(hash)) return c.json({ error: "bad hash" }, 400);
    // 404 (not 403) on no-access so the response never confirms a blob exists.
    if (!canReadBlob(c.get("userId"), hash))
      return c.json({ error: "not found" }, 404);
    const path = join(BLOBS_DIR, hash);
    // Fetch-from-peer fallback (Phase 5): the blob is absent locally but the caller can
    // see a referencing item. If that hash belongs to a FEDERATED attachment (referenced
    // within an active inbound link's granted subtree — `fetchFederatedBlob` scopes to
    // exactly that), fetch it over the link, hash-verify (A4), cache, and serve. A
    // NON-federated missing blob has no such link, so `fetchFederatedBlob` returns null
    // and we fall through to the unchanged 404 — the local path is byte-for-byte the same.
    if (!existsSync(path)) {
      const fetched = await fetchFederatedBlob(
        db,
        deliverToPeer,
        blobStore,
        hash,
      );
      if (fetched) {
        return new Response(new Uint8Array(fetched), {
          headers: { "Content-Type": "application/octet-stream" },
        });
      }
      return c.json({ error: "not found" }, 404);
    }
    const buf = readFileSync(path);
    // A4: verify the stored bytes actually hash to the claimed name before serving. A
    // diverged (corrupt) file is NEVER served — it is quarantined and this read 404s;
    // the reconcile reports it and a re-upload of the correct content repairs the reference.
    if (createHash("sha256").update(buf).digest("hex") !== hash) {
      quarantineDivergedBlob(hash);
      return c.json({ error: "not found" }, 404);
    }
    return new Response(new Uint8Array(buf), {
      headers: { "Content-Type": "application/octet-stream" },
    });
  });

  api.on("HEAD", "/blobs/:hash", (c) => {
    const hash = c.req.param("hash");
    if (!isHash(hash)) return c.body(null, 400);
    if (!canReadBlob(c.get("userId"), hash)) return c.body(null, 404);
    return c.body(null, existsSync(join(BLOBS_DIR, hash)) ? 200 : 404);
  });

  api.post("/blobs/:hash", async (c) => {
    const hash = c.req.param("hash");
    if (!isHash(hash)) return c.json({ error: "bad hash" }, 400);
    // Reject oversized uploads up front (Content-Length) to avoid buffering a huge
    // body, then again after reading (a client can lie about the header) (A4).
    const declared = Number(c.req.header("content-length") ?? 0);
    if (declared && declared > MAX_BLOB_BYTES)
      return c.json({ error: "blob too large" }, 413);
    const path = join(BLOBS_DIR, hash);
    // A4: an existing file that is NOT diverged is a dedup no-op — don't buffer the body.
    // A file that IS diverged (bytes don't hash to the name) is replaced below, so a
    // re-upload of the correct content always lands and repairs the reference.
    if (storedBlobMatches(hash)) return c.json({ ok: true });

    const buf = Buffer.from(await c.req.arrayBuffer());
    if (buf.length > MAX_BLOB_BYTES)
      return c.json({ error: "blob too large" }, 413);
    // Content addressing is only sound if the bytes actually hash to the claimed
    // name — otherwise a client can poison a hash another client will later read.
    const actual = createHash("sha256").update(buf).digest("hex");
    if (actual !== hash)
      return c.json({ error: "content does not match hash" }, 400);
    // Per-workspace storage cap: reject a NEW blob that would push the workspace over
    // its quota. Content-addressed dedup means an already-stored (correct) hash never
    // gets here, so re-uploads don't count twice. 507 (not 413) so the client keeps it
    // pending and retries once space frees up / the admin raises the cap — 413 is
    // treated permanent. A diverged-file replacement is a repair (same reference), so it
    // is not gated on the quota.
    const isNew = !existsSync(path);
    if (isNew) {
      const quota = effectiveBlobQuota(
        ctx.id === "default" ? null : getTenantById(controlDb, ctx.id),
      );
      if (quota > 0) {
        const used = blobsDirBytes(BLOBS_DIR);
        if (used + buf.length > quota) {
          return c.json({ error: "workspace_storage_full", used, quota }, 507);
        }
      }
    }
    writeFileSync(path, buf);
    return c.json({ ok: true });
  });

  // A4 (A5-extended): admin reconcile of content-addressed blobs against EVERY
  // reference that points at them — note images, row thumbnails, and attachments
  // (blobReferenceInventory), not just attachments. For each live-referenced hash,
  // report whether its content is (a) MISSING (metadata synced, content never
  // uploaded) or (b) DIVERGED (stored bytes don't hash to the name). A problem is
  // NEVER a silent 404: for each affected item owner without a pending notice, drop a
  // `blob_content_missing` system notice carrying the recovery path (the device that
  // still holds the bytes re-uploads). Returns the two hash lists.
  api.post("/admin/blobs/reconcile", requireAdmin, (c) => {
    // A5: verify EVERY reference the workspace has — note images, thumbnails, and
    // attachments (blobReferenceInventory), not just attachments. Live refs only
    // (includeDeleted:false): a trashed reference is protected by the trash retention
    // window and is reconciled once its item is fully purged.
    const { refs } = blobReferenceInventory(db, { includeDeleted: false });
    const itemIdsByHash = new Map<string, Set<string>>();
    for (const r of refs) {
      const set = itemIdsByHash.get(r.hash) ?? new Set<string>();
      set.add(r.itemId);
      itemIdsByHash.set(r.hash, set);
    }
    const hashes = [...itemIdsByHash.keys()];
    const missing: string[] = [];
    const diverged: string[] = [];
    const problemOwners = new Map<string, string[]>(); // owner -> problem hashes
    const quarantinedNames = readdirSync(BLOBS_DIR, { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => d.name);
    for (const hash of hashes) {
      const path = join(BLOBS_DIR, hash);
      if (!existsSync(path)) {
        // No content file. A quarantined `<hash>.diverged-*` file is evidence the content
        // WAS stored but diverged (and was set aside on read) → report as diverged, not
        // missing. Otherwise it was never uploaded → missing (content-pending).
        if (quarantinedNames.some((n) => n.startsWith(`${hash}.diverged-`)))
          diverged.push(hash);
        else missing.push(hash);
      } else if (!storedBlobMatches(hash)) {
        diverged.push(hash);
      } else {
        continue; // healthy — referenced and verified
      }
      // Resolve the owners of the live items that reference this hash (all kinds).
      const owners = new Set<string>();
      for (const itemId of itemIdsByHash.get(hash) ?? []) {
        const owner = db.get<{ owner_id: string | null }>(
          "SELECT owner_id FROM items WHERE id = ?",
          [itemId],
        )?.owner_id;
        if (owner) owners.add(owner);
      }
      for (const owner of owners) {
        const list = problemOwners.get(owner) ?? [];
        list.push(hash);
        problemOwners.set(owner, list);
      }
    }
    // One `blob_content_missing` notice per owner (idempotent: skip if one is already
    // pending), so a repeated reconcile doesn't spam the owner.
    for (const [owner, ownerHashes] of problemOwners) {
      const already = db.get<{ x: number }>(
        `SELECT 1 AS x FROM system_notices WHERE user_id = ? AND kind = 'blob_content_missing' AND state = 'pending' LIMIT 1`,
        [owner],
      );
      if (already) continue;
      createSystemNotice(db, ctx.serverDeviceId, owner, {
        kind: "blob_content_missing",
        title: "Attachment content is missing or corrupted",
        body:
          `Some file you attached could not be served: ${ownerHashes.join(", ")}. ` +
          `The file's metadata is present but its content is ${diverged.length ? "corrupted or " : ""}not stored. ` +
          `Re-upload the file from a device that still has it (open the attachment and re-save it) to restore it.`,
        actions: [{ label: "Open attachments", url: "/tasks" }],
      });
    }
    return c.json({ missing, diverged });
  });

  // ----- integration REST API (token- or human-authed) -----------------------

  function isBot(userId: string): boolean {
    return userId !== "local" && !!getUser(db, userId)?.is_bot;
  }
  // Bots read everything; a human sees only what they can read (owned/ancestor or a share).
  // The shared module's canReadItem is the single source of truth for read visibility (it is
  // exactly equivalent to visibleItemIds.has for a human, and full access for local/bot).
  function canSee(userId: string, itemId: string): boolean {
    return canReadItem(db, sessionCredentialFor(userId), itemId);
  }
  function botAssigned(userId: string, itemId: string): boolean {
    return listAssigneesForItem(db, itemId).some((a) => a.user_id === userId);
  }
  function botMentioned(userId: string, itemId: string): boolean {
    return listComments(db, itemId).some((c) =>
      (c.mentions ?? []).includes(userId),
    );
  }

  api.get("/tasks", requireScope("tasks:read"), (c) => {
    const userId = c.get("userId");
    try {
      return c.json(
        taskPage(db, userId, userId === "local" || isBot(userId), {
          projectIds: c.get("tokenProjectIds"),
          perspective: c.req.query("perspective"),
          project: c.req.query("project"),
          status: c.req.query("status"),
          limit: parseLimitParam(c.req.query("limit")),
          offset: parsePageParam(
            c.req.query("offset"),
            Number.MAX_SAFE_INTEGER,
          ),
        }),
      );
    } catch (error) {
      return c.json(
        { error: "task_response_too_large", detail: String(error) },
        413,
      );
    }
  });

  api.post("/tasks", requireScope("inbox:write"), async (c) => {
    const userId = c.get("userId");
    const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    if (!b.title || typeof b.title !== "string")
      return c.json({ error: "title required" }, 400);
    const createFields = {
      title: b.title,
      note: b.note ?? null,
      parent_id: b.project_id ?? null,
      due_date: b.due_date ?? null,
      flagged: b.flagged ?? false,
      priority: b.priority ?? 0,
      metadata: b.metadata ?? null,
    };
    const shape = filterOpsByShape([
      {
        id: "rest",
        item_id: "new",
        ts: Date.now(),
        device_id: "rest",
        fields: createFields as ItemPatch,
      },
    ]);
    if (shape.rejected.length)
      return c.json({ error: "invalid_fields", detail: shape.rejected }, 400);
    if (
      checkDestination(db, sessionCredentialFor(userId), {
        itemId: "new",
        type: "task",
        parentId: createFields.parent_id as string | null,
      }) !== "ok"
    )
      return c.json({ error: "invalid_destination" }, 403);
    const item = createItem(db, serverDeviceId, {
      title: b.title,
      note: (b.note as string) ?? null,
      parentId: (b.project_id as string) ?? null,
      ownerId: userId === "local" ? null : userId,
      dueDate: (b.due_date as string) ?? null,
      flagged: !!b.flagged,
      priority: typeof b.priority === "number" ? b.priority : 0,
      metadata:
        "metadata" in b
          ? ((b.metadata as string | Record<string, unknown> | null) ?? null)
          : undefined,
    });
    return c.json(item, 201);
  });

  api.get("/tasks/:id", requireScope("tasks:read"), (c) => {
    const item = getItem(db, c.req.param("id"));
    if (!item || item.deleted || !canSee(c.get("userId"), item.id)) {
      return c.json({ error: "not found" }, 404);
    }
    // ?include=comments,subtasks,assignees,attachments (or `all`) embeds context so
    // one read gives an agent the whole picture. Without it the shape is unchanged.
    const inc = new Set((c.req.query("include") ?? "").split(",").map((s) => s.trim()));
    const all = inc.has("all");
    const userId = c.get("userId");
    const extra: Record<string, unknown> = {};
    if (all || inc.has("comments"))
      extra.comments = listComments(db, item.id).map(commentView);
    if (all || inc.has("subtasks"))
      extra.subtasks = getChildren(db, item.id)
        .filter((ch) => !ch.deleted && canSee(userId, ch.id))
        .map((ch) => ({ id: ch.id, title: ch.title, status: ch.status, due_date: ch.due_date }));
    if (all || inc.has("assignees"))
      extra.assignees = listAssigneesForItem(db, item.id).map((a) => commentAuthor(a.user_id)).filter(Boolean);
    if (all || inc.has("attachments"))
      extra.attachments = listAttachmentsFor(db, "item", item.id);
    return c.json({ ...item, ...extra });
  });

  api.patch("/tasks/:id", requireScope("tasks:write"), async (c) => {
    const id = c.req.param("id");
    const userId = c.get("userId");
    const item = getItem(db, id);
    if (!item || item.deleted || !canSee(userId, id))
      return c.json({ error: "not found" }, 404);
    if (userId !== "local" && !hasWriteAccess(db, id, userId)) {
      return c.json({ error: "forbidden" }, 403);
    }
    const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const patch: ItemPatch = {};
    const fields = [
      "title",
      "note",
      "status",
      "due_date",
      "defer_date",
      "flagged",
      "priority",
      "parent_id",
      "geo",
      "color",
      "recurrence",
      "review_interval",
      "metadata",
    ] as const;
    for (const k of fields)
      if (k in b) (patch as Record<string, unknown>)[k] = b[k];
    const shape = filterOpsByShape([
      {
        id: "rest",
        item_id: id,
        ts: Date.now(),
        device_id: "rest",
        fields: patch,
      },
    ]);
    if (shape.rejected.length)
      return c.json({ error: "invalid_fields", detail: shape.rejected }, 400);
    if (
      "parent_id" in patch &&
      checkDestination(db, sessionCredentialFor(userId), {
        itemId: id,
        type: item.type,
        parentId: patch.parent_id ?? null,
      }) !== "ok"
    )
      return c.json({ error: "invalid_destination" }, 403);
    if ("metadata" in patch) {
      const m = patch.metadata as unknown;
      if (m != null && typeof m === "object") {
        (patch as Record<string, unknown>).metadata = JSON.stringify(m);
      } else if (m === "") {
        patch.metadata = null;
      }
    }
    // A raw status patch must keep completed_at in step (mirrors setCompleted) —
    // completed-item age logic (e.g. the purge feature) relies on the stamp.
    if (typeof patch.status === "string" && patch.status !== item.status) {
      patch.completed_at =
        patch.status === "done" ? new Date().toISOString() : null;
    }
    updateItem(db, serverDeviceId, id, patch);
    return c.json(getItem(db, id));
  });

  api.post("/tasks/:id/complete", requireScope("tasks:write"), (c) => {
    const id = c.req.param("id");
    const userId = c.get("userId");
    const item = getItem(db, id);
    if (!item || item.deleted || !canSee(userId, id))
      return c.json({ error: "not found" }, 404);
    // Bots may complete only tasks assigned to them; humans need write access.
    const mayComplete =
      userId === "local" ||
      (isBot(userId)
        ? botAssigned(userId, id)
        : hasWriteAccess(db, id, userId));
    if (!mayComplete) return c.json({ error: "forbidden" }, 403);
    setCompleted(db, serverDeviceId, id, c.req.query("done") !== "false");
    return c.json(getItem(db, id));
  });

  // ----- comments: the human ⇄ agent conversation channel ---------------------

  type CommentAuthor = { id: string; username: string; display_name: string | null; is_bot: boolean };
  function commentAuthor(id: string | null): CommentAuthor | null {
    const u = id ? getUser(db, id) : undefined;
    return u ? { id: u.id, username: u.username, display_name: u.display_name, is_bot: !!u.is_bot } : null;
  }
  /** API shape of a comment: author and mentions resolved to people, plus files. */
  function commentView(cm: Comment) {
    const attachments = listAttachmentsFor(db, "comment", cm.id);
    return {
      id: cm.id,
      item_id: cm.item_id,
      author: commentAuthor(cm.author_id),
      body: cm.body,
      mentions: (cm.mentions ?? []).map(commentAuthor).filter(Boolean),
      created_at: cm.created_at,
      updated_at: cm.updated_at,
      ...(attachments.length ? { attachments } : {}),
    };
  }
  /** `@username` in the body (same rule as the web composer) plus explicit
   *  `mentions` given as usernames or user ids → user ids. */
  const MENTION_RE = /@([a-zA-Z0-9_.-]+)/g;
  function resolveMentionIds(body: string, explicit: unknown): string[] {
    const names = new Set([...body.matchAll(MENTION_RE)].map((m) => m[1]!.toLowerCase()));
    const extra = Array.isArray(explicit) ? explicit.filter((x): x is string => typeof x === "string") : [];
    for (const x of extra) names.add(x.toLowerCase());
    return listUsers(db)
      .filter((u) => names.has(u.username.toLowerCase()) || extra.includes(u.id))
      .map((u) => u.id);
  }
  /** A bot may only talk where it's assigned or @mentioned. */
  function botMayTalk(userId: string, itemId: string): boolean {
    return !isBot(userId) || botAssigned(userId, itemId) || botMentioned(userId, itemId);
  }
  function parseSince(raw: string | undefined): string | null | false {
    if (!raw) return null;
    const t = Date.parse(raw);
    return Number.isFinite(t) ? new Date(t).toISOString() : false;
  }
  /** What the API-side comment write must do that a synced one gets from /sync:
   *  run @mentioned / assigned bot agents, and push the humans it @mentions. */
  function afterRestComment(cm: Comment): void {
    triggerAgents(ctx.id, db, serverDeviceId, [{ entity: "comment", data: cm }], allowPrivate(), leaseTenantDb);
    const item = getItem(db, cm.item_id);
    const who = commentAuthor(cm.author_id);
    for (const uid of cm.mentions ?? []) {
      if (uid === cm.author_id || getUser(db, uid)?.is_bot || !canSee(uid, cm.item_id)) continue;
      void sendToUser(db, uid, {
        title: `${who?.display_name || who?.username || "Someone"} on “${item?.title ?? "a task"}”`,
        body: cm.body.length > 180 ? cm.body.slice(0, 179) + "…" : cm.body,
        url: "/all",
        tag: `comment-${cm.item_id}`,
      }).catch((e) => console.error("[carbon] mention push failed:", e));
    }
  }

  // Read a task's comment thread (oldest first). `?since=<ISO>` returns only newer ones.
  api.get("/tasks/:id/comments", requireScope("tasks:read"), (c) => {
    const id = c.req.param("id");
    const item = getItem(db, id);
    if (!item || item.deleted || !canSee(c.get("userId"), id))
      return c.json({ error: "not found" }, 404);
    const since = parseSince(c.req.query("since"));
    if (since === false) return c.json({ error: "since must be an ISO date" }, 400);
    const comments = listComments(db, id).filter((cm) => !since || cm.created_at > since);
    return c.json({ task_id: id, comments: comments.map(commentView) });
  });

  // Post a comment as the authenticated user (lets agentic frameworks reply).
  // `@username` in the body (or `mentions: [username|id]`) notifies those people
  // and runs any agent bots among them.
  api.post("/tasks/:id/comments", requireScope("tasks:write"), async (c) => {
    const id = c.req.param("id");
    const userId = c.get("userId");
    const item = getItem(db, id);
    if (!item || item.deleted || !canSee(userId, id))
      return c.json({ error: "not found" }, 404);
    if (!botMayTalk(userId, id))
      return c.json({ error: "agent not assigned or mentioned on this task" }, 403);
    const b = (await c.req.json().catch(() => ({}))) as { body?: unknown; mentions?: unknown };
    if (typeof b.body !== "string" || !b.body.trim())
      return c.json({ error: "body required" }, 400);
    if (b.body.length > 20_000) return c.json({ error: "body too long" }, 413);
    const comment = addComment(db, serverDeviceId, {
      itemId: id,
      authorId: userId === "local" ? null : userId,
      body: b.body,
      mentions: resolveMentionIds(b.body, b.mentions),
    });
    afterRestComment(comment);
    return c.json(commentView(comment), 201);
  });

  // Edit / delete your own comment.
  function ownComment(c: { get(k: "userId"): string; req: { param(k: string): string } }) {
    const cm = getComment(db, c.req.param("cid"));
    if (!cm || cm.deleted || cm.item_id !== c.req.param("id") || !canSee(c.get("userId"), cm.item_id))
      return { error: "not found", status: 404 as const };
    const uid = c.get("userId");
    if (cm.author_id !== (uid === "local" ? null : uid))
      return { error: "only the author can change a comment", status: 403 as const };
    return { cm };
  }
  api.patch("/tasks/:id/comments/:cid", requireScope("tasks:write"), async (c) => {
    const own = ownComment(c);
    if (!own.cm) return c.json({ error: own.error }, own.status);
    const b = (await c.req.json().catch(() => ({}))) as { body?: unknown; mentions?: unknown };
    if (typeof b.body !== "string" || !b.body.trim())
      return c.json({ error: "body required" }, 400);
    if (b.body.length > 20_000) return c.json({ error: "body too long" }, 413);
    const before = new Set(own.cm.mentions ?? []);
    const updated = updateComment(db, serverDeviceId, own.cm.id, {
      body: b.body,
      mentions: resolveMentionIds(b.body, b.mentions),
    })!;
    // Only people newly @mentioned by the edit are notified.
    const added = (updated.mentions ?? []).filter((m) => !before.has(m));
    if (added.length) afterRestComment({ ...updated, mentions: added });
    return c.json(commentView(updated));
  });
  api.delete("/tasks/:id/comments/:cid", requireScope("tasks:write"), (c) => {
    const own = ownComment(c);
    if (!own.cm) return c.json({ error: own.error }, own.status);
    deleteComment(db, serverDeviceId, own.cm.id);
    return c.json({ ok: true });
  });

  // Comment activity across every task the caller can see, newest last — the
  // polling primitive for agents ("what did people say to me since <cursor>?").
  //   ?since=<ISO>   only comments created after this (pass back `cursor`)
  //   ?for=me        only comments that @mention me, or are on tasks assigned to /
  //                  owned by me; my own comments are always left out with for=me
  //   ?limit=        default 100, max 500
  api.get("/comments", requireScope("tasks:read"), (c) => {
    const userId = c.get("userId");
    const since = parseSince(c.req.query("since"));
    if (since === false) return c.json({ error: "since must be an ISO date" }, 400);
    const forMe = c.req.query("for") === "me";
    const limit = Math.min(500, Math.max(1, Number(c.req.query("limit")) || 100));
    const roots = c.get("tokenProjectIds");
    const me = userId === "local" ? null : userId;
    const rows = db.all<{ id: string }>(
      `SELECT c.id FROM comments c JOIN items i ON i.id = c.item_id
       WHERE c.deleted = 0 AND i.deleted = 0 AND c.created_at > ?
       ORDER BY c.created_at LIMIT 5000`,
      [since ?? ""],
    );
    const out: ReturnType<typeof commentView>[] = [];
    let hasMore = false;
    for (const { id } of rows) {
      const cm = getComment(db, id)!;
      if (!canSee(userId, cm.item_id) || !withinKeyProjects(db, roots, cm.item_id)) continue;
      if (forMe) {
        if (cm.author_id === me) continue;
        const item = getItem(db, cm.item_id);
        const relevant =
          (me != null && (cm.mentions ?? []).includes(me)) ||
          (me != null && botAssigned(me, cm.item_id)) ||
          (item?.owner_id ?? null) === me;
        if (!relevant) continue;
      }
      if (out.length === limit) { hasMore = true; break; }
      out.push(commentView(cm));
    }
    const tasks: Record<string, { id: string; title: string; status: string }> = {};
    for (const cm of out) {
      const it = getItem(db, cm.item_id);
      if (it) tasks[it.id] = { id: it.id, title: it.title, status: it.status };
    }
    return c.json({
      me: commentAuthor(me) ?? { id: userId, username: c.get("username"), display_name: null, is_bot: false },
      comments: out.map((cm) => ({ ...cm, task: tasks[cm.item_id] ?? null })),
      cursor: out.length ? out[out.length - 1]!.created_at : (since ?? null),
      has_more: hasMore || rows.length === 5000,
    });
  });

  // Attach a file to a task (upload the blob to /api/blobs/:hash first).
  api.post("/tasks/:id/attachments", requireScope("tasks:write"), async (c) => {
    const id = c.req.param("id");
    const userId = c.get("userId");
    const item = getItem(db, id);
    if (!item || item.deleted || !canSee(userId, id))
      return c.json({ error: "not found" }, 404);
    if (
      isBot(userId) &&
      !botAssigned(userId, id) &&
      !botMentioned(userId, id)
    ) {
      return c.json(
        { error: "agent not assigned or mentioned on this task" },
        403,
      );
    }
    if (
      userId !== "local" &&
      !isBot(userId) &&
      !hasWriteAccess(db, id, userId)
    ) {
      return c.json({ error: "forbidden" }, 403);
    }
    const b = (await c.req.json().catch(() => ({}))) as {
      filename?: string;
      mimeType?: string;
      size?: number;
      hash?: string;
    };
    if (!b.filename || !b.hash)
      return c.json({ error: "filename and hash required" }, 400);
    const att = addAttachment(db, serverDeviceId, {
      parentType: "item",
      parentId: id,
      itemId: id,
      filename: b.filename,
      mimeType: b.mimeType ?? null,
      size: b.size ?? 0,
      hash: b.hash,
      createdBy: userId === "local" ? null : userId,
    });
    return c.json(att, 201);
  });

  // ----- natural-language agent API (/api/agent/*) ----------------------------
  // Granular, context-small primitives a tiny LLM (via an external client) composes for NL task
  // management. Mounts on the same `api` router, inheriting its auth middleware.
  const agentApiDeps = buildAgentApiDeps(db, serverDeviceId, {
    multiTenant: !!BASE_DOMAIN,
    allowPrivate: allowPrivate(),
  });
  registerAgentApi(api, agentApiDeps);

  // In-app NL commands (Stage 2): the Add box posts here when the first word matches a
  // configured keyword. Runs as the user, so created items are owned by and visible to them.
  api.get("/agent/config", requireScope("tasks:read"), (c) => {
    const nl = getNlSettings(db);
    return c.json({ enabled: nl.enabled, keywords: nl.keywords });
  });

  api.post("/agent/command", requireScope("inbox:write"), async (c) => {
    const userId = c.get("userId");
    // Each command drives up to MAX_ITERS billable LLM round-trips, so cap how many a
    // single user/token can fire per hour — a leaked token can't run up unbounded cost.
    if (!hitAllowed(nlCommandHits, userId, NL_COMMAND_PER_USER_HOUR)) {
      return c.json({ error: "too many commands, try later" }, 429);
    }
    const b = (await c.req.json().catch(() => ({}))) as {
      text?: string;
      timezone?: string;
      currentProjectId?: string | null;
      // Confirmation flow for parked share/assign: `confirm` echoes back a previous response's
      // `pending` verbatim, `skip` the mutations that first turn already applied (so the re-run
      // doesn't duplicate them). Both are shape-validated; the loop still only executes a
      // confirmed action on exact deep-equal match.
      confirm?: Array<{ tool?: string; args?: Record<string, unknown> }>;
      skip?: Array<{ name?: string; args?: Record<string, unknown> }>;
    };
    const text = (b.text ?? "").trim();
    if (!text) return c.json({ error: "text required" }, 400);
    const confirm = Array.isArray(b.confirm)
      ? b.confirm.filter(
          (
            x,
          ): x is { tool: "share" | "assign"; args: Record<string, unknown> } =>
            !!x &&
            typeof x === "object" &&
            (x.tool === "share" || x.tool === "assign") &&
            !!x.args &&
            typeof x.args === "object" &&
            !Array.isArray(x.args),
        )
      : undefined;
    const skip = Array.isArray(b.skip)
      ? b.skip.filter(
          (x): x is { name: string; args: Record<string, unknown> } =>
            !!x &&
            typeof x === "object" &&
            typeof x.name === "string" &&
            MUTATING_TOOLS.has(x.name) &&
            !!x.args &&
            typeof x.args === "object" &&
            !Array.isArray(x.args),
        )
      : undefined;
    if (b.timezone) setUserTimezone(db, userId, b.timezone);
    const nl = getNlSettings(db);
    const agent =
      nl.enabled && nl.agentId
        ? resolveNlAgent(db, nl.agentId, hostAvailable())
        : undefined;
    if (!agent || !agent.enabled || agent.kind === "webhook") {
      return c.json({ error: "nl_not_configured" }, 503);
    }
    if (isHostAgent(agent)) {
      const cfg = getHostLmConfig();
      const rl = cfg ? checkHostRateLimit(ctx.id, cfg) : { ok: false };
      if (!rl.ok)
        return c.json({
          reply: rl.message ?? "Try again later.",
          executed: [],
          usage: { input: 0, output: 0 },
        });
    }
    // The host operator's own endpoint is trusted regardless of this workspace's SSRF flag.
    const allowPrivateForCall = isHostAgent(agent) ? true : allowPrivate();
    try {
      const r = await runAgentCommand(
        agentApiDeps,
        agent,
        userId,
        text,
        allowPrivateForCall,
        {
          now: new Date(),
          timezone: b.timezone ?? getUserTimezone(db, userId),
          currentProjectId: b.currentProjectId ?? null,
          ...(confirm ? { confirmed: confirm } : {}),
          ...(skip ? { alreadySucceeded: skip } : {}),
        },
      );
      return c.json(r);
    } catch (e) {
      // Log the detail server-side; don't return it — provider exception messages can
      // carry upstream URLs / error bodies that the API caller shouldn't see.
      console.error("[carbon] nl command failed:", e);
      return c.json({ error: "command_failed" }, 502);
    }
  });

  // NL → advanced filter: the filter builder posts a description, the configured agent
  // returns a FilterExpr tree (validated client-side before it's applied). Reuses the
  // same per-user hourly cap as commands.
  api.post("/agent/filter", requireScope("tasks:read"), async (c) => {
    const userId = c.get("userId");
    if (!hitAllowed(nlCommandHits, userId, NL_COMMAND_PER_USER_HOUR)) {
      return c.json({ error: "too many requests, try later" }, 429);
    }
    const b = (await c.req.json().catch(() => ({}))) as {
      text?: string;
      timezone?: string;
    };
    const text = (b.text ?? "").trim();
    if (!text) return c.json({ error: "text required" }, 400);
    if (b.timezone) setUserTimezone(db, userId, b.timezone);
    const nl = getNlSettings(db);
    const agent =
      nl.enabled && nl.agentId ? getAgent(db, nl.agentId) : undefined;
    if (!agent || !agent.enabled || agent.kind === "webhook") {
      return c.json({ error: "nl_not_configured" }, 503);
    }
    try {
      const r = await runFilterCommand(
        agentApiDeps,
        agent,
        userId,
        text,
        allowPrivate(),
        new Date(),
        b.timezone ?? getUserTimezone(db, userId),
      );
      return c.json({ expr: r.expr });
    } catch (e) {
      console.error("[carbon] nl filter failed:", e);
      return c.json({ error: "filter_failed" }, 502);
    }
  });

  // Recipe tidy-up: a note's Markdown in, a normalised rewrite out. Read-only (the client
  // applies the result, the server writes nothing), so tasks:read is enough. Shares the NL
  // command cap, and — unlike /agent/filter — may run on the host model, since nothing the
  // model returns is parsed or executed.
  api.post("/agent/recipe/optimise", requireScope("tasks:read"), async (c) => {
    const userId = c.get("userId");
    if (!hitAllowed(nlCommandHits, userId, NL_COMMAND_PER_USER_HOUR)) {
      return c.json({ error: "too many requests, try later" }, 429);
    }
    const b = (await c.req.json().catch(() => ({}))) as {
      body?: string;
      convention?: string;
    };
    const text = (b.body ?? "").trim();
    if (!text) return c.json({ error: "text required" }, 400);
    // A whole recipe is a few KB at most; cap it rather than forward an unbounded prompt.
    if (text.length > RECIPE_MAX_CHARS)
      return c.json({ error: "too long" }, 413);
    const convention: MeasureConvention =
      b.convention === "us" ||
      b.convention === "metric" ||
      b.convention === "au"
        ? b.convention
        : "au";
    const nl = getNlSettings(db);
    const agent =
      nl.enabled && nl.agentId
        ? resolveNlAgent(db, nl.agentId, hostAvailable())
        : undefined;
    if (!agent || !agent.enabled || agent.kind === "webhook") {
      return c.json({ error: "nl_not_configured" }, 503);
    }
    if (isHostAgent(agent)) {
      const cfg = getHostLmConfig();
      const rl = cfg ? checkHostRateLimit(ctx.id, cfg) : { ok: false };
      if (!rl.ok)
        return c.json({ error: rl.message ?? "Try again later." }, 429);
    }
    // The host operator's own endpoint is trusted regardless of this workspace's SSRF flag.
    const allowPrivateForCall = isHostAgent(agent) ? true : allowPrivate();
    try {
      const r = await runRecipeOptimise(
        agentApiDeps,
        agent,
        userId,
        text,
        allowPrivateForCall,
        convention,
      );
      // An empty completion (truncation, refusal, a model that only emitted reasoning) would
      // wipe the user's note if the client applied it — fail instead.
      if (!r.text.trim()) return c.json({ error: "optimise_failed" }, 502);
      return c.json({ text: r.text, usage: r.usage });
    } catch (e) {
      console.error("[carbon] recipe optimise failed:", e);
      // Distinguish "we hung up on a model that was still working" from "the provider
      // errored" — they need different fixes (raise the budget / a shorter recipe, vs
      // check the agent), and a bare 502 sent the user looking in the wrong place.
      if (isTimeoutError(e)) return c.json({ error: "optimise_timeout" }, 504);
      return c.json({ error: "optimise_failed" }, 502);
    }
  });

  // ----- Telegram linking (per-user) ------------------------------------------
  // The bot is per-server; these let the signed-in user connect their *own* chat. The pairing
  // code lives in the control DB keyed by (tenant, user); the user sends it to the bot. Open
  // mode links the synthetic 'local' user. The tenant subdomain is null for self-host ('default').
  const tgSubdomain = (): string | null =>
    ctx.id === "default" ? null : ctx.subdomain;

  api.get("/telegram", requireScope("tasks:read"), (c) => {
    const link = getTelegramLinkForUser(controlDb, ctx.id, c.get("userId"));
    return c.json({
      enabled: !!TELEGRAM_BOT_TOKEN,
      botUsername: telegramBot?.botUsername ?? TELEGRAM_BOT_USERNAME ?? null,
      link: link ? { username: link.username } : null,
    });
  });

  api.post("/telegram/code", requireScope("tasks:read"), async (c) => {
    if (!TELEGRAM_BOT_TOKEN)
      return c.json({ error: "telegram_not_configured" }, 503);
    const userId = c.get("userId");
    const b = (await c.req.json().catch(() => ({}))) as { timezone?: string };
    // Piggyback the browser's zone here — it's the one browser round-trip every Telegram
    // user makes, so the bot can resolve "tomorrow night" without needing a separate setting.
    if (b.timezone) setUserTimezone(db, userId, b.timezone);
    const { code, expiresAt } = createTelegramCode(controlDb, {
      tenantId: ctx.id,
      subdomain: tgSubdomain(),
      userId,
    });
    return c.json({
      code,
      expiresAt,
      botUsername: telegramBot?.botUsername ?? TELEGRAM_BOT_USERNAME ?? null,
    });
  });

  api.delete("/telegram", requireScope("tasks:read"), (c) => {
    const removed = unlinkTelegramUser(controlDb, ctx.id, c.get("userId"));
    return c.json({ ok: true, removed });
  });

  // ----- system notices (the reusable "Carbon task" primitive) ----------------
  // Human-user routes: acting on a notice is session-authed to the addressed user
  // only. An API token must never act on someone's notice (a leaked task body
  // can't be actioned by a third party), so both routes reject token auth — the
  // same human-session-only posture as requireAdmin.
  const requireSession: MiddlewareHandler<Env> = async (c, next) => {
    if (c.get("authMethod") === "token")
      return c.json({ error: "forbidden" }, 403);
    return next();
  };

  api.get("/notices", requireSession, (c) => {
    const userId = c.get("userId");
    return c.json({ notices: listOpenNotices(db, userId) });
  });

  api.post("/notices/:id/act", requireSession, async (c) => {
    const userId = c.get("userId");
    const notice = getNotice(db, c.req.param("id"));
    if (!notice) return c.json({ error: "not found" }, 404);
    // Gate 3 posture: only the addressed user may act on their own notice.
    if (notice.user_id !== userId) return c.json({ error: "forbidden" }, 403);
    const b = (await c.req.json().catch(() => ({}))) as { action?: string };
    const action = b.action ?? "dismiss";
    const resolved = await actOnNotice(db, serverDeviceId, notice, action);
    return c.json({ notice: resolved });
  });

  // ----- federation: the Settings → Federation panel's REST surface -----------
  // Thin session/admin-authed config routes over the federation storage helpers
  // (the secret-authed offer/inbound/sync routes live in the `fedApi` sub-app below).
  registerFederationConfigRoutes(api, {
    db,
    resolveMode: () =>
      resolveFederationMode(
        ctx.id === "default" ? null : getTenantById(controlDb, ctx.id),
      ),
    sessionAuth: requireSession,
    adminAuth: requireAdmin,
    // Supplied so revoking an outbound (owner) link sends a final retract-all to the
    // grantee before tearing the link down (the grantee drops the whole shared subtree).
    deliverToPeer,
    // Our identity for the mutual-whitelist check (how a peer stores US on its list).
    myLabel: ctx.subdomain || "default",
    myBaseUrl:
      BASE_DOMAIN && ctx.subdomain
        ? `${ctx.subdomain}.${BASE_DOMAIN}`
        : undefined,
    // Same-host peer access for the directory route's mutual-whitelist gate, resolved
    // in-process via the registry (no network hop). `registry` is referenced lazily —
    // this closure only runs at request time, well after module init.
    sameHostPeer: (peerSubdomain) => makeSameHostPeer(peerSubdomain),
  });

  // Personal keys: members manage their own; admins can disable member creation.
  function membersCanCreateKeys() {
    return db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'member_api_keys'")?.value !== "disabled";
  }

  function validScopes(value: unknown): value is string[] {
    return Array.isArray(value) && value.length > 0 && value.every(scope => SCOPES.includes(scope));
  }

  function validProjects(uid: string, value: unknown): value is string[] | null {
    return value === null || (Array.isArray(value) && value.length > 0 && value.length <= 100 &&
      value.every(id => {
        if (typeof id !== "string") return false;
        const project = getItem(db, id);
        return project?.type === "project" && !project.deleted && canSee(uid, id);
      }));
  }

  api.get("/keys", requireHumanSession, (c) => c.json({
    tokens: listTokens(db, c.get("userId")),
    membersAllowed: membersCanCreateKeys(),
  }));
  api.put("/admin/key-policy", requireAdmin, async (c) => {
    const body = await c.req.json().catch(() => ({}));
    if (!body || typeof body.membersAllowed !== "boolean") return c.json({ error: "membersAllowed must be boolean" }, 400);
    db.run("INSERT INTO meta (key, value) VALUES ('member_api_keys', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [body.membersAllowed ? "enabled" : "disabled"]);
    return c.json({ ok: true });
  });
  api.post("/keys", requireHumanSession, async (c) => {
    const uid = c.get("userId");
    if (c.get("role") !== "admin" && !membersCanCreateKeys())
      return c.json({ error: "Member API key creation is disabled by the administrator." }, 403);
    const b = await c.req.json().catch(() => ({}));
    if (!b || typeof b !== "object" || Array.isArray(b)) return c.json({ error: "Invalid key request" }, 400);
    if (typeof b.name !== "string" || !b.name.trim() || b.name.length > 100 ||
        !validScopes(b.scopes))
      return c.json({ error: "Invalid key name or scopes" }, 400);
    if (b.expiresAt != null && (typeof b.expiresAt !== "string" || !(Date.parse(b.expiresAt) > Date.now())))
      return c.json({ error: "Expiry must be a future date" }, 400);
    const roots = b.projectIds ?? null;
    if (!validProjects(uid, roots))
      return c.json({ error: "Select accessible projects" }, 400);
    if ((db.get<{ n: number }>("SELECT count(*) AS n FROM api_tokens WHERE user_id = ? AND revoked = 0", [uid])?.n ?? 0) >= 100)
      return c.json({ error: "Revoke unused keys before creating more" }, 429);
    const result = createToken(db, { userId: uid, name: b.name.trim(), scopes: b.scopes,
      expiresAt: b.expiresAt ? new Date(b.expiresAt).toISOString() : null, projectIds: roots, restOnly: true });
    return c.json({ token: result.token, ...result.row }, 201);
  });
  api.patch("/keys/:id", requireHumanSession, async (c) => {
    const uid = c.get("userId");
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        !Object.keys(body).length || Object.keys(body).some(k => k !== "scopes" && k !== "projectIds"))
      return c.json({ error: "Only scopes and projectIds can be changed" }, 400);

    const key = listTokens(db, uid).find(token => token.id === id);
    if (!key) return c.json({ error: "Key not found" }, 404);
    const scopes = "scopes" in body ? body.scopes : key.scopes;
    const roots = "projectIds" in body ? body.projectIds : key.project_ids ?? null;
    if (!validScopes(scopes)) return c.json({ error: "Select valid permissions" }, 400);
    if ("projectIds" in body && !validProjects(uid, roots))
      return c.json({ error: "Select accessible projects" }, 400);

    // A member who cannot mint a new key can still reduce an existing grant.
    if (c.get("role") !== "admin" && !membersCanCreateKeys() &&
        (scopes.some(scope => !key.scopes.includes(scope)) ||
         (key.project_ids && (roots === null || roots.some((root: string) => !key.project_ids!.includes(root))))))
      return c.json({ error: "Your administrator has disabled expanding key permissions" }, 403);

    db.run("UPDATE api_tokens SET scopes = ?, project_ids = ? WHERE id = ? AND user_id = ? AND revoked = 0",
      [JSON.stringify(scopes), roots === null ? null : JSON.stringify(roots), id, uid]);
    return c.json({ ok: true });
  });

  api.delete("/keys/:id", requireHumanSession, (c) => {
    const row = db.get<{ user_id: string }>("SELECT user_id FROM api_tokens WHERE id = ?", [c.req.param("id")]);
    if (!row || row.user_id !== c.get("userId")) return c.json({ error: "not found" }, 404);
    revokeToken(db, c.req.param("id"));
    return c.json({ ok: true });
  });

  // ----- admin: API tokens ----------------------------------------------------

  api.get("/admin/tokens", requireAdmin, (c) =>
    c.json({ tokens: listTokens(db) }),
  );

  api.post("/admin/tokens", requireAdmin, async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as {
      name?: string;
      scopes?: string[];
      userId?: string;
    };
    if (!b.name) return c.json({ error: "name required" }, 400);
    const scopes =
      Array.isArray(b.scopes) && b.scopes.length
        ? b.scopes
        : ["tasks:read", "tasks:write", "inbox:write"];
    const result = createToken(db, {
      userId: b.userId || c.get("userId"),
      name: b.name,
      scopes,
    });
    return c.json({ token: result.token, ...result.row }, 201);
  });

  api.delete("/admin/tokens/:id", requireAdmin, (c) => {
    revokeToken(db, c.req.param("id"));
    return c.json({ ok: true });
  });

  // ----- admin: LLM agents and generic external webhooks -------------

  api.get("/admin/agents", requireAdmin, (c) => {
    const agents = listAgents(db);
    const hostCfg = getHostLmConfig();
    if (hostCfg && hostAvailable()) {
      const { api_key: _k, ...hostRow } = buildHostAgentRow(hostCfg);
      agents.unshift(hostRow);
    }
    return c.json({ agents });
  });

  api.post("/admin/agents", requireAdmin, async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as {
      name?: string;
      username?: string;
      kind?: "openai" | "anthropic" | "webhook";
      endpoint?: string;
      apiKey?: string;
      model?: string;
      systemPrompt?: string;
    };
    if (!b.name || !b.username || !b.kind) {
      return c.json({ error: "name, username, kind required" }, 400);
    }
    if (!["openai", "anthropic", "webhook"].includes(b.kind)) return c.json({ error: "Unsupported provider" }, 400);
    if (getUserByUsername(db, b.username))
      return c.json({ error: "username already exists" }, 409);
    const agent = createAgent(db, {
      name: b.name,
      username: b.username,
      kind: b.kind,
      endpoint: b.endpoint,
      apiKey: b.apiKey,
      model: b.model,
      systemPrompt: b.systemPrompt,
    });
    // External clients create scoped personal keys separately; do not mint a new
    // broad bot credential as a side effect of configuring an endpoint.
    return c.json(agent, 201);
  });

  // An explicit, task-API-only key for an agent's bot user, so an external agent
  // (MCP connector, framework) can read/answer the threads it is mentioned in.
  api.post("/admin/agents/:id/keys", requireAdmin, (c) => {
    const agent = getAgent(db, c.req.param("id"));
    if (!agent) return c.json({ error: "not found" }, 404);
    const result = createToken(db, {
      userId: agent.user_id,
      name: `${agent.name} agent key`,
      scopes: ["tasks:read", "tasks:write", "inbox:write"],
      restOnly: true,
    });
    return c.json({ token: result.token, ...result.row }, 201);
  });

  api.patch("/admin/agents/:id", requireAdmin, async (c) => {
    const id = c.req.param("id");
    if (!getAgent(db, id)) return c.json({ error: "not found" }, 404);
    const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    if (b.kind != null && b.kind !== "openai" && b.kind !== "anthropic" && b.kind !== "webhook") return c.json({ error: "Unsupported model provider" }, 400);
    updateAgent(db, id, b);
    return c.json(listAgents(db).find((a) => a.id === id) ?? {});
  });

  api.post("/admin/agents/:id/test", requireAdmin, async (c) => {
    const result = await testAgent(db, c.req.param("id"), allowPrivate());
    return c.json(result);
  });

  api.delete("/admin/agents/:id", requireAdmin, (c) => {
    const agent = getAgent(db, c.req.param("id"));
    deleteAgent(db, c.req.param("id"));
    if (agent) {
      softDeleteUser(db, agent.user_id);
      revokeAllSessions(db, agent.user_id);
      revokeAllTokens(db, agent.user_id);
    }
    return c.json({ ok: true });
  });

  // ----- admin: natural-language command settings + token usage ----------------

  const nlSettingsJson = () => {
    const nl = getNlSettings(db);
    return { agent_id: nl.agentId, keywords: nl.keywords, enabled: nl.enabled };
  };

  api.get("/admin/nl-settings", requireAdmin, (c) => c.json(nlSettingsJson()));

  api.patch("/admin/nl-settings", requireAdmin, async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as {
      agent_id?: string | null;
      keywords?: string[];
      enabled?: boolean;
    };
    if (b.agent_id) {
      const a = resolveNlAgent(db, b.agent_id, hostAvailable());
      if (!a || a.kind === "webhook")
        return c.json({ error: "pick a direct-LLM agent" }, 400);
    }
    const patch: {
      agentId?: string | null;
      keywords?: string[];
      enabled?: boolean;
    } = {};
    if (b.agent_id !== undefined) patch.agentId = b.agent_id || null;
    if (Array.isArray(b.keywords))
      patch.keywords = b.keywords.filter((k) => typeof k === "string");
    if (typeof b.enabled === "boolean") patch.enabled = b.enabled;
    setNlSettings(db, patch);
    return c.json(nlSettingsJson());
  });

  api.get("/admin/nl-usage", requireAdmin, (c) => c.json(getAgentUsage(db)));

  // ----- admin: per-project CalDAV two-way sync --------------------------------
  // Config is server-only (holds the CalDAV password) and keyed by the project's
  // item id — deliberately NOT part of the CRDT sync. Requires a configured server.
  const requireProject = (c: import("hono").Context) => {
    const id = c.req.param("id");
    if (!id) return null;
    const proj = getItem(db, id);
    return proj && proj.type === "project" && !proj.deleted ? proj : null;
  };

  api.get("/projects/:id/caldav", requireAdmin, (c) => {
    if (!requireProject(c)) return c.json({ error: "project not found" }, 404);
    const row = getCaldavConfigRow(db, c.req.param("id"));
    return c.json({ config: row ? publicCaldavConfig(row) : null });
  });

  api.put("/projects/:id/caldav", requireAdmin, async (c) => {
    if (!requireProject(c)) return c.json({ error: "project not found" }, 404);
    const b = (await c.req.json().catch(() => ({}))) as CaldavConfigPatch;
    const row = upsertCaldavConfig(db, c.req.param("id"), b);
    return c.json({ config: publicCaldavConfig(row) });
  });

  api.delete("/projects/:id/caldav", requireAdmin, (c) => {
    if (!requireProject(c)) return c.json({ error: "project not found" }, 404);
    deleteCaldavConfig(db, c.req.param("id"));
    return c.json({ ok: true });
  });

  api.post("/projects/:id/caldav/test", requireAdmin, async (c) => {
    if (!requireProject(c)) return c.json({ error: "project not found" }, 404);
    return c.json(await testCaldav(db, c.req.param("id"), allowPrivate()));
  });

  api.post("/projects/:id/caldav/sync", requireAdmin, (c) => {
    if (!requireProject(c)) return c.json({ error: "project not found" }, 404);
    // Fire-and-forget: a full sync makes one network round-trip per changed resource
    // and can outlast the reverse proxy's read timeout (→ 504). runSync serialises per
    // project and records last_status itself, so we kick it off and return at once; the
    // client polls the config's last_sync_at/last_status for the outcome.
    const release = leaseTenantDb(db);
    void runSync(db, ensureCaldavDeviceId(db), c.req.param("id"), allowPrivate())
      .catch((e) => console.error("[carbon] caldav sync failed:", e))
      .finally(release);
    return c.json({ ok: true, started: true }, 202);
  });

  // ----- Web Push -------------------------------------------------------------

  api.get("/push/vapid", (c) => c.text(vapidPublicKey));

  api.post("/push/subscribe", async (c) => {
    const sub = (await c.req.json().catch(() => null)) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    } | null;
    if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
      return c.json({ error: "invalid subscription" }, 400);
    }
    saveSubscription(db, c.get("userId"), {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    });
    return c.json({ ok: true });
  });

  api.post("/push/unsubscribe", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      endpoint?: string;
    };
    if (body.endpoint) removeSubscription(db, body.endpoint);
    return c.json({ ok: true });
  });

  // FCM device tokens (Capacitor / Android shell).
  api.post("/push/fcm", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { token?: string };
    if (!body.token) return c.json({ error: "missing token" }, 400);
    saveFcmToken(db, c.get("userId"), body.token);
    return c.json({ ok: true });
  });

  api.post("/push/fcm/unsubscribe", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { token?: string };
    if (body.token) removeFcmToken(db, body.token);
    return c.json({ ok: true });
  });

  // Resolve the Carbon user a location report is about. A named HA `person` must
  // map to a user (returns null if unmapped, so the caller can no-op rather than
  // misattribute); an absent person falls back to the authenticated token's user.
  // Returns null for the anonymous 'local' user too.
  const resolvePerson = (
    c: Context<Env>,
    person: string | undefined,
  ): string | null => {
    if (person) return resolveUserByHaPerson(db, person);
    const uid = c.get("userId");
    return uid === "local" ? null : uid;
  };

  // ----- GPS location feed (HA device-tracker tick) ---------------------------
  // Accepts a person's current GPS coordinates from HA.  HA should POST this
  // on a regular cadence (e.g. every 5 minutes) while the person is detected.
  // Carbon stores the latest position and uses it for proximity-based reminders.
  api.post("/gps", requireScope("tasks:write"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      person?: string;
      device_id?: string;
      name?: string;
      lat?: number;
      lng?: number;
      accuracy?: number;
      gps_accuracy?: number;
    };
    if (typeof body.lat !== "number" || typeof body.lng !== "number") {
      return c.json({ error: "lat and lng (numbers) required" }, 400);
    }
    // Resolve which user this is about. If a `person` is given it MUST map to a
    // Carbon user — otherwise we'd misattribute (e.g. a household member's fix
    // saved against the token owner). Only fall back to the token's user when no
    // person is named at all.
    const userId = resolvePerson(c, body.person);
    if (!userId)
      return c.json({ ok: true, saved: false, reason: "unmapped person" });
    const accuracy = body.accuracy ?? body.gps_accuracy ?? null;
    // A self-reporting client passes its own device_id (→ source 'device'); HA's
    // single-fix feed has none, so it lands as the reserved `ha:<user>` device.
    // A named-`person` report is *about another user* (HA reporting a household member),
    // so it may only write that user's single `ha:<user>` row — never an arbitrary named
    // device pill. Only an own report (no person) may register a named device source.
    const ownReport = !body.person;
    const isDevice = ownReport && !!body.device_id;
    saveDeviceLocation(db, {
      userId,
      deviceId: isDevice ? body.device_id! : `ha:${userId}`,
      name: isDevice ? (body.name ?? null) : null,
      lat: body.lat,
      lng: body.lng,
      accuracy,
      source: isDevice ? "device" : "ha",
    });
    // Keep the legacy single row for the HA path only, so background proximity
    // push (checkGpsProximity) is unchanged and a device fix never clobbers it.
    if (!isDevice) saveGps(db, userId, body.lat, body.lng, accuracy);
    return c.json({ ok: true });
  });

  // ----- geolocation events (Home Assistant zone enter/leave) -----------------

  api.post("/geo/event", requireScope("tasks:write"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      person?: string;
      zone?: string;
      event?: "enter" | "leave";
      lat?: number;
      lng?: number;
      accuracy?: number;
      gps_accuracy?: number;
    };
    // Resolve which user this is about. A named `person` must map to a Carbon user
    // (see /gps above); only an absent person falls back to the token's user.
    const userId = resolvePerson(c, body.person);
    if (!userId)
      return c.json({ ok: true, matched: 0, reason: "unmapped person" });

    const isEnter = (body.event ?? "enter") === "enter";
    // Persist the user's current location so GET /where (and the Nearby view) can
    // read it. Entering a named zone sets it; leaving clears it. Any coords given
    // refresh the latest GPS fix too.
    if (body.zone != null) saveZone(db, userId, isEnter ? body.zone : null);
    if (typeof body.lat === "number" && typeof body.lng === "number") {
      saveGps(
        db,
        userId,
        body.lat,
        body.lng,
        body.accuracy ?? body.gps_accuracy ?? null,
      );
    }
    if (!isEnter) return c.json({ ok: true, matched: 0 });

    const visible = visibleItemIds(db, userId);
    const items = allItems(db).filter((i) => visible.has(i.id));
    const matched =
      body.zone != null
        ? tasksInZone(items, body.zone)
        : typeof body.lat === "number" && typeof body.lng === "number"
          ? tasksAtLocation(items, { lat: body.lat, lng: body.lng })
          : [];
    for (const t of matched) {
      await notifyTask(db, t.id, {
        title: body.zone ? `At ${body.zone}` : "Nearby task",
        body: t.title || "Untitled task",
        url: "/today",
        tag: `geo:${t.id}`,
      });
    }
    return c.json({ ok: true, matched: matched.length });
  });

  // The user's current location for the Nearby view: the HA zone plus one entry per
  // fresh device (≤24h). `haGps` is kept as a derived alias (the freshest HA device)
  // so an un-updated client still resolves; it will be dropped once clients roll over.
  api.get("/where", requireScope("tasks:read"), (c) => {
    const userId = c.get("userId");
    if (userId === "local")
      return c.json({ zone: null, haGps: null, devices: [] });
    const base = getUserLocation(db, userId); // { zone, haGps } (legacy single-row)
    const devices = listDeviceLocations(db, userId, DEVICE_STALE_MS);
    return c.json({ ...base, devices });
  });

  // Remove one of the caller's devices (a retired phone). Own devices only.
  api.delete("/where/device/:id", requireScope("tasks:write"), (c) => {
    const userId = c.get("userId");
    if (userId === "local") return c.json({ ok: true });
    deleteDeviceLocation(db, userId, c.req.param("id"));
    return c.json({ ok: true });
  });

  // Map a Carbon user to a Home Assistant `person.*` entity. Unlike Settings →
  // HA person (which only maps the caller), this lets an admin wire up other
  // household members so one HA token can drive everyone's geofence/GPS reminders.
  // Token-usable (so HA automations / scripts can call it) but admin-gated:
  // requireAdmin rejects all token auth, so we check the role directly instead.
  // Body: { user: "<id|username>", person: "person.rachel" | null }.
  api.post("/ha-person", requireScope("tasks:write"), async (c) => {
    if (c.get("role") !== "admin") return c.json({ error: "admin only" }, 403);
    const body = (await c.req.json().catch(() => ({}))) as {
      user?: string;
      person?: string | null;
    };
    if (!body.user)
      return c.json({ error: "user (id or username) required" }, 400);
    const target = getUser(db, body.user) ?? getUserByUsername(db, body.user);
    if (!target || target.deleted)
      return c.json({ error: "user not found" }, 404);
    setHaPerson(db, target.id, body.person ?? null);
    return c.json({
      ok: true,
      user: target.username,
      ha_person: getHaPerson(db, target.id),
    });
  });

  // ----- billing (auto-renewing subscriptions) --------------------------------
  // Tenant-admin actions. Reachable even when the workspace is locked (the dispatcher
  // allowlists /api/billing*) so an admin can self-serve a renewal from the gate.
  // Missing provider configuration disables payment actions. Simulation requires explicit dev/test opt-in.
  // The default/self-host tenant (id 'default') has no control-plane row → no billing.
  const billingProvider = () => resolveBillingProvider(isSquareConfigured());

  api.get("/billing", requireAdmin, (c) => {
    const rec = ctx.id === "default" ? null : getTenantById(controlDb, ctx.id);
    const provider = billingProvider();
    return c.json({
      provider,
      plans: listPlans(),
      expiresAt: rec?.expires_at ?? null,
      locked: rec ? tenantLockState(rec) === "locked" : false,
      subscription: rec ? getSubscription(controlDb, ctx.id) : null,
      billingEmail: rec?.admin_email ?? null,
      square: provider === "square" ? squareClientConfig() : null,
    });
  });

  // Start (or renew) a subscription. Square: needs a Web Payments SDK card token →
  // customer + card-on-file + subscription (auto-renews; expiry set by the webhook).
  // Simulate: records a pending subscription the client then "pays" via /billing/simulate.
  api.post("/billing/subscribe", requireAdmin, async (c) => {
    if (billingProvider() === "unavailable")
      return c.json({ error: "Billing is unavailable. Contact the host administrator." }, 503);
    const rec = ctx.id === "default" ? null : getTenantById(controlDb, ctx.id);
    if (!rec)
      return c.json(
        { error: "billing is not available for this workspace" },
        400,
      );
    const b = (await c.req.json().catch(() => ({}))) as {
      planId?: string;
      cardToken?: string;
      email?: string;
    };
    const plan = b.planId ? getPlan(b.planId) : undefined;
    if (!plan) return c.json({ error: "unknown plan" }, 400);

    // One subscribe at a time per tenant (in-process), so a double-click can't create two
    // Square subscriptions: the second waits, then sees the first's row and is rejected.
    return withTenantLock(`billing-subscribe:${ctx.id}`, async () => {
      // Refuse to stack a second subscription on a live one: Square would keep billing the
      // old one while square_subscription_id gets overwritten. No plan-change flow exists,
      // so the admin must cancel first. Simulate has no external billing, so only an
      // already-active one blocks there (a stale pending can be re-staged).
      const current = getSubscription(controlDb, ctx.id);
      if (subscriptionBlocksNew(current, billingProvider())) {
        return c.json(
          {
            error:
              "This workspace already has a subscription. Cancel it before starting a new one.",
            code: "subscription_exists",
          },
          409,
        );
      }

      if (billingProvider() === "square") {
        if (!b.cardToken) return c.json({ error: "card token required" }, 400);
        // Square requires the customer to have an email (it emails invoices/receipts).
        // Use the workspace email if set, else the one supplied at subscribe time.
        const email = (rec.admin_email || b.email?.trim() || "").toLowerCase();
        if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          return c.json({ error: "a billing email address is required" }, 400);
        }
        // Track which Square objects we created so the catch can compensate: Square
        // create* can succeed while a later step throws, orphaning live objects. (BILL-2)
        let newCustomerId: string | null = null;
        let cardCreated = false;
        let createdSubId: string | null = null;
        try {
          const existing = getSubscription(controlDb, ctx.id);
          let customerId = existing?.square_customer_id ?? null;
          if (customerId) {
            // Reused customer may predate having an email — make sure it has one now.
            await updateCustomer(customerId, { email, name: rec.display_name });
          } else {
            customerId = await createCustomer({
              tenantId: ctx.id,
              email,
              name: rec.display_name,
            });
            newCustomerId = customerId;
          }
          // Remember the email on the workspace for future receipts/renewals.
          if (!rec.admin_email) setTenantAdminEmail(controlDb, ctx.id, email);
          const cardId = await createCard(customerId, b.cardToken);
          cardCreated = true;
          const sub = await createSubscription({
            customerId,
            cardId,
            planId: plan.id,
          });
          createdSubId = sub.id;
          upsertSubscription(controlDb, ctx.id, {
            provider: "square",
            status: sub.status === "ACTIVE" ? "active" : "pending",
            plan_id: plan.id,
            external_id: sub.id,
            square_customer_id: customerId,
            square_subscription_id: sub.id,
            canceled_at: null,
          });
          // If Square already billed (charged_through_date present), reflect it now; else
          // the invoice.payment_made webhook will extend expiry shortly.
          if (sub.chargedThrough) {
            recordPaidPeriod(controlDb, ctx.id, plan, {
              provider: "square",
              externalId: sub.id,
              chargedThrough: sub.chargedThrough,
              squareCustomerId: customerId,
              squareSubscriptionId: sub.id,
            });
          }
          return c.json(
            {
              ok: true,
              provider: "square",
              status: sub.status,
              subscriptionId: sub.id,
            },
            201,
          );
        } catch (e) {
          console.error("[carbon] billing subscribe failed:", e);
          // Compensate for orphaned Square objects (BILL-2). If the subscription was
          // created but local persistence failed, cancel it — otherwise Square keeps
          // auto-renewing a subscription we have no record of. Customer/card can't be
          // rolled back as cleanly; log loudly so they can be reconciled by hand.
          if (createdSubId) {
            try {
              await cancelSubscription(createdSubId);
              console.error(
                `[carbon] billing subscribe: canceled orphaned Square subscription ${createdSubId} after local failure`,
              );
            } catch (ce) {
              console.error(
                `[carbon] billing subscribe: FAILED to cancel orphaned Square subscription ${createdSubId} — reconcile manually:`,
                ce,
              );
            }
          } else if (cardCreated || newCustomerId) {
            console.error(
              `[carbon] billing subscribe: left orphaned Square objects (customer=${newCustomerId ?? "(reused)"}, cardCreated=${cardCreated}) with no subscription — reconcile/clean up manually`,
            );
          }
          // Don't return the raw thrown message — it can carry Square error bodies. (API-3)
          return c.json({ error: "subscribe_failed" }, 400);
        }
      }

      // Simulate provider: stage a pending subscription; the client confirms via /simulate.
      const externalId = `sim_${randomUUID()}`;
      upsertSubscription(controlDb, ctx.id, {
        provider: "simulate",
        status: "pending",
        plan_id: plan.id,
        external_id: externalId,
        canceled_at: null,
      });
      return c.json(
        {
          ok: true,
          provider: "simulate",
          status: "pending",
          subscriptionId: externalId,
        },
        201,
      );
    });
  });

  // Dev/local only: stand in for the Square "invoice.payment_made" webhook so the
  // simulate provider's full pending→paid→renew flow is testable without Square.
  api.post("/billing/simulate", requireAdmin, async (c) => {
    if (billingProvider() !== "simulate") {
      return c.json(
        {
          error:
            "simulate is unavailable when a real payment provider is configured",
        },
        400,
      );
    }
    const rec = ctx.id === "default" ? null : getTenantById(controlDb, ctx.id);
    if (!rec)
      return c.json(
        { error: "billing is not available for this workspace" },
        400,
      );
    const sub = getSubscription(controlDb, ctx.id);
    const plan = sub?.plan_id ? getPlan(sub.plan_id) : undefined;
    if (!sub || !plan)
      return c.json(
        { error: "no subscription to charge — subscribe first" },
        400,
      );
    const newExpiry = recordPaidPeriod(controlDb, ctx.id, plan, {
      provider: "simulate",
      externalId: sub.external_id ?? `sim_${randomUUID()}`,
    });
    if (rec.admin_email) {
      void sendBillingReceipt(rec.admin_email, plan.label, newExpiry).catch(
        (e) => console.error("[carbon] billing receipt failed:", e),
      );
    }
    return c.json({ ok: true, expiresAt: newExpiry }, 201);
  });

  // Cancel: stop auto-renewal. Access remains until the current period end (expiry).
  api.post("/billing/cancel", requireAdmin, async (c) => {
    const rec = ctx.id === "default" ? null : getTenantById(controlDb, ctx.id);
    if (!rec)
      return c.json(
        { error: "billing is not available for this workspace" },
        400,
      );
    const sub = getSubscription(controlDb, ctx.id);
    if (!sub) return c.json({ error: "no active subscription" }, 400);
    try {
      if (billingProvider() === "square" && sub.square_subscription_id) {
        await cancelSubscription(sub.square_subscription_id);
      }
      setSubscriptionStatus(controlDb, ctx.id, "canceled", {
        canceledAt: new Date().toISOString(),
      });
      return c.json({ ok: true });
    } catch (e) {
      // Log the detail server-side; don't return it — a Square exception can carry
      // upstream error bodies the admin shouldn't see. (API-3)
      console.error("[carbon] billing cancel failed:", e);
      return c.json({ error: "cancel_failed" }, 400);
    }
  });

  // Federation routes (Phase 2): mounted under /api/federation as their OWN sub-app
  // so the secret-authed inbound/confirm/sync routes bypass the tenant `api`'s global
  // basicAuth; the outbound /offers route re-applies basicAuth internally (sessionAuth)
  // to identify the human caller.
  const fedApi = federationRoutes({
    db,
    serverDeviceId,
    myLabel: ctx.subdomain || "default",
    // Our externally-reachable base for an L3 callback: `https://<subdomain>.<apex>`.
    // Only meaningful on a multi-tenant host (BASE_DOMAIN set); unset for self-host.
    myBaseUrl:
      BASE_DOMAIN && ctx.subdomain
        ? `${ctx.subdomain}.${BASE_DOMAIN}`
        : undefined,
    resolveMode: () =>
      resolveFederationMode(
        ctx.id === "default" ? null : getTenantById(controlDb, ctx.id),
      ),
    deliverToPeer,
    blobStore,
    sessionAuth: basicAuth(db, { allowOpen: !BASE_DOMAIN && ALLOW_OPEN_MODE }),
  });

  const tenantApp = new Hono<Env>();
  // Public federation surfaces: blob transfer keeps MAX_BLOB_BYTES; /sync carries a
  // peer's capped push page (FEDERATION_SYNC_LIMITS), so it gets a cap matching what a
  // peer may send — a smaller one would wedge the link on its first large page. The
  // offer handshake routes stay on the small JSON cap.
  tenantApp.use("/api/federation/*", async (c, next) => {
    if (c.req.path.includes("/blob")) return blobBodyLimit(c, next);
    if (c.req.path.endsWith("/sync")) return federationSyncBodyLimit(c, next);
    return jsonBodyLimit(c, next);
  });
  tenantApp.route("/api", api);
  tenantApp.route("/api/federation", fedApi);
  // Catch-all for anything a tenant handler throws without its own try/catch: log the
  // full error server-side, return a generic 500 so no internal detail leaks. tenantApp
  // is a standalone fetch entry point (invoked via tApp.fetch in the /api dispatcher),
  // so it needs its own handler — the host app's onError never sees these. (API-4)
  tenantApp.onError((err, c) => {
    console.error("[carbon] unhandled tenant error:", err);
    return c.json({ error: "internal_error" }, 500);
  });
  return tenantApp;
}

// ----- host bootstrap: default tenant + control plane + registry -------------

// The data directory is the only path the server writes to (Docker runs it as an
// unprivileged user with a read-only root filesystem), so a permission failure here
// is almost always ownership: a bind mount Docker created as root, or a ./data left
// behind by the older image that ran as root. Both surface as a bare stack — an
// EACCES from mkdir on a fresh install, SQLITE_READONLY from the first migration on
// an upgrade — and both are fixed by the same chown, so say that instead.
function exitOnUnwritableData(what: string, detail: string): never {
  console.error(
    `[carbon] cannot write to ${what} (${detail}).\n` +
      "  The server runs as uid 1000 in Docker, so the mounted ./data must be owned by it:\n" +
      "    docker compose down && sudo chown -R 1000:1000 ./data && docker compose up -d",
  );
  process.exit(1);
}

try {
  mkdirSync(dirname(DB_PATH), { recursive: true });
  mkdirSync(BLOBS_DIR, { recursive: true });
} catch (err) {
  const code = (err as NodeJS.ErrnoException).code;
  if (code === "EACCES" || code === "EPERM") {
    exitOnUnwritableData(`the data directory ${dirname(DB_PATH)}`, code);
  }
  throw err;
}

// A0: index.ts is BOTH the server entry point and an importable module. When a test
// (or the perf/e2e harness) imports it to reach the real `buildTenantApp` route table,
// `process.argv[1]` is the importing file, not index.ts — so the entry-only side
// effects (port bind, background schedulers, the Telegram bot) must not run. Set
// CARBON_NO_AUTOSTART=1 to suppress them explicitly (harness/CI). When run for real
// (`tsx src/index.ts` / `node apps/server/dist/index.js` / the Docker runtime stage's
// `node server/index.js`) argv[1] is index.ts and everything starts.
const IS_ENTRY =
  process.env.CARBON_NO_AUTOSTART !== "1" &&
  (() => {
    const a = process.argv[1] ?? "";
    return (
      a.endsWith("/src/index.ts") || // tsx src/index.ts (dev)
      a.endsWith("/dist/index.js") || // node apps/server/dist/index.js (prod / e2e)
      a.endsWith("/server/index.js") // Docker runtime stage: node server/index.js
    );
  })();

// Default (legacy) tenant — the single-tenant self-host DB. Pinned, never evicted.
const defaultCtx = (() => {
  try {
    return initTenantDb({
      id: "default",
      subdomain: "",
      dbPath: DB_PATH,
      blobsDir: BLOBS_DIR,
    });
  } catch (err) {
    // node:sqlite reports a file the process may open but not write as errcode 8.
    if ((err as { errcode?: number }).errcode === 8) {
      exitOnUnwritableData(`the database ${DB_PATH}`, "SQLITE_READONLY");
    }
    throw err;
  }
})();
bootstrapUsers(defaultCtx.db, process.env.AUTH_USERS);

/** Whether federation's L3 transport may reach a private/loopback/LAN peer over
 *  HTTPS. `deliverToPeer` is a server-wide seam (it carries no per-request tenant
 *  identity), so we resolve the allowance globally, reusing the first two clauses of
 *  `agentsAllowPrivate`: single-tenant self-host always allows (a self-hoster
 *  federating to a Tailscale/LAN peer), and ALLOW_PRIVATE_AGENT_ENDPOINTS=1 forces it
 *  on globally. A public multi-tenant host stays SSRF-guarded — `cross_server` is the
 *  gated advanced tier there anyway, and private/loopback peers are refused. */
function federationAllowPrivate(): boolean {
  if (!BASE_DOMAIN) return true; // single-tenant self-host
  if (process.env.ALLOW_PRIVATE_AGENT_ENDPOINTS === "1") return true; // global override
  return false;
}

/**
 * Same-host peer access for the directory route's mutual-whitelist gate: resolve a
 * peer subdomain to its LIVE tenant ctx via the registry and expose the two reads the
 * gate needs — whether the peer's whitelist contains US, and its human roster. Returns
 * null when the subdomain is not a loadable same-host tenant. A `function` declaration
 * (hoisted) so `buildTenantApp` below can reference it; `registry` is read lazily inside
 * the returned closures (they only run at request time, well after module init).
 */
function makeSameHostPeer(peerSubdomain: string): SameHostPeer | null {
  const peerCtx = registry.getCtx(peerSubdomain);
  if (!peerCtx) return null;
  const peerDb = peerCtx.db;
  return {
    // The peer→us half of mutuality: is one of OUR identities on the peer's ALLOW-list?
    // Matched on either our base_url or our subdomain label, the same shape the offer
    // gate's `peerWhitelisted` uses (peers may be stored by base_url OR subdomain). Deny
    // rows live in the same table but must not count as a whitelist ⇒ filter to 'allow'.
    hasWhitelisted: (myBaseUrl, myLabel) =>
      listPeers(peerDb, "allow").some(
        (p) =>
          p.subdomain === myLabel ||
          p.subdomain === myBaseUrl ||
          p.base_url === myBaseUrl ||
          p.base_url === myLabel,
      ),
    // Humans only: non-deleted (listUsers), non-bot, and non-shadow (is_remote) — we do
    // not surface a peer's own mirrored remote users. Projected via the shared `publicUser`.
    roster: () =>
      listUsers(peerDb)
        .filter((u) => !u.is_bot && !u.is_remote)
        .map(publicUser),
  };
}

// The peer-delivery seam is built by `makeDeliverToPeer` (federation.ts): one code
// path for L2 (same-host in-process loopback) and L3 (cross-server HTTPS via safeFetch,
// SSRF-guarded unless allowPrivate). `registry` is referenced lazily below; this closure
// only runs at request time, well after module init, so the reference is safe.
const deliverToPeer: DeliverToPeer = makeDeliverToPeer({
  getApp: (subdomain) => registry.getApp(subdomain),
  baseDomain: BASE_DOMAIN,
  httpFetch: safeFetch,
  allowPrivate: federationAllowPrivate,
});

const defaultApp = buildTenantApp(defaultCtx, deliverToPeer);

const controlDb = openControlDb(CONTROL_DB_PATH);
bootstrapHostAdmins(controlDb, process.env.HOST_ADMINS);
// Telegram state (links, pending codes, FSM) is server-wide, so it lives in the control DB.
// Ensure the tables exist before any /api/telegram route can write a pairing code.
ensureTelegramTables(controlDb);

const registry = createTenantRegistry({
  defaultCtx,
  defaultApp,
  resolve: (subdomain) => resolveTenantLocation(controlDb, subdomain),
  listActive: () => listActiveTenants(controlDb),
  buildApp: (ctx) => buildTenantApp(ctx, deliverToPeer),
  cap: Number(process.env.TENANT_CACHE_CAP ?? 200),
});
tenantDbLease = registry.acquireDbLease;

// Last resort: a stray rejected promise (fire-and-forget background work) is logged
// instead of crashing the whole multi-tenant process (Node's default since v15).
if (IS_ENTRY) {
  process.on("unhandledRejection", (reason) => {
    console.error("[carbon] unhandled promise rejection:", reason);
  });
}

// Federation exchange sweep and the "completed items piling up" nudge both piggyback
// the reminder-sweep tick (no competing timer). Federation runs one bidirectional
// exchange round for every active link across active tenant DBs; same-host
// both-tenants-in-one-process is fine (deliverToPeer loops back). The purge-suggestion
// check is synchronous per-tenant and runs first since it's cheap and unrelated.
if (IS_ENTRY) {
  // Every sweep goes through registry.sweepActive: bounded concurrency, a DB lease per
  // job, and tenants that aren't already hot get a transient handle instead of being
  // force-loaded into (and churning) the LRU.
  startReminderScheduler(
    (job) => registry.sweepActive((ctx) => job(ctx.db), { label: "reminder sweep" }),
    async () => {
      await registry.sweepActive(
        (ctx) => checkPurgeSuggestions(ctx.db, ctx.serverDeviceId),
        { label: "purge-suggestion sweep" },
      );
      await runAllFederationExchanges(
        (job) =>
          registry.sweepActive(
            (ctx) => job({ db: ctx.db, myLabel: ctx.subdomain || "default" }),
            { label: "federation sweep" },
          ),
        deliverToPeer,
      );
    },
  );
  startGpsScheduler((job) =>
    registry.sweepActive((ctx) => job(ctx.db), { label: "gps sweep" }),
  );
  startCaldavScheduler((job) =>
    registry.sweepActive(
      (ctx) =>
        job({
          db: ctx.db,
          deviceId: ensureCaldavDeviceId(ctx.db),
          allowPrivate: agentsAllowPrivate(
            ctx.id === "default" ? null : getTenantById(controlDb, ctx.id),
          ),
        }),
      { label: "caldav sweep" },
    ),
  );
}

// Per-server Telegram bot: confirm the token, register the webhook, and expose the handler the
// /telegram/webhook route calls. Fire-and-forget (getMe/setWebhook are network calls); no-ops
// when TELEGRAM_BOT_TOKEN is unset.
if (IS_ENTRY) {
  startTelegramBot({
    controlDb,
    registry,
    botToken: TELEGRAM_BOT_TOKEN,
    botUsername: TELEGRAM_BOT_USERNAME,
    baseDomain: BASE_DOMAIN,
    webhookUrl: TELEGRAM_WEBHOOK_URL,
    webhookSecret: TELEGRAM_WEBHOOK_SECRET,
    resolveSubdomain: (sub) =>
      resolveTenantLocation(controlDb, sub)?.subdomain ?? null,
    allowPrivateFor: (tenantId) =>
      agentsAllowPrivate(
        tenantId === "default" ? null : getTenantById(controlDb, tenantId),
      ),
    hostLmAvailableFor: (tenantId) =>
      tenantId === "default"
        ? true
        : !!getTenantById(controlDb, tenantId)?.host_lm_available,
  })
    .then((bot) => {
      telegramBot = bot;
    })
    .catch((e) => console.error("[carbon] telegram bot failed to start:", e));
}

// Lock is derived (no write fires at expiry — the dispatcher recomputes per request),
// so the only control-plane housekeeping is GCing expired pending signups. Hourly.
if (IS_ENTRY) {
  setInterval(() => {
    try {
      gcPendingSignups(controlDb);
      gcPendingDeletes(controlDb);
    } catch (e) {
      console.error("[carbon] pending-signup gc failed:", e);
    }
  }, 3_600_000);
}

console.log(
  `[carbon] default db=${DB_PATH} users=${listUsers(defaultCtx.db).length} ` +
    `tenants=${listTenants(controlDb).length} base=${BASE_DOMAIN ?? "(single-tenant)"}`,
);
if (!BASE_DOMAIN && ALLOW_OPEN_MODE && listUsers(defaultCtx.db).length === 0) {
  console.warn(
    "[carbon] WARNING: ALLOW_OPEN_MODE=1 and no users — the API is unauthenticated. " +
      "Unset ALLOW_OPEN_MODE (or create an account) before exposing this host.",
  );
} else if (
  !BASE_DOMAIN &&
  !ALLOW_OPEN_MODE &&
  listUsers(defaultCtx.db).length === 0
) {
  console.warn(
    "[carbon] no users and open mode disabled (default). Create an account with " +
      "`npm run add-user`, or set ALLOW_OPEN_MODE=1 only for a private LAN box.",
  );
}

if (resolveBillingProvider(isSquareConfigured()) === "unavailable") {
  console.warn("[carbon] payment provider unconfigured; billing actions are disabled.");
}

// ----- host app: CORS, health, control plane, tenant dispatch ----------------

// Exported so tests (e.g. the bounded-attack isolation test) can drive the REAL
// dispatcher — the /api/* route that carries the A2 global + per-tenant concurrency
// gates — rather than a re-implementation of it.
export const app = new Hono();

// Catch-all for anything a host-level handler (or the mounted `host` sub-app) throws
// without its own try/catch: log the full error server-side, return a generic 500 so no
// internal detail leaks to the client. `app` is the top-level fetch entry point. (API-4)
app.onError((err, c) => {
  console.error("[carbon] unhandled server error:", err);
  return c.json({ error: "internal_error" }, 500);
});

// CORS (A2): explicit config, no implicit defaults — see ./cors for the full rules
// (fixed non-empty allowHeaders keeps the middleware off the GHSA-8j4g-w8fx-2239
// preflight ReDoS path; empty CORS_ORIGINS denies cross-origin on a BASE_DOMAIN apex
// and keeps the header-auth '*' wildcard on a single-tenant self-host). Native
// shells send:
//   Tauri  → tauri://localhost (Linux/macOS), http://tauri.localhost (Windows)
//   Capacitor Android → https://localhost
//   dev → http://localhost:3042
const corsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
if (BASE_DOMAIN && !corsOrigins.length) {
  console.warn(
    "[carbon] WARNING: BASE_DOMAIN is set but CORS_ORIGINS is empty — cross-origin " +
      "requests are DENIED (no Access-Control-Allow-Origin is emitted). Set CORS_ORIGINS " +
      "to your apex / native-shell origins in production (tauri://localhost, " +
      "http://tauri.localhost, https://localhost, …).",
  );
}
const corsMw = buildCorsMw({ origins: corsOrigins, baseDomain: !!BASE_DOMAIN });
app.use("/api/*", corsMw);
app.use("/host/*", corsMw);

// Health is host-level; also used by the web client to (a) auto-discover its sync
// server from window.location.origin and (b) learn whether this host is the apex
// (landing page), a real tenant workspace, or an unknown subdomain.
// Tradeoff: `locked` (+ `expiresAt` only while locked) stay unauthenticated so the SPA
// can show RenewGate before sign-in. Unlocked workspaces do not disclose expiry.
app.get("/api/health", (c) => {
  let role: "single" | "apex" | "app" | "tenant" | "unknown" = "single";
  let locked = false;
  let expiresAt: string | null = null;
  let syncEpoch: number | null = null;
  if (BASE_DOMAIN) {
    const label = hostLabel(c.req.header("host"), BASE_DOMAIN);
    if (label === null)
      role = "apex"; // the bare apex
    else if (label === APP_HOST)
      role = "app"; // dedicated offline/local-only host
    else if (RESERVED_SUBDOMAINS.has(label))
      role = "apex"; // www/admin/… → landing
    else {
      // resolveTenantLocation only resolves active/provisional, so a suspended tenant
      // still reads as 'unknown' (hard off). A locked tenant is active → 'tenant'.
      role = resolveTenantLocation(controlDb, label) ? "tenant" : "unknown";
      if (role === "tenant") {
        const rec = getTenantBySubdomain(controlDb, label);
        if (rec && tenantLockState(rec) === "locked") {
          locked = true;
          expiresAt = rec.expires_at;
        }
        const ctx = registry.getCtx(label);
        if (ctx) syncEpoch = getSyncEpoch(ctx.db);
      }
    }
  } else {
    // Single-tenant self-host: the default workspace DB holds the epoch.
    const ctx = registry.getCtx(null);
    if (ctx) syncEpoch = getSyncEpoch(ctx.db);
  }
  return c.json({
    status: "ok",
    version: VERSION,
    name: "carbon",
    baseDomain: BASE_DOMAIN ?? null,
    appHost: BASE_DOMAIN ? APP_HOST : null,
    role,
    locked,
    // Only when locked — avoids leaking subscription end dates on healthy workspaces.
    ...(locked ? { expiresAt } : {}),
    // null on apex/app/unknown (no workspace DB); number on single/tenant.
    syncEpoch,
  });
});

// ----- control plane: /host/* (signup public; rest host-admin-guarded) -------

const tenantUrl = (subdomain: string) =>
  BASE_DOMAIN
    ? `https://${subdomain}.${BASE_DOMAIN}`
    : `(set BASE_DOMAIN) /${subdomain}`;

// In-memory signup rate limit. Per-IP keys on clientIp() (TCP peer; XFF only when
// TRUST_PROXY=1, via the trusted-proxy walk in ./client-ip — see
// docs/internal/a2/trusted-proxy.md); the global cap is the backstop if a caller
// still manages to vary their apparent IP. Stale buckets are pruned each call so
// the map can't grow without bound (A6).
const signupHits = new Map<string, number[]>();
let globalSignups: number[] = [];
const SIGNUP_PER_IP_HOUR = 5;
const SIGNUP_GLOBAL_HOUR = Math.max(
  1,
  Number(process.env.SIGNUP_GLOBAL_HOUR) || 50,
);
function signupAllowed(ip: string): boolean {
  const now = Date.now();
  const win = now - 3_600_000;
  for (const [k, v] of signupHits) {
    const fresh = v.filter((t) => t > win);
    if (fresh.length) signupHits.set(k, fresh);
    else signupHits.delete(k);
  }
  globalSignups = globalSignups.filter((t) => t > win);
  if (globalSignups.length >= SIGNUP_GLOBAL_HOUR) return false;
  const hits = signupHits.get(ip) ?? [];
  if (hits.length >= SIGNUP_PER_IP_HOUR) return false;
  hits.push(now);
  signupHits.set(ip, hits);
  globalSignups.push(now);
  return true;
}

// Narrower per-email cap on /signup/start so one address can't be code-bombed, plus a
// lenient per-IP cap on /signup/verify to bound brute-forcing the 6-digit code space.
const emailStartHits = new Map<string, number[]>();
const SIGNUP_PER_EMAIL_HOUR = Math.max(
  1,
  Number(process.env.SIGNUP_PER_EMAIL_HOUR) || 3,
);
/** Within this window a repeated /signup/start for the same email is treated as a
 *  duplicate (double-submit / retry) and does not send another email. */
const SIGNUP_DEDUP_MS = Math.max(
  5_000,
  Number(process.env.SIGNUP_DEDUP_MS) || 45_000,
);
/** In-flight guard so two concurrent POSTs for the same email don't both send. */
const signupInFlight = new Set<string>();
const verifyHits = new Map<string, number[]>();
const VERIFY_PER_IP_HOUR = Math.max(
  1,
  Number(process.env.VERIFY_PER_IP_HOUR) || 30,
);

// Deletion OTC: a per-workspace cap on requesting a code (can't code-bomb a contact
// address) and a per-IP cap on verifying it (bounds brute-forcing the 6-digit code).
const deleteStartHits = new Map<string, number[]>();
const DELETE_START_PER_WS_HOUR = Math.max(
  1,
  Number(process.env.DELETE_START_PER_WS_HOUR) || 3,
);
const deleteVerifyHits = new Map<string, number[]>();
const DELETE_VERIFY_PER_IP_HOUR = Math.max(
  1,
  Number(process.env.DELETE_VERIFY_PER_IP_HOUR) || 30,
);

// Per-user cap on the LLM-backed NL command endpoint (each call = up to MAX_ITERS
// provider round-trips). Keyed on the resolved user id, not IP.
const nlCommandHits = new Map<string, number[]>();
const NL_COMMAND_PER_USER_HOUR = Math.max(
  1,
  Number(process.env.NL_COMMAND_PER_USER_HOUR) || 120,
);
// Recipe optimise sends the note body straight into the prompt — bound it (~16 KB, far more
// than any real recipe) so a huge note can't be used to run up provider cost.
const RECIPE_MAX_CHARS = 16_000;
/** Drop every key whose newest hit is at or before `win` (arrays are append-only, so the
 *  last element is the newest). Used by amortised sweeps, not on every call. */
export function pruneHitWindows(map: Map<string, number[]>, win: number): void {
  for (const [k, v] of map) if (!v.length || v[v.length - 1] <= win) map.delete(k);
}
function hitAllowed(
  map: Map<string, number[]>,
  key: string,
  cap: number,
): boolean {
  const now = Date.now();
  const win = now - 3_600_000;
  for (const [k, v] of map) {
    const fresh = v.filter((t) => t > win);
    if (fresh.length) map.set(k, fresh);
    else map.delete(k);
  }
  const hits = map.get(key) ?? [];
  if (hits.length >= cap) return false;
  hits.push(now);
  map.set(key, hits);
  return true;
}

const host = new Hono<{ Variables: HostVars }>();
host.use("*", jsonBodyLimit);

// ----- Square webhooks (public, HMAC-verified) ------------------------------
// One global endpoint for all tenants; the tenant is resolved from the subscription
// id carried by the event. Must be reachable at exactly SQUARE_WEBHOOK_URL (the URL is
// part of the HMAC). Not behind host-admin auth — Square authenticates via the signature.

function tenantBySquareSub(subscriptionId: string): string | null {
  return (
    controlDb.get<{ tenant_id: string }>(
      "SELECT tenant_id FROM subscriptions WHERE square_subscription_id = ?",
      [subscriptionId],
    )?.tenant_id ?? null
  );
}

// Returns false when the subscription id maps to no known tenant — the caller must NOT
// mark the event processed in that case, so Square keeps retrying (the mapping may just
// not have been persisted yet by a racing /billing/subscribe). Returns true once the
// paid period has been applied (or the event is safely ignorable for a known tenant).
async function applySquareInvoicePaid(
  subscriptionId: string,
): Promise<boolean> {
  const tenantId = tenantBySquareSub(subscriptionId);
  if (!tenantId) return false; // unknown subscription — signal retry, don't lose it
  const sub = await retrieveSubscription(subscriptionId);
  const planId =
    (sub.planVariationId && planForVariation(sub.planVariationId)) ||
    getSubscription(controlDb, tenantId)?.plan_id ||
    "";
  const plan = getPlan(planId);
  if (!plan) {
    console.error(
      `[carbon] webhook: no plan for subscription ${subscriptionId} (variation ${sub.planVariationId})`,
    );
    return true; // known tenant, unmappable plan — retrying won't help; treat as handled
  }
  // chargedThrough makes this idempotent: re-processing sets expiry to the same date.
  const newExpiry = recordPaidPeriod(controlDb, tenantId, plan, {
    provider: "square",
    externalId: subscriptionId,
    chargedThrough: sub.chargedThrough,
    squareSubscriptionId: subscriptionId,
  });
  const rec = getTenantById(controlDb, tenantId);
  if (rec?.admin_email) {
    void sendBillingReceipt(rec.admin_email, plan.label, newExpiry).catch((e) =>
      console.error("[carbon] billing receipt failed:", e),
    );
  }
  return true;
}

host.post("/billing/webhook", async (c) => {
  const raw = await c.req.text();
  const sig = c.req.header("x-square-hmacsha256-signature");
  if (!verifyWebhookSignature(raw, sig))
    return c.json({ error: "bad signature" }, 401);
  let event: {
    event_id?: string;
    type?: string;
    data?: {
      object?: {
        invoice?: { subscription_id?: string };
        subscription?: { id?: string; status?: string };
      };
    };
  };
  try {
    event = JSON.parse(raw);
  } catch {
    return c.json({ error: "bad json" }, 400);
  }
  const eventId = event.event_id;
  const type = event.type ?? "";
  if (!eventId) return c.json({ error: "no event id" }, 400);
  // Claim the event_id atomically BEFORE any await or side effect: of concurrent duplicate
  // deliveries exactly one wins the INSERT; the rest ack 200 and do nothing. On failure the
  // claim is released so Square's retry is processed. (BILL-3)
  if (!claimBillingEvent(controlDb, eventId, type)) return c.json({ ok: true });
  const obj = event.data?.object ?? {};
  try {
    if (type === "invoice.payment_made") {
      const subId = obj.invoice?.subscription_id;
      // applySquareInvoicePaid returns false when the subscription maps to no known
      // tenant — release the claim and return 5xx so Square retries rather than
      // permanently dropping a paid invoice for a not-yet-persisted subscription. (BILL-1)
      if (subId && !(await applySquareInvoicePaid(subId))) {
        console.error(
          `[carbon] webhook: paid invoice for unknown subscription ${subId} — asking Square to retry`,
        );
        releaseBillingEvent(controlDb, eventId);
        return c.json({ error: "unknown subscription" }, 503); // 5xx → Square retries
      }
    } else if (type === "invoice.payment_failed") {
      const tId = obj.invoice?.subscription_id
        ? tenantBySquareSub(obj.invoice.subscription_id)
        : null;
      if (tId) setSubscriptionStatus(controlDb, tId, "past_due");
    } else if (type === "subscription.updated") {
      const s = obj.subscription;
      if (s?.id && (s.status === "CANCELED" || s.status === "DEACTIVATED")) {
        const tId = tenantBySquareSub(s.id);
        if (tId)
          setSubscriptionStatus(controlDb, tId, "canceled", {
            canceledAt: new Date().toISOString(),
          });
      }
    }
  } catch (e) {
    try {
      releaseBillingEvent(controlDb, eventId);
    } catch (re) {
      console.error("[carbon] webhook: failed to release event claim:", re);
    }
    console.error("[carbon] webhook handling failed:", e);
    return c.json({ error: "handling failed" }, 500); // 5xx → Square retries
  }
  return c.json({ ok: true });
});

// Self-service signup, step 1: stage the workspace + email a one-time code. The tenant
// is NOT created yet — only on /signup/verify once the email is proven.
host.post("/signup/start", async (c) => {
  const ip = clientIp(c);
  if (!signupAllowed(ip))
    return c.json({ error: "too many signups, try later" }, 429);
  const b = (await c.req.json().catch(() => ({}))) as {
    email?: string;
    subdomain?: string;
    adminUsername?: string;
    adminPassword?: string;
    displayName?: string;
    /** True when the user explicitly clicked Resend — bypasses the short dedup window. */
    resend?: boolean;
  };
  const email = b.email?.trim().toLowerCase() || "";
  if (!email) return c.json({ error: "email required" }, 400);
  if (!b.adminUsername || !b.adminPassword) {
    return c.json({ error: "adminUsername and adminPassword required" }, 400);
  }

  // Concurrent duplicate POSTs (double-click / browser retry): only one may send.
  if (signupInFlight.has(email)) {
    return c.json({ pending: true, email, deduped: true }, 201);
  }

  // Recent pending for this email + not an explicit resend → treat as idempotent
  // retry and skip a second delivery of the same verification email.
  if (!b.resend) {
    const existing = getPendingSignup(controlDb, email);
    if (
      existing &&
      Date.now() - Date.parse(existing.created_at) < SIGNUP_DEDUP_MS
    ) {
      return c.json({ pending: true, email, deduped: true }, 201);
    }
  }

  if (!hitAllowed(emailStartHits, email, SIGNUP_PER_EMAIL_HOUR)) {
    return c.json(
      { error: "too many codes requested for this email, try later" },
      429,
    );
  }
  signupInFlight.add(email);
  try {
    const { code } = createPendingSignup(controlDb, {
      email,
      subdomain: b.subdomain,
      displayName: b.displayName,
      adminUsername: b.adminUsername,
      adminPassword: b.adminPassword,
    });
    await sendOtcCode(email, code);
    return c.json({ pending: true, email }, 201);
  } catch (e) {
    // Log the detail server-side; return a stable code — the thrown message can carry
    // internal (e.g. email-provider) error bodies. (API-3)
    console.error("[carbon] signup/start failed:", e);
    return c.json({ error: "signup_failed" }, 400);
  } finally {
    signupInFlight.delete(email);
  }
});

// Self-service signup, step 2: verify the code, then provision the workspace with a
// trial expiry. The pending row is kept if provisioning fails so the user can retry.
host.post("/signup/verify", async (c) => {
  const ip = clientIp(c);
  if (!hitAllowed(verifyHits, ip, VERIFY_PER_IP_HOUR)) {
    return c.json({ error: "too many attempts, try later" }, 429);
  }
  const b = (await c.req.json().catch(() => ({}))) as {
    email?: string;
    code?: string;
  };
  if (!b.email || !b.code)
    return c.json({ error: "email and code required" }, 400);
  const result = verifyPendingSignup(controlDb, b.email, String(b.code));
  if (!result.ok) return c.json({ error: result.error }, 400);
  const p = result.pending;
  try {
    const rec = provisionTenant(controlDb, TENANTS_DIR, {
      subdomain: p.subdomain ?? undefined,
      adminUsername: p.admin_username,
      adminPasswordHash: p.password_hash,
      displayName: p.display_name ?? undefined,
      adminEmail: p.email,
      // SIGNUP_REQUIRE_APPROVAL=1 holds new workspaces in 'provisional' until a host
      // admin/payment hook flips them to 'active' (still routable, seam for billing).
      status:
        process.env.SIGNUP_REQUIRE_APPROVAL === "1" ? "provisional" : "active",
      expiresAt: new Date(
        Date.now() + SIGNUP_TRIAL_DAYS * 86_400_000,
      ).toISOString(),
    });
    deletePendingSignup(controlDb, p.id);
    return c.json(
      {
        subdomain: rec.subdomain,
        url: tenantUrl(rec.subdomain),
        status: rec.status,
      },
      201,
    );
  } catch (e) {
    // Keep the pending row so the user can retry (e.g. pick a free subdomain). Log the
    // detail server-side; return a stable code rather than the raw thrown message. (API-3)
    console.error("[carbon] signup/verify provisioning failed:", e);
    return c.json({ error: "provision_failed" }, 400);
  }
});

// ----- self-service workspace deletion (public, email-OTC verified) ----------
// Reachable without a session: identity is proven by receiving the workspace's
// contact email, not by being signed in. Mirrors the signup OTC flow in reverse.

/** Resolve a deletable workspace whose contact email matches `email`, else null.
 *  The default/self-host tenant has no control-plane row, so it is never deletable. */
function deletableTenant(
  workspace: string,
  email: string,
): TenantRecord | null {
  const sub = workspace.trim().toLowerCase();
  if (!sub) return null;
  const rec = getTenantBySubdomain(controlDb, sub);
  if (!rec || rec.status === "deleted") return null;
  if (
    !rec.admin_email ||
    rec.admin_email.trim().toLowerCase() !== email.trim().toLowerCase()
  ) {
    return null;
  }
  return rec;
}

/** Build the portable `carbon-backup` bundle for a workspace: the SQLite bytes plus
 *  every attachment blob, base64-encoded — the same format the web Import accepts. */
function buildWorkspaceBundle(rec: TenantRecord): string {
  // Fold the WAL into the main db file so the on-disk bytes are current before we read
  // them (the tenant may have unflushed writes). Best-effort: skip if not loadable.
  try {
    registry
      .getCtx(rec.subdomain)
      ?.db.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } catch {
    /* not loaded / locked — fall back to whatever is on disk */
  }
  const blobs: Record<string, string> = {};
  try {
    for (const name of readdirSync(rec.blobs_dir)) {
      try {
        blobs[name] = readFileSync(join(rec.blobs_dir, name)).toString(
          "base64",
        );
      } catch {
        /* file vanished mid-scan — skip */
      }
    }
  } catch {
    /* no blobs dir yet */
  }
  return JSON.stringify({
    format: "carbon-backup",
    version: 1,
    exported_at: new Date().toISOString(),
    db: readFileSync(rec.db_path).toString("base64"),
    blobs,
  });
}

// Step 1: stage a deletion + email a one-time code — but only if the workspace exists
// and the supplied email is its contact address. Always answers 200 with the same
// generic body so the endpoint can't be used to probe which workspaces/emails exist.
host.post("/delete/start", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as {
    workspace?: string;
    email?: string;
  };
  const workspace = (b.workspace ?? "").trim().toLowerCase();
  const email = (b.email ?? "").trim().toLowerCase();
  const generic = { ok: true } as const;
  if (!workspace || !email)
    return c.json({ error: "workspace and email required" }, 400);
  if (!hitAllowed(deleteStartHits, workspace, DELETE_START_PER_WS_HOUR)) {
    return c.json(
      { error: "too many codes requested for this workspace, try later" },
      429,
    );
  }
  const rec = deletableTenant(workspace, email);
  if (!rec) return c.json(generic); // no match — say nothing, send nothing
  try {
    const { code } = createPendingDelete(controlDb, {
      tenantId: rec.id,
      email: rec.admin_email!,
    });
    await sendDeleteOtcCode(rec.admin_email!, code, rec.subdomain);
  } catch (e) {
    console.error("[carbon] delete/start failed:", e);
  }
  return c.json(generic);
});

// Step 2: verify the code, returning a short-lived token that authorizes the export
// and the final delete. The workspace+email must still match (the code alone is scoped
// to the tenant, but re-checking keeps the contract obvious and tolerates email reuse).
host.post("/delete/verify", async (c) => {
  const ip = clientIp(c);
  if (!hitAllowed(deleteVerifyHits, ip, DELETE_VERIFY_PER_IP_HOUR)) {
    return c.json({ error: "too many attempts, try later" }, 429);
  }
  const b = (await c.req.json().catch(() => ({}))) as {
    workspace?: string;
    email?: string;
    code?: string;
  };
  if (!b.workspace || !b.email || !b.code) {
    return c.json({ error: "workspace, email and code required" }, 400);
  }
  const rec = deletableTenant(b.workspace, b.email);
  if (!rec) return c.json({ error: "invalid_code" }, 400);
  const result = verifyPendingDelete(controlDb, rec.id, String(b.code));
  if (!result.ok) return c.json({ error: result.error }, 400);
  return c.json({ token: result.token });
});

// Download a full backup of the workspace. Authorized by the verified delete token, so
// the same proof-of-email that allows deletion lets the owner take their data first.
host.post("/delete/export", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as { token?: string };
  const row = resolveDeleteToken(controlDb, b.token ?? "");
  if (!row)
    return c.json({ error: "session expired — request a new code" }, 401);
  const rec = getTenantById(controlDb, row.tenant_id);
  if (!rec || rec.status === "deleted")
    return c.json({ error: "workspace not found" }, 404);
  const bundle = buildWorkspaceBundle(rec);
  return new Response(bundle, {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="carbon-${rec.subdomain}-backup.json"`,
    },
  });
});

// Step 3: permanently delete the workspace (and its data dir). Irreversible.
host.post("/delete/confirm", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as { token?: string };
  const row = resolveDeleteToken(controlDb, b.token ?? "");
  if (!row)
    return c.json({ error: "session expired — request a new code" }, 401);
  const rec = getTenantById(controlDb, row.tenant_id);
  deletePendingDelete(controlDb, row.id);
  if (!rec || rec.status === "deleted") return c.json({ ok: true }); // already gone
  registry.evict(rec.id); // close the open handle before removing files
  deleteTenant(controlDb, rec.id);
  return c.json({ ok: true });
});

host.use("/tenants", hostAdminAuth(controlDb, { clientIp }));
host.use("/tenants/*", hostAdminAuth(controlDb, { clientIp }));

host.get("/tenants", (c) =>
  c.json({
    tenants: listTenants(controlDb).map((t) => ({
      ...t,
      url: tenantUrl(t.subdomain),
    })),
  }),
);

host.post("/tenants", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as {
    subdomain?: string;
    adminUsername?: string;
    adminPassword?: string;
    displayName?: string;
    plan?: string;
  };
  if (!b.adminUsername || !b.adminPassword) {
    return c.json({ error: "adminUsername and adminPassword required" }, 400);
  }
  try {
    const rec = provisionTenant(controlDb, TENANTS_DIR, {
      subdomain: b.subdomain,
      adminUsername: b.adminUsername,
      adminPassword: b.adminPassword,
      displayName: b.displayName,
      plan: b.plan,
    });
    return c.json({ ...rec, url: tenantUrl(rec.subdomain) }, 201);
  } catch (e) {
    // Log the detail server-side; return a stable code rather than the raw thrown
    // message (avoids leaking internal provisioning errors). (API-3)
    console.error("[carbon] tenant provisioning failed:", e);
    return c.json({ error: "provision_failed" }, 400);
  }
});

host.patch("/tenants/:id", async (c) => {
  const id = c.req.param("id");
  if (!getTenantById(controlDb, id)) return c.json({ error: "not found" }, 404);
  const b = (await c.req.json().catch(() => ({}))) as {
    status?: "active" | "provisional" | "suspended";
    plan?: string | null;
    expiresAt?: string | null; // "Set Expiry" — when the workspace locks (null = never)
    locked?: boolean; // "Lock"/"Unlock" — manual operator lock (soft gate, still resolves)
    blobQuotaMb?: number | null; // storage cap in MB (null = server default, 0 = unlimited)
    dbQuotaMb?: number | null; // database cap in MB (null = server default, 0 = unlimited)
    maxUsers?: number | null; // human-user cap (null = server default, 0 = unlimited)
    allowPrivateEndpoints?: boolean; // let this workspace's agents reach private/LAN hosts
    hostLmAvailable?: boolean; // let this workspace select the host-shared LM
    federationMode?: "off" | "intra_server" | "cross_server" | null; // Gate 1 override (null = env default)
  };
  if (b.status) {
    setTenantStatus(controlDb, id, b.status);
    if (b.status === "suspended") registry.evict(id); // stop serving immediately
    // Note: a locked tenant is NOT evicted — it must stay loadable to serve the gate.
  }
  if ("plan" in b) setTenantPlan(controlDb, id, b.plan ?? null);
  if ("expiresAt" in b) setTenantExpiry(controlDb, id, b.expiresAt ?? null);
  if ("locked" in b) setTenantLock(controlDb, id, !!b.locked);
  if ("blobQuotaMb" in b) {
    setTenantBlobQuota(
      controlDb,
      id,
      b.blobQuotaMb == null
        ? null
        : Math.max(0, Math.round(b.blobQuotaMb)) * 1024 * 1024,
    );
  }
  if ("dbQuotaMb" in b) {
    setTenantDbQuota(
      controlDb,
      id,
      b.dbQuotaMb == null
        ? null
        : Math.max(0, Math.round(b.dbQuotaMb)) * 1024 * 1024,
    );
  }
  if ("maxUsers" in b) {
    setTenantMaxUsers(
      controlDb,
      id,
      b.maxUsers == null ? null : Math.max(0, Math.round(b.maxUsers)),
    );
  }
  if ("allowPrivateEndpoints" in b) {
    setTenantAllowPrivate(controlDb, id, !!b.allowPrivateEndpoints);
  }
  if ("hostLmAvailable" in b) {
    setTenantHostLmAvailable(controlDb, id, !!b.hostLmAvailable);
  }
  if ("federationMode" in b) {
    const m = b.federationMode;
    setTenantFederationMode(
      controlDb,
      id,
      m === "off" || m === "intra_server" || m === "cross_server" ? m : null,
    );
  }
  return c.json({ ...getTenantById(controlDb, id) });
});

host.delete("/tenants/:id", (c) => {
  const id = c.req.param("id");
  if (!getTenantById(controlDb, id)) return c.json({ error: "not found" }, 404);
  registry.evict(id); // close the open handle before removing files
  deleteTenant(controlDb, id);
  return c.json({ ok: true });
});

host.get("/tenants/:id/usage", (c) => {
  const id = c.req.param("id");
  const rec = getTenantById(controlDb, id);
  if (!rec) return c.json({ error: "not found" }, 404);
  const ctx = registry.getCtx(rec.subdomain);
  const users = ctx ? listUsers(ctx.db).length : 0;
  const humanUsers = ctx
    ? listUsers(ctx.db).filter((u) => !u.is_bot).length
    : 0;
  const lastActivity = ctx
    ? (ctx.db.get<{ m: string | null }>(
        "SELECT MAX(updated_at) AS m FROM items",
      )?.m ?? null)
    : null;
  const lastSignIn = ctx
    ? (ctx.db.get<{ m: string | null }>(
        "SELECT MAX(created_at) AS m FROM sessions",
      )?.m ?? null)
    : null;
  const taskCount = ctx
    ? (ctx.db.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM items WHERE type = 'task'",
      )?.n ?? 0)
    : 0;
  let dbBytes = 0;
  try {
    dbBytes = statSync(rec.db_path).size;
  } catch {
    /* file may not exist yet */
  }
  const blobBytes = blobsDirBytes(rec.blobs_dir);
  return c.json({
    id,
    subdomain: rec.subdomain,
    users,
    humanUsers,
    maxUsers: effectiveMaxUsers(rec),
    dbBytes,
    lastActivity,
    lastSignIn,
    taskCount,
    blobBytes,
    blobQuota: effectiveBlobQuota(rec),
    dbQuota: effectiveDbQuota(rec),
  });
});

app.route("/host", host);

// ----- Telegram webhook (per-server, outside tenant dispatch) ----------------
// Telegram POSTs updates here. The bot maps the chat → (workspace, user) via the control DB,
// so this is a single server-level endpoint, not per-subdomain. When the bot/webhook is
// enabled the secret is mandatory (fail closed) and compared with timingSafeEqual.
app.use("/telegram/webhook", jsonBodyLimit);
app.post("/telegram/webhook", async (c) => {
  const webhookEnabled = !!(TELEGRAM_BOT_TOKEN && TELEGRAM_WEBHOOK_URL);
  if (webhookEnabled && !TELEGRAM_WEBHOOK_SECRET) {
    console.error(
      "[carbon] telegram webhook rejected: TELEGRAM_WEBHOOK_SECRET unset",
    );
    return c.json({ error: "forbidden" }, 403);
  }
  if (TELEGRAM_WEBHOOK_SECRET) {
    const got = c.req.header("x-telegram-bot-api-secret-token") ?? "";
    const expected = Buffer.from(TELEGRAM_WEBHOOK_SECRET);
    const actual = Buffer.from(got);
    if (
      expected.length !== actual.length ||
      !timingSafeEqual(expected, actual)
    ) {
      return c.json({ error: "forbidden" }, 403);
    }
  } else if (TELEGRAM_BOT_TOKEN) {
    // Token set but no webhook URL/secret — do not accept unauthenticated posts.
    return c.json({ error: "forbidden" }, 403);
  }
  if (!telegramBot) return c.json({ ok: true }); // bot disabled / not ready yet — Telegram retries
  const update = await c.req.json().catch(() => null);
  if (update) {
    // Don't make Telegram wait on the LLM round-trip; process after responding.
    void telegramBot
      .handle(update)
      .catch((e) => console.error("[carbon] telegram handle error:", e));
  }
  return c.json({ ok: true });
});

// ----- tenant dispatch: forward /api/* to the per-subdomain tenant app -------

// A2: global in-flight gate across ALL tenants' /api traffic. Rejects with 429 once the
// server is at capacity so a burst can't queue unbounded work.
const globalGate = new ConcurrencyGate(MAX_CONCURRENT_REQUESTS);
// A2: one in-flight gate per tenant, keyed by the stable per-tenant ctx (the registry
// caches one ctx per tenant id, so the WeakMap key is stable and prunes on eviction).
const tenantGates = new WeakMap<TenantCtx, ConcurrencyGate>();
function tenantGate(ctx: TenantCtx): ConcurrencyGate {
  let g = tenantGates.get(ctx);
  if (!g) {
    g = new ConcurrencyGate(TENANT_MAX_CONCURRENT);
    tenantGates.set(ctx, g);
  }
  return g;
}

/** 429 with a Retry-After hint: the actionable "slow down, then retry" response. */
function rateLimited(
  c: Context,
  scope: "global" | "tenant" | "user" | "sync",
  retryAfterMs: number,
): Response {
  const res = c.json(
    { error: "rate_limited", scope, retry_after_ms: retryAfterMs },
    429,
  );
  res.headers.set(
    "Retry-After",
    String(Math.max(1, Math.ceil(retryAfterMs / 1000))),
  );
  return res;
}

app.all("/api/*", async (c) => {
  const subdomain = subdomainFromHost(c.req.header("host"), BASE_DOMAIN);

  // A2: global concurrency bound (all tenants). Held for the full request, incl. async
  // handlers (we await the forwarded fetch before releasing).
  if (!globalGate.tryEnter()) return rateLimited(c, "global", 1000);
  try {
    // Lock gate (soft): a locked workspace still resolves and serves reads + billing so
    // the admin can renew, but every mutation/sync is refused. Checked here (not inside
    // the cached tenant app) because lock state is time-varying and lives in control.db.
    // The default tenant (subdomain === null) has no control-plane row and never locks.
    if (subdomain !== null) {
      const rec = getTenantBySubdomain(controlDb, subdomain);
      if (rec && tenantLockState(rec) === "locked") {
        const path = c.req.path;
        const isBilling =
          path === "/api/billing" || path.startsWith("/api/billing/");
        if (!isBilling && c.req.method !== "GET") {
          return c.json(
            { error: "workspace_locked", expiresAt: rec.expires_at },
            403,
          );
        }
      }
    }
    const tApp = registry.getApp(subdomain);
    if (!tApp) return c.json({ error: "unknown workspace" }, 404);
    // Stamp a trusted client IP for tenant-side rate limits (overwrite any client value).
    const headers = new Headers(c.req.raw.headers);
    headers.set(CARBON_REAL_IP_HEADER, clientIp(c));
    const req = new Request(c.req.raw, { headers });

    // A2: per-tenant concurrency bound — isolates a noisy workspace from its neighbors
    // (a single tenant can at most fill its own slice of the global pool).
    const ctx = registry.getCtx(subdomain);
    const tGate = ctx ? tenantGate(ctx) : null;
    if (tGate && !tGate.tryEnter()) return rateLimited(c, "tenant", 1000);
    try {
      return await tApp.fetch(req);
    } finally {
      tGate?.exit();
    }
  } finally {
    globalGate.exit();
  }
});

// ----- static SPA -----------------------------------------------------------

const staticRoot = resolve(STATIC_DIR);
if (existsSync(staticRoot)) {
  app.route(
    "/",
    landingRoutes({
      root: staticRoot,
      baseDomain: BASE_DOMAIN || "",
      appHost: APP_HOST,
      isApex: (host) => {
        if (!BASE_DOMAIN) return false;
        const label = hostLabel(host, BASE_DOMAIN);
        return (
          label !== APP_HOST &&
          (label === null || RESERVED_SUBDOMAINS.has(label))
        );
      },
    }),
  );
  app.use("/*", serveStatic({ root: STATIC_DIR }));
  app.get("/*", serveStatic({ path: `${STATIC_DIR}/index.html` }));
  console.log(`[carbon] serving web from ${staticRoot}`);
}

if (IS_ENTRY) {
  const server = serve({ fetch: app.fetch, port: PORT }, (info) => {
    console.log(`[carbon] listening on http://localhost:${info.port}`);
  });
  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `[carbon] port ${PORT} is already in use — another Carbon server is probably running. ` +
          `Stop it, or set PORT to a free port.`,
      );
      process.exit(1);
    }
    throw err;
  });
}
