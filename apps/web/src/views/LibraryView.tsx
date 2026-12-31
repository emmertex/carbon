import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LayoutGrid, List, Plus, Search } from 'lucide-react';
import { createItem, parseThumb } from '@carbon/core';
import { NoteThumbnail, noteExcerpt } from '@/components/NotePreview';
import { btnIcon, btnPrimary, btnSecondary, inputCls } from '@/components/ui/controls';
import { useQuery } from '@/hooks/useQuery';
import { cn } from '@/lib/cn';
import { libraryGroups, readLibrary, type LibraryEntry } from '@/lib/noteLibrary';
import { mutate } from '@/lib/mutate';
import { isBlankRecipe, RECIPE_TEMPLATE } from '@/lib/recipe';
import { getCurrentUserId } from '@/lib/store';
import { NoteView } from './NoteView';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function DocumentGroup({
  title,
  items,
  grid,
  selected,
}: {
  title: string;
  items: LibraryEntry[];
  grid: boolean;
  selected?: string;
}) {
  const [limit, setLimit] = useState(48);
  if (!items.length) return null;
  return (
    <section className="mt-6">
      <h2 className="mb-1.5 px-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        {title}
      </h2>
      <div
        className={
          grid
            ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-3'
            : 'divide-y divide-border'
        }
      >
        {items.slice(0, limit).map((item) => {
          const selectedItem = selected === item.id;
          const updated = new Date(item.updated_at);
          return (
            <Link
              key={item.id}
              to={`/${item.recipe ? 'recipes' : 'notes'}/${encodeURIComponent(item.id)}`}
              aria-current={selectedItem ? 'page' : undefined}
              className={cn(
                'flex min-w-0 gap-3 rounded-lg p-3',
                grid && 'flex-col border border-border',
                selectedItem ? 'bg-accent-soft' : 'hover:bg-surface-2',
              )}
            >
              {parseThumb(item) && (
                <NoteThumbnail
                  item={item}
                  size={grid ? 108 : 48}
                  className={grid ? 'w-full!' : ''}
                />
              )}
              <div className="min-w-0">
                <div
                  className={cn('truncate text-sm font-semibold', selectedItem && 'text-accent')}
                >
                  {item.title || 'Untitled'}
                </div>
                <p className="mt-1 line-clamp-2 text-xs wrap-anywhere text-text-muted">
                  {item.recipe && isBlankRecipe(item.note ?? '')
                    ? 'Ready for ingredients'
                    : noteExcerpt(item.note, 160)}
                </p>
                <div className="mt-1 truncate text-xs text-text-muted">
                  {item.project && <>{item.project.title} · </>}
                  {Number.isFinite(updated.getTime()) && (
                    <time dateTime={item.updated_at}>{date.format(updated)}</time>
                  )}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
      {items.length > limit && (
        <button className={cn(btnSecondary, 'mx-auto mt-3')} onClick={() => setLimit(limit + 48)}>
          Show more ({items.length - limit} remaining)
        </button>
      )}
    </section>
  );
}

export function LibraryView({ recipes = false }: { recipes?: boolean }) {
  // Switching libraries resets its filters; opening a document keeps the list mounted.
  return <Library key={String(recipes)} recipes={recipes} />;
}

function Library({ recipes }: { recipes: boolean }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState('');
  const [grid, setGrid] = useState(recipes);
  const query = useDeferredValue(search);
  const library = useQuery(readLibrary, [], 'library.documents');
  const project = library?.projects.find((p) => p.id === projectId);
  const groups = useMemo(
    () => libraryGroups(library?.documents ?? [], recipes, project?.id ?? '', query),
    [library, recipes, project, query],
  );
  const title = recipes ? 'Recipes' : 'Notes';
  const prefix = recipes ? '/recipes' : '/notes';
  const kind = recipes ? 'recipe' : 'note';

  function create() {
    const item = mutate(
      (db, dev) =>
        createItem(db, dev, {
          title: `Untitled ${kind}`,
          type: 'note',
          parentId: project?.id ?? null,
          ownerId: getCurrentUserId(),
          ...(recipes ? { metadata: { noteMode: 'recipe' }, note: RECIPE_TEMPLATE } : {}),
        }),
      'create',
    );
    setSearch('');
    navigate(`${prefix}/${item.id}`, { state: { focusTitle: true } });
  }

  return (
    <div className="@container flex h-full min-h-0 bg-surface">
      <aside
        aria-label={`${title} library`}
        className={cn(
          'min-w-0 overflow-y-auto',
          id
            ? recipes
              ? 'hidden'
              : 'hidden w-80 shrink-0 border-r border-border @min-[900px]:block'
            : 'mx-auto w-full max-w-5xl',
        )}
      >
        <div className="sticky top-0 z-10 space-y-3 border-b border-border bg-surface px-4 pt-5 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            <button type="button" onClick={create} className={cn(btnPrimary, 'px-3')}>
              <Plus size={16} /> New {kind}
            </button>
          </div>
          <label className="relative block">
            <Search
              size={15}
              aria-hidden
              className="absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
            />
            <input
              type="search"
              aria-label={`Search ${title}`}
              placeholder={`Search ${title.toLowerCase()}…`}
              className={cn(inputCls, 'w-full pl-9')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="flex items-center gap-1">
            <select
              aria-label="Filter by project"
              value={project?.id ?? ''}
              onChange={(e) => setProjectId(e.target.value)}
              className={cn(inputCls, 'mr-auto min-w-0 max-w-72')}
            >
              <option value="">All projects</option>
              {library?.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title || 'Untitled'}
                </option>
              ))}
            </select>
            {(
              [
                ['List', List],
                ['Gallery', LayoutGrid],
              ] as const
            ).map(([label, Icon]) => (
              <button
                key={label}
                aria-label={label}
                title={label}
                aria-pressed={grid === (label === 'Gallery')}
                className={cn(
                  btnIcon,
                  grid === (label === 'Gallery') && 'bg-accent-soft text-accent',
                )}
                onClick={() => setGrid(label === 'Gallery')}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </div>
        <div className="px-3 pb-6">
          <DocumentGroup title="Pinned" items={groups.pinned} grid={grid} selected={id} />
          <DocumentGroup title="Recent" items={groups.recent} grid={grid} selected={id} />
          {library && !groups.pinned.length && !groups.recent.length && (
            <div className="mx-auto mt-12 max-w-sm px-2 text-center text-sm text-text-muted">
              {query || project ? (
                <>
                  No matching {title.toLowerCase()}.
                  <button
                    className="ml-1 text-accent"
                    onClick={() => {
                      setSearch('');
                      setProjectId('');
                    }}
                  >
                    Clear filters
                  </button>
                </>
              ) : recipes ? (
                'Create a recipe or switch an existing note to Recipe.'
              ) : (
                'Create your first note. Notes from all your projects will appear here.'
              )}
            </div>
          )}
        </div>
      </aside>
      {id && (
        <div key={id} className="min-w-0 flex-1 overflow-y-auto">
          <NoteView library={prefix} />
        </div>
      )}
    </div>
  );
}
