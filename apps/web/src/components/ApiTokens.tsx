import { useEffect, useState } from 'react';
import { Trash2, KeyRound, Copy, Check } from 'lucide-react';
import {
  adminListTokens, updateTokenPermissions, setMemberKeyPolicy,
  adminCreateToken,
  adminRevokeToken,
  type ApiToken,
} from '@/lib/admin';
import { useStore } from '@/lib/store';
import { useQuery } from '@/hooks/useQuery';
import { getProjects } from '@carbon/core';
import { cn } from '@/lib/cn';
import { SettingsSection } from './settings/SettingsSection';
import { ErrorText, Card, btnPrimary, btnSecondary, btnIcon, inputCls } from './settings/controls';
import { useSavedFlash } from './settings/useSavedFlash';

const ALL_SCOPES = ['tasks:read', 'tasks:write', 'inbox:write'];

export function ApiTokens() {
  const isAdmin = useStore((s) => s.currentUser?.role === 'admin');
  const [membersAllowed, setMembersAllowed] = useState<boolean | null>(null);
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const canExpand = isAdmin || membersAllowed === true;
  const [created, setCreated] = useState<string | null>(null);
  const [copied, flashCopied] = useSavedFlash();
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    try {
      const result = await adminListTokens();
      setTokens(result.tokens);
      setMembersAllowed(result.membersAllowed);
    } catch (e) {
      setError(String(e));
    }
  }
  useEffect(() => {
    void reload();
  }, []);

  async function saved(secret?: string) {
    setError(null);
    setEditing(null);
    if (secret) setCreated(secret);
    else useStore.getState().showToast({ message: 'API key permissions updated' });
    await reload();
  }

  return (
    <SettingsSection
      id="api-tokens"
      title="Personal API keys"
      description={
        <>
          For integrations (Home Assistant, scripts) to read/create tasks. Send as
          <code className="mt-1 block w-fit max-w-full break-all rounded bg-surface-2 px-1 text-xs">
            Authorization: Bearer &lt;token&gt;
          </code>
        </>
      }
    >
      {isAdmin && <label className="mb-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="shrink-0 accent-accent" checked={membersAllowed === true} disabled={membersAllowed === null} onChange={async (e) => {
          try { await setMemberKeyPolicy(e.target.checked); await reload(); } catch (error) { setError(String(error)); }
        }} /> Allow members to create personal API keys
      </label>}
      {!isAdmin && membersAllowed === false && <p>Key creation is disabled by your administrator. You can still reduce permissions or revoke existing keys.</p>}
      {created && (
        <div className="mb-3 rounded-lg border border-accent bg-accent-soft p-3 text-sm">
          <p className="mb-1 font-medium text-accent">Copy this token now — it won't be shown again:</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-surface px-2 py-1 text-xs">{created}</code>
            <button
              onClick={() => {
                void navigator.clipboard.writeText(created);
                flashCopied();
              }}
              className="flex items-center gap-1 rounded-lg bg-accent px-2 py-1 text-xs font-medium text-accent-fg"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      <Card className="mb-3 divide-y divide-border">
        {tokens.length === 0 && (
          <p className="px-3 py-2 text-sm text-text-faint">No tokens yet.</p>
        )}
        {tokens.map((t) => (
          <div key={t.id} className="space-y-3 px-3 py-3 text-sm">
            <div className="flex items-start gap-3">
              <KeyRound size={15} className="mt-0.5 shrink-0 text-text-muted" />
              <div className="min-w-0 flex-1 space-y-1">
                <span className="block break-words font-medium">{t.name}</span>
                <span className="block break-words text-xs text-text-faint">{t.scopes.join(', ')}</span>
                <span className="block text-xs text-text-faint">{t.expires_at ? `expires ${new Date(t.expires_at).toLocaleDateString()}` : 'no expiry'} · {t.project_ids ? `${t.project_ids.length} project subtrees` : 'All Projects'}</span>
                <span className="text-xs text-text-faint">
                  {t.last_used_at ? `used ${new Date(t.last_used_at).toLocaleDateString()}` : 'never used'}
                </span>
              </div>
              <button type="button" className="max-w-24 text-xs font-medium text-accent hover:underline"
                aria-expanded={editing === t.id} aria-label={`Edit permissions for ${t.name}`}
                onClick={() => setEditing(editing === t.id ? null : t.id)}>
                Edit permissions
              </button>
              <button
                onClick={async () => {
                  if (window.confirm(`Revoke token "${t.name}"?`)) {
                    setError(null);
                    try {
                      await adminRevokeToken(t.id);
                      if (editing === t.id) setEditing(null);
                    } catch (err) {
                      setError(String(err));
                    }
                    await reload();
                  }
                }}
                className={cn(btnIcon, 'shrink-0 hover:text-danger')}
                title="Revoke"
              >
                <Trash2 size={15} />
              </button>
            </div>
            {editing === t.id && (
              <KeyForm token={t} canExpand={canExpand} onSaved={saved} onCancel={() => setEditing(null)} />
            )}
          </div>
        ))}
      </Card>

      {canExpand && !editing && <KeyForm canExpand={canExpand} onSaved={saved} />}

      <ErrorText className="mt-2">{error}</ErrorText>
    </SettingsSection>
  );
}

function KeyForm({ token, canExpand, onSaved, onCancel }: {
  token?: ApiToken;
  canExpand: boolean;
  onSaved: (secret?: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [scopes, setScopes] = useState(token?.scopes ?? ALL_SCOPES);
  const [allProjects, setAllProjects] = useState(token?.project_ids == null);
  const [projectIds, setProjectIds] = useState<string[]>(token?.project_ids ?? []);
  const projects = useQuery((db) => getProjects(db)) ?? [];
  const unavailable = projectIds.filter(id => !projects.some(p => p.id === id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invalidSelection = !allProjects &&
    (!projectIds.length || projectIds.length > 100 || unavailable.length > 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !scopes.length || invalidSelection) return;
    setSaving(true);
    setError(null);
    try {
      const permissions = { scopes, projectIds: allProjects ? null : projectIds };
      if (token) {
        await updateTokenPermissions(token.id, permissions);
        await onSaved();
      } else {
        const secret = await adminCreateToken({
          ...permissions, name, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        });
        setName('');
        setExpiresAt('');
        await onSaved(secret);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!token && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0 space-y-1.5 text-sm">
            <span className="block text-text-muted">Key name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100}
              placeholder="e.g. Home Assistant" className={cn(inputCls, 'w-full min-w-0')} />
          </label>
          <label className="min-w-0 space-y-1.5 text-sm">
            <span className="block text-text-muted">Expires <span className="text-xs text-text-faint">(optional)</span></span>
            <input aria-label="Key expiry" type="datetime-local" className={cn(inputCls, 'w-full min-w-0 max-w-full')}
              value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </label>
        </div>
      )}
      <fieldset disabled={saving} className="min-w-0">
        <legend className="mb-2 text-sm text-text-muted">Permissions</legend>
        <div className="flex flex-wrap gap-2">
          {ALL_SCOPES.map(scope => (
            <button key={scope} type="button" aria-pressed={scopes.includes(scope)}
              disabled={!canExpand && !token?.scopes.includes(scope)}
              onClick={() => setScopes(prev => prev.includes(scope) ? prev.filter(s => s !== scope) : [...prev, scope])}
              className={cn('rounded-full border px-2.5 py-1 text-xs disabled:opacity-50', scopes.includes(scope)
                ? 'border-accent bg-accent-soft text-accent' : 'border-border text-text-muted')}>
              {scope}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={saving} className="min-w-0 space-y-2 text-sm">
        <legend className="text-text-muted">Project access</legend>
        <label className="flex items-center gap-2">
          <input type="radio" className="accent-accent" name="projects" checked={allProjects}
            disabled={!canExpand && token?.project_ids != null} onChange={() => setAllProjects(true)} />
          All Projects
        </label>
        <p className="pl-5 text-xs text-text-faint">Includes Inbox and all current and future projects you can access.</p>
        <label className="flex items-center gap-2">
          <input type="radio" className="accent-accent" name="projects" checked={!allProjects}
            onChange={() => setAllProjects(false)} />
          Selected projects
        </label>
        {!allProjects && (
          <>
            <p className="text-xs text-text-muted">Choose 1–100 projects. Includes their subtasks. {projectIds.length} selected.</p>
            {unavailable.length > 0 && (
              <button type="button" className="text-accent" onClick={() => setProjectIds(ids => ids.filter(id => !unavailable.includes(id)))}>
                Remove unavailable projects ({unavailable.length}) to save
              </button>
            )}
            {projects.length > 0 ? (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-border p-2">
                {projects.map(p => (
                  <label key={p.id} className="flex items-start gap-2 rounded px-1 py-1.5 hover:bg-surface-2">
                    <input type="checkbox" className="mt-0.5 shrink-0 accent-accent" checked={projectIds.includes(p.id)}
                      disabled={!canExpand && token?.project_ids != null && !token.project_ids.includes(p.id)}
                      onChange={() => setProjectIds(ids => ids.includes(p.id) ? ids.filter(id => id !== p.id) : [...ids, p.id])} />
                    <span className="min-w-0 break-words">{p.title || 'Untitled project'}</span>
                  </label>
                ))}
              </div>
            ) : <p className="text-xs text-text-faint">No projects available.</p>}
          </>
        )}
      </fieldset>
      {token && <p className="text-xs text-text-muted">Changes apply immediately. Your existing token stays the same.</p>}
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving || (!token && (!name.trim() || !canExpand)) || !scopes.length || invalidSelection} className={btnPrimary}>
          {saving ? 'Saving…' : token ? 'Save permissions' : 'Create key'}
        </button>
        {token && <button type="button" className={btnSecondary} disabled={saving} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
