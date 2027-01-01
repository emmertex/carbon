import { getServerConfig, authHeaders, localTimezone, type CurrentUser } from './config';

function url(path: string): string {
  return getServerConfig().url.replace(/\/$/, '') + path;
}

/** Pull the server's `{error}` message off a failed response, falling back to status. */
async function errMsg(res: Response, fallback: string): Promise<string> {
  const msg = ((await res.json().catch(() => ({}))) as { error?: string }).error;
  return msg || `${fallback}: ${res.status}`;
}

export async function adminListUsers(): Promise<CurrentUser[]> {
  const res = await fetch(url('/api/users'), { headers: authHeaders(getServerConfig()) });
  if (!res.ok) throw new Error(`list users failed: ${res.status}`);
  return ((await res.json()) as { users: CurrentUser[] }).users;
}

export async function adminCreateUser(input: {
  username: string;
  password: string;
  displayName?: string;
  role?: 'admin' | 'member';
  email?: string;
}): Promise<void> {
  const res = await fetch(url('/api/admin/users'), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; limit?: number };
    if (body.error === 'workspace_user_limit') {
      throw new Error(
        `This workspace has reached its limit of ${body.limit} users. Ask your host admin to raise it.`,
      );
    }
    throw new Error(body.error || `create failed: ${res.status}`);
  }
}

export async function adminUpdateUser(
  id: string,
  patch: {
    role?: 'admin' | 'member';
    password?: string;
    displayName?: string;
    email?: string | null;
  },
): Promise<void> {
  const res = await fetch(url(`/api/admin/users/${id}`), {
    method: 'PATCH',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'update failed'));
}

/** One-use recovery code for a locked-out user (shown once). */
export async function adminIssueRecoveryCode(id: string): Promise<string> {
  const res = await fetch(url(`/api/admin/users/${id}/recovery-code`), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'could not issue recovery code'));
  return ((await res.json()) as { code: string }).code;
}

export async function adminResetMfa(id: string): Promise<void> {
  const res = await fetch(url(`/api/admin/users/${id}/reset-mfa`), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'reset mfa failed'));
}

export async function adminResetTrust(id: string): Promise<void> {
  const res = await fetch(url(`/api/admin/users/${id}/reset-trust`), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'reset trust failed'));
}

export async function adminDeleteUser(id: string): Promise<void> {
  const res = await fetch(url(`/api/admin/users/${id}`), {
    method: 'DELETE',
    headers: authHeaders(getServerConfig()),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'delete failed'));
}

// ----- API tokens -----------------------------------------------------------

export interface ApiToken {
  id: string;
  user_id: string;
  name: string;
  scopes: string[];
  project_ids: string[] | null;
  expires_at: string | null;
  created_at: string;
  last_used_at: string | null;
}

export async function adminListTokens(): Promise<{ tokens: ApiToken[]; membersAllowed: boolean }> {
  const res = await fetch(url('/api/keys'), { headers: authHeaders(getServerConfig()) });
  if (!res.ok) throw new Error(await errMsg(res, 'Could not load API keys'));
  return res.json();
}

export async function updateTokenPermissions(id: string, permissions: {
  scopes: string[];
  projectIds: string[] | null;
}): Promise<void> {
  const res = await fetch(url(`/api/keys/${encodeURIComponent(id)}`), {
    method: 'PATCH',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify(permissions),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'Could not update key permissions'));
}

/** Returns the plaintext token (shown only once). */
export async function adminCreateToken(input: {
  name: string;
  scopes: string[];
  expiresAt?: string | null;
  projectIds?: string[] | null;
}): Promise<string> {
  const res = await fetch(url('/api/keys'), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'Could not create key'));
  return ((await res.json()) as { token: string }).token;
}

export async function adminRevokeToken(id: string): Promise<void> {
  const res = await fetch(url(`/api/keys/${id}`), {
    method: 'DELETE',
    headers: authHeaders(getServerConfig()),
  });
  if (!res.ok) throw new Error(`revoke failed: ${res.status}`);
}

// ----- LLM agents -----------------------------------------------------------

// Sentinel id for the host-operator-provided shared model (see apps/server/src/host-lm.ts).
// Not a real agents row — synthesized server-side and read-only in the UI.
export const HOST_LM_AGENT_ID = '__host_lm__';

export type AgentKind = 'openai' | 'anthropic' | 'webhook';

export interface Agent {
  id: string;
  user_id: string;
  name: string;
  kind: AgentKind;
  endpoint: string | null;
  model: string | null;
  system_prompt: string | null;
  enabled: boolean;
}

export async function adminListAgents(): Promise<Agent[]> {
  const res = await fetch(url('/api/admin/agents'), { headers: authHeaders(getServerConfig()) });
  if (!res.ok) throw new Error(`list agents failed: ${res.status}`);
  return ((await res.json()) as { agents: Agent[] }).agents;
}

/** Returns a one-time API token for webhook (agentic) agents, if issued. */
export async function adminCreateAgent(input: {
  name: string;
  username: string;
  kind: AgentKind;
  endpoint?: string;
  apiKey?: string;
  model?: string;
  systemPrompt?: string;
}): Promise<{ token?: string }> {
  const res = await fetch(url('/api/admin/agents'), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const msg = ((await res.json().catch(() => ({}))) as { error?: string }).error;
    throw new Error(msg || `create failed: ${res.status}`);
  }
  return (await res.json()) as { token?: string };
}

export async function adminUpdateAgent(
  id: string,
  patch: Partial<{
    kind: AgentKind;
    endpoint: string;
    apiKey: string;
    model: string;
    systemPrompt: string;
    enabled: boolean;
  }>,
): Promise<void> {
  const res = await fetch(url(`/api/admin/agents/${id}`), {
    method: 'PATCH',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`update failed: ${res.status}`);
}

/** Issue a task-API key for an agent's bot user (shown once). */
export async function adminIssueAgentKey(id: string): Promise<string> {
  const res = await fetch(url(`/api/admin/agents/${id}/keys`), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
  });
  if (!res.ok) throw new Error(`issue key failed: ${res.status}`);
  return ((await res.json()) as { token: string }).token;
}

export async function adminTestAgent(id: string): Promise<{ ok: boolean; message: string }> {
  const res = await fetch(url(`/api/admin/agents/${id}/test`), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
  });
  return (await res.json()) as { ok: boolean; message: string };
}

export async function adminDeleteAgent(id: string): Promise<void> {
  const res = await fetch(url(`/api/admin/agents/${id}`), {
    method: 'DELETE',
    headers: authHeaders(getServerConfig()),
  });
  if (!res.ok) throw new Error(`delete failed: ${res.status}`);
}

// ----- natural-language commands (Stage 2) ----------------------------------

export interface NlConfig {
  enabled: boolean;
  keywords: string[];
}

/** Public config the Add box uses to decide when to trigger (any authed user). */
export async function getNlConfig(): Promise<NlConfig> {
  const res = await fetch(url('/api/agent/config'), { headers: authHeaders(getServerConfig()) });
  if (!res.ok) throw new Error(`nl config failed: ${res.status}`);
  return (await res.json()) as NlConfig;
}

/** A share/assign action the assistant proposed that is parked until the user confirms it. */
export interface PendingAction {
  tool: 'share' | 'assign';
  args: Record<string, unknown>;
  /** Human-readable sentence describing exactly what a confirmation will do. */
  description: string;
}

/** A tool call an earlier turn of the command already executed (echoed back on the confirm
 *  re-send so the server skips re-applying it). */
export interface ExecutedCall {
  tool: string;
  args: Record<string, unknown>;
}

export interface CommandReply {
  reply: string;
  executed?: ExecutedCall[];
  usage?: { input: number; output: number };
  /** Parked share/assign actions awaiting the user's confirmation. */
  pending?: PendingAction[];
}

/** What a confirm re-send carries: the parked actions to apply (echoed verbatim) plus the
 *  mutations the first turn already performed (so they aren't duplicated). */
export interface CommandConfirm {
  confirm: PendingAction[];
  skip: ExecutedCall[];
}

/** Run a natural-language command server-side (acts as the signed-in user). On the confirm
 *  re-send, pass the `pending` + `executed` values from the first response verbatim. */
export async function runCommand(
  text: string,
  currentProjectId?: string | null,
  confirmed?: CommandConfirm,
): Promise<CommandReply> {
  const res = await fetch(url('/api/agent/command'), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify({
      text,
      timezone: localTimezone(),
      currentProjectId: currentProjectId ?? undefined,
      ...(confirmed ? { confirm: confirmed.confirm, skip: confirmed.skip } : {}),
    }),
  });
  if (res.status === 503) throw new Error('AI commands are not set up. Configure one in Settings → AI agents.');
  if (!res.ok) throw new Error(await errMsg(res, 'command failed'));
  return (await res.json()) as CommandReply;
}

// ----- Telegram (per-user account linking) ---------------------------------

export interface TelegramStatus {
  /** The server has a bot configured (TELEGRAM_BOT_TOKEN set). */
  enabled: boolean;
  botUsername: string | null;
  /** Present when this user's account is already linked to a chat. */
  link: { username: string | null } | null;
}

/** Telegram link status for the signed-in user (any authed user). */
export async function getTelegramStatus(): Promise<TelegramStatus> {
  const res = await fetch(url('/api/telegram'), { headers: authHeaders(getServerConfig()) });
  if (!res.ok) throw new Error(await errMsg(res, 'telegram status failed'));
  return (await res.json()) as TelegramStatus;
}

/** Issue a one-time code the user sends to the bot to link this account. */
export async function createTelegramCode(): Promise<{
  code: string;
  expiresAt: string;
  botUsername: string | null;
}> {
  const res = await fetch(url('/api/telegram/code'), {
    method: 'POST',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify({ timezone: localTimezone() }),
  });
  if (res.status === 503) throw new Error('The Telegram bot is not configured on this server.');
  if (!res.ok) throw new Error(await errMsg(res, 'could not create code'));
  return (await res.json()) as { code: string; expiresAt: string; botUsername: string | null };
}

/** Disconnect this user's Telegram chat. */
export async function deleteTelegramLink(): Promise<void> {
  const res = await fetch(url('/api/telegram'), {
    method: 'DELETE',
    headers: authHeaders(getServerConfig()),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'could not unlink'));
}

export interface NlSettings {
  agent_id: string | null;
  keywords: string[];
  enabled: boolean;
}

export async function adminGetNlSettings(): Promise<NlSettings> {
  const res = await fetch(url('/api/admin/nl-settings'), { headers: authHeaders(getServerConfig()) });
  if (!res.ok) throw new Error(`nl settings failed: ${res.status}`);
  return (await res.json()) as NlSettings;
}

export async function adminSetNlSettings(patch: Partial<NlSettings>): Promise<NlSettings> {
  const res = await fetch(url('/api/admin/nl-settings'), {
    method: 'PATCH',
    headers: authHeaders(getServerConfig()),
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(await errMsg(res, 'save failed'));
  return (await res.json()) as NlSettings;
}

export interface UsageTotals {
  calls: number;
  input_tokens: number;
  output_tokens: number;
}

export async function adminGetNlUsage(): Promise<{
  total: UsageTotals;
  byKind: Record<string, UsageTotals>;
}> {
  const res = await fetch(url('/api/admin/nl-usage'), { headers: authHeaders(getServerConfig()) });
  if (!res.ok) throw new Error(`nl usage failed: ${res.status}`);
  return (await res.json()) as { total: UsageTotals; byKind: Record<string, UsageTotals> };
}

export async function setMemberKeyPolicy(membersAllowed: boolean): Promise<void> {
  const res = await fetch(url('/api/admin/key-policy'), { method: 'PUT', headers: authHeaders(getServerConfig()), body: JSON.stringify({ membersAllowed }) });
  if (!res.ok) throw new Error('Could not update key policy');
}
