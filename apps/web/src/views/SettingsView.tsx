import { trial } from '@/lib/trial';
import { useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { getServerConfig, saveServerConfig, type ServerConfig } from '@/lib/config';
import { useStore } from '@/lib/store';
import { AdminUsers } from '@/components/AdminUsers';
import { Subscription } from '@/components/Subscription';
import { ApiTokens } from '@/components/ApiTokens';
import { Agents } from '@/components/Agents';
import { NlCommands } from '@/components/NlCommands';
import { Telegram } from '@/components/Telegram';
import { Reminders } from '@/components/Reminders';
import { HaPerson } from '@/components/HaPerson';
import { ThisDevice } from '@/components/ThisDevice';
import { Profile } from '@/components/Profile';
import { PlanningSettings } from '@/components/PlanningSettings';
import { InstallApp } from '@/components/InstallApp';
import { DataBackup } from '@/components/DataBackup';
import { AppearanceSection } from '@/components/settings/AppearanceSection';
import { FeaturesSection } from '@/components/settings/FeaturesSection';
import { GesturesSection } from '@/components/settings/GesturesSection';
import { RecipesSection } from '@/components/settings/RecipesSection';
import { SyncSection } from '@/components/settings/SyncSection';
import { SecuritySection } from '@/components/settings/SecuritySection';
import { FederationSection } from '@/components/settings/FederationSection';
import { IntegrationsDocs } from '@/components/settings/IntegrationsDocs';
import { AboutSection } from '@/components/settings/AboutSection';
import {
  SettingsNav,
  SettingsNavMobile,
  useActiveGroup,
  type NavGroup,
} from '@/components/settings/SettingsNav';

const GROUPS: NavGroup[] = [
  { id: 'general', label: 'General' },
  { id: 'tasks', label: 'Tasks & Planning' },
  { id: 'account', label: 'Account & Sync' },
  { id: 'federation', label: 'Federation' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'admin', label: 'Admin' },
  { id: 'about', label: 'About' },
];

/** Gating context evaluated per render and passed to each section's `show`. */
interface SettingsCtx {
  signedIn: boolean;
  isAdmin: boolean;
  hasServer: boolean;
}

interface SectionDef {
  id: string;
  group: string;
  show: (c: SettingsCtx) => boolean;
  render: () => ReactNode;
}

export function SettingsView() {
  const [cfg, setCfg] = useState<ServerConfig>(getServerConfig());
  const currentUser = useStore((s) => s.currentUser);

  function update(patch: Partial<ServerConfig>) {
    const next = { ...cfg, ...patch };
    setCfg(next);
    saveServerConfig(next);
  }

  const ctx: SettingsCtx = {
    signedIn: !!currentUser && !currentUser.open,
    isAdmin: currentUser?.role === 'admin',
    hasServer: !!cfg.url,
  };

  // One declarative list: ordering, grouping, and visibility all live here.
  const SECTIONS: SectionDef[] = [
    { id: 'appearance', group: 'general', show: () => true, render: () => <AppearanceSection /> },
    { id: 'features', group: 'general', show: () => true, render: () => <FeaturesSection /> },
    { id: 'gestures', group: 'general', show: () => true, render: () => <GesturesSection /> },
    { id: 'recipes', group: 'general', show: () => true, render: () => <RecipesSection /> },
    { id: 'planning', group: 'tasks', show: (c) => c.signedIn, render: () => <PlanningSettings /> },
    { id: 'profile', group: 'account', show: (c) => c.signedIn, render: () => <Profile /> },
    {
      id: 'sync',
      group: 'account',
      show: () => !trial,
      render: () => <SyncSection cfg={cfg} update={update} />,
    },
    {
      id: 'security',
      group: 'account',
      show: (c) => c.signedIn && c.hasServer,
      render: () => <SecuritySection />,
    },
    {
      id: 'subscription',
      group: 'account',
      show: (c) => c.isAdmin && c.hasServer,
      render: () => <Subscription />,
    },
    {
      id: 'federation',
      group: 'federation',
      show: (c) => c.signedIn && c.hasServer,
      render: () => <FederationSection />,
    },
    { id: 'data', group: 'account', show: () => true, render: () => <DataBackup /> },
    { id: 'reminders', group: 'notifications', show: () => true, render: () => <Reminders /> },
    {
      id: 'this-device',
      group: 'notifications',
      show: (c) => c.signedIn && c.hasServer,
      render: () => <ThisDevice />,
    },
    {
      id: 'ha-person',
      group: 'notifications',
      show: (c) => c.signedIn && c.hasServer,
      render: () => <HaPerson />,
    },
    {
      id: 'integration-docs',
      group: 'integrations',
      show: () => true,
      render: () => <IntegrationsDocs />,
    },
    { id: 'telegram', group: 'integrations', show: (c) => c.hasServer, render: () => <Telegram /> },
    {
      id: 'api-tokens',
      group: 'integrations',
      show: (c) => c.hasServer,
      render: () => <ApiTokens />,
    },
    {
      id: 'agents',
      group: 'integrations',
      show: (c) => c.isAdmin && c.hasServer,
      render: () => <Agents />,
    },
    {
      id: 'nl-commands',
      group: 'integrations',
      show: (c) => c.isAdmin && c.hasServer,
      render: () => <NlCommands />,
    },
    {
      id: 'users',
      group: 'admin',
      show: (c) => c.isAdmin && c.hasServer,
      render: () => <AdminUsers />,
    },
    { id: 'about', group: 'about', show: () => true, render: () => <AboutSection /> },
    { id: 'install', group: 'about', show: () => true, render: () => <InstallApp /> },
  ];

  const [params] = useSearchParams();
  const section = params.get('section') ?? '';
  const [search, setSearch] = useState(section);
  useEffect(() => setSearch(section), [section]);
  const hints: Record<string, string> = {
    data: 'backup restore export import files attachments purge',
    features: 'simple standard advanced custom interface visibility time tracking',
    appearance: 'colour theme light dark font',
    recipes: 'cups metric cooking units',
    security: 'password authentication 2fa',
    sync: 'server login account sign in',
    reminders: 'due alerts push',
    'ha-person': 'home assistant location gps',
    'nl-commands': 'ai assistant llm',
    gestures: 'mobile swipe touch',
  };
  const visible = SECTIONS.filter(
    (s) =>
      s.show(ctx) &&
      search
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((word) =>
          [
            s.id,
            s.id.replaceAll('-', ' '),
            hints[s.id],
            GROUPS.find((g) => g.id === s.group)?.label,
          ]
            .join(' ')
            .toLowerCase()
            .includes(word),
        ),
  );
  const groups = GROUPS.filter((g) => visible.some((s) => s.group === g.id));
  const active = useActiveGroup(groups.map((g) => g.id));

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Settings</h1>
      <input
        type="search"
        aria-label="Search settings"
        placeholder="Search settings…"
        className="mb-5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {!groups.length && <p className="text-sm text-text-muted">No matching settings.</p>}
      <SettingsNavMobile groups={groups} active={active} />
      <div className="lg:grid lg:grid-cols-[9rem_1fr] lg:gap-10">
        <SettingsNav groups={groups} active={active} />
        <div className="min-w-0 space-y-10">
          {groups.map((g) => {
            const secs = visible.filter((s) => s.group === g.id);
            return (
              <div
                key={g.id}
                id={`group-${g.id}`}
                data-group={g.id}
                className="scroll-mt-20 space-y-8 lg:scroll-mt-6"
              >
                <h2 className="text-lg font-semibold tracking-tight">{g.label}</h2>
                {secs.map((s) => (
                  <div key={s.id}>{s.render()}</div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
