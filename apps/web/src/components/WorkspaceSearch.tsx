import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChefHat, Circle, FileText, Folder, Search, X } from 'lucide-react';
import { useQuery } from '@/hooks/useQuery';
import { itemRoute } from '@/lib/itemRoute';
import { readNoteMeta } from '@/lib/noteMeta';
import { Modal } from './Modal';

const destinations = [
  ['Today', '/today'],
  ['Inbox', '/inbox'],
  ['My Plan', '/plan'],
  ['All tasks', '/all'],
  ['Time tracked', '/time'],
  ['Forecast', '/forecast'],
  ['Review', '/review'],
  ['Notes', '/notes'],
  ['Recipes', '/recipes'],
  ['Settings', '/settings'],
  ['Import or export backup', '/settings?section=data'],
];

export function WorkspaceSearch({ close }: { close: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const term = useDeferredValue(query.trim().toLowerCase());
  const [filter, setFilter] = useState('All');
  // Keep the search local, loading only display fields even in large workspaces.
  type Hit = {
    id: string;
    title: string;
    note: string | null;
    metadata: string | null;
    type: 'note' | 'task' | 'project' | 'folder';
  };
  const searching = term.length > 0;
  const items = useQuery(
    (db) =>
      searching
        ? db.all<Hit>(
            'SELECT id, title, type, note, metadata FROM items WHERE deleted = 0 ORDER BY updated_at DESC',
          )
        : [],
    [searching],
  );
  const results = useMemo(
    () =>
      (items ?? [])
        .flatMap((item) => {
          const kind =
            item.type === 'note'
              ? readNoteMeta(item).noteMode === 'recipe'
                ? 'Recipes'
                : 'Notes'
              : item.type === 'task'
                ? 'Tasks'
                : 'Projects';
          if (filter !== 'All' && kind !== filter) return [];
          const title = item.title.toLowerCase();
          const i = (item.note || '').toLowerCase().indexOf(term);
          if (!title.includes(term) && i < 0) return [];
          const snippet = i < 0 ? '' : item.note?.slice(Math.max(0, i - 32), i + 75);
          return [
            {
              ...item,
              kind,
              snippet,
              rank: title.startsWith(term) ? 0 : title.includes(term) ? 1 : 2,
            },
          ];
        })
        .sort((a, b) => a.rank - b.rank),
    [items, term, filter],
  );
  function go(path: string) {
    close();
    navigate(path);
  }
  return (
    <Modal
      labelledBy="workspace-search"
      onClose={close}
      panelClassName="w-full max-w-xl p-4 shadow-xl"
    >
      <form
        className="flex items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (term !== query.trim().toLowerCase()) return;
          if (results[0]) go(itemRoute(results[0]));
          else if (term && filter === 'All') {
            const destination = destinations.find(([label]) => label.toLowerCase().includes(term));
            if (destination) go(destination[1]);
          }
        }}
      >
        <Search size={18} />
        <label className="sr-only" id="workspace-search" htmlFor="search-items">
          Search Carbon
        </label>
        <input
          id="search-items"
          ref={input}
          className="min-w-0 flex-1 bg-transparent outline-none"
          placeholder="Search tasks, notes, recipes and projects…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" aria-label="Close search" onClick={close}>
          <X size={18} />
        </button>
      </form>
      <div className="my-3 flex flex-wrap gap-1 border-y border-border py-2">
        {['All', 'Tasks', 'Notes', 'Recipes', 'Projects'].map((k) => (
          <button
            key={k}
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className="rounded-md px-2 py-1 text-xs aria-pressed:bg-accent-soft aria-pressed:text-accent"
          >
            {k}
          </button>
        ))}
      </div>
      <div className="max-h-[54dvh] overflow-y-auto">
        {results.slice(0, 80).map((r) => {
          const Icon =
            r.kind === 'Recipes'
              ? ChefHat
              : r.kind === 'Notes'
                ? FileText
                : r.kind === 'Tasks'
                  ? Circle
                  : Folder;
          return (
            <button
              key={r.id}
              onClick={() => go(itemRoute(r))}
              className="flex w-full items-center gap-3 rounded-lg p-2 text-left text-sm hover:bg-surface-2"
            >
              <Icon className="shrink-0 text-accent" size={16} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{r.title || 'Untitled'}</span>
                {r.snippet && (
                  <span className="block truncate text-xs text-text-muted">{r.snippet}</span>
                )}
              </span>
              <small>{r.kind}</small>
            </button>
          );
        })}
        {results.length > 80 && (
          <p className="p-2 text-xs text-text-muted">
            Showing 80 of {results.length} matches. Refine your search for more.
          </p>
        )}
        {term && results.length === 0 && (
          <p className="p-2 text-sm text-text-muted">No matching items</p>
        )}
        {filter === 'All' &&
          destinations
            .filter(([label]) => label.toLowerCase().includes(term))
            .map(([label, path]) => (
              <button
                key={path}
                onClick={() => go(path)}
                className="block w-full rounded-lg p-2 text-left text-sm hover:bg-surface-2"
              >
                {label}
              </button>
            ))}
      </div>
    </Modal>
  );
}
