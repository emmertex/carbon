import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, PanelLeftClose, Pin, SlidersHorizontal } from 'lucide-react';
import { getItem, getChildren, updateItem } from '@carbon/core';
import { cn } from '@/lib/cn';
import { useQuery } from '@/hooks/useQuery';
import { mutate } from '@/lib/mutate';
import { useStore } from '@/lib/store';
import { enrichItems } from '@/lib/enrich';
import { readNoteMeta, patchNoteMeta } from '@/lib/noteMeta';
import { ensureNoteThumb } from '@/lib/thumbs';
import { RECIPE_TEMPLATE, type NoteMode } from '@/lib/recipe';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { NoteEditor } from '@/components/NoteEditor';
import { RecipeView } from '@/components/RecipeView';
import { TaskList } from '@/components/TaskList';
import { ItemLinks } from '@/components/ItemLinks';
import { btnIcon, btnSecondary } from '@/components/ui/controls';
import { SegmentedControl } from '@/components/ui/SegmentedControl';

/**
 * A note as a full-page document. Notes are the one item type that outgrows the
 * detail pane (380px docked, or a max-w-md overlay) — a recipe's ingredients and
 * procedure can't sit side by side in it — and the /focus container view is built
 * around a task list, not a document. So `useFocusItem` sends notes here instead.
 */
export function NoteView({ library }: { library?: '/notes' | '/recipes' }) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const select = useStore((s) => s.select);
  const openDetail = useStore((s) => s.openDetail);
  // Set by TaskDetail's expand button; lets Return restore the list/project we left.
  const returnTo =
    library ??
    (typeof (location.state as { from?: unknown } | null)?.from === 'string'
      ? (location.state as { from: string }).from
      : null);
  // Recipe mode renders a scaled, read-only view; Edit swaps the one editor in for
  // it. Exactly one of the two is ever mounted over this note — two live editors on
  // one field race their autosaves (see NoteEditor's expand-modal comment).
  const [editing, setEditing] = useState(false);
  const editor = useRef<{ edit(): void }>(null);
  // Router reuses this component across /note/a → /note/b, so an open editor would
  // otherwise carry over to the next note.
  useEffect(() => setEditing(false), [id]);

  const data = useQuery(
    (db) => {
      const item = getItem(db, id);
      if (!item || item.deleted) return null;
      // A note can legitimately have children, and /focus/:id listed them before
      // notes routed here — keep them on the page. Direct children only: they're
      // true siblings, so the list stays drag-reorderable.
      return { item, rows: enrichItems(db, getChildren(db, id)) };
    },
    [id],
    'note.data',
  );

  if (!data) {
    return (
      <div className="p-8 text-sm text-text-muted">
        {returnTo && (
          <button className={btnSecondary} onClick={() => navigate(returnTo)}>
            <ArrowLeft size={14} /> Return
          </button>
        )}
        <p className="mt-4">This note is no longer available.</p>
      </div>
    );
  }
  const { item, rows } = data;
  // Converting in Properties or on another device must not leave the user
  // editing a task through the old recipe/note route.
  if (item.type !== 'note') return <Navigate replace to={`/focus/${encodeURIComponent(id)}`} />;
  const note = item.note ?? '';
  // Metadata is parsed, not validated (see noteMeta.ts) — anything but 'recipe'
  // reads as the default.
  const meta = readNoteMeta(item);
  const pinned = meta.pinned === true;
  const noteMode: NoteMode = meta.noteMode === 'recipe' ? 'recipe' : 'notes';
  const updated = new Date(item.updated_at);
  const home = noteMode === 'recipe' ? '/recipes' : '/notes';
  if (library && library !== home)
    return <Navigate replace to={`${home}/${encodeURIComponent(id)}`} />;

  // Mirrors TaskDetail's commitNote, thumbnail refresh included — without it a note
  // edited here keeps the row thumbnail of its old first image.
  function commitNote(next: string) {
    const v = next.trim() ? next : null;
    if (v === item.note) return;
    mutate((db, dev) => updateItem(db, dev, id, { note: v }));
    void ensureNoteThumb(id);
  }

  function selectNoteMode(next: NoteMode) {
    if (next === noteMode) return;
    patchNoteMeta(id, { noteMode: next });
    // Seed the skeleton into an EMPTY body only: appending to real content would
    // destroy work on a mis-tap. Switching back to notes never touches the body.
    if (next === 'recipe' && !note.trim()) commitNote(RECIPE_TEMPLATE);
    setEditing(false);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => navigate(returnTo ?? home)}
          className={cn(btnSecondary, 'shrink-0 px-2.5 py-1 text-xs')}
          aria-label="Return to previous view"
        >
          <ArrowLeft size={13} />
          {returnTo && !library ? 'Return' : noteMode === 'recipe' ? 'Recipes' : 'Notes'}
        </button>
        {library === '/notes' && (
          <button
            className={cn(btnIcon, 'hidden @min-[900px]:block')}
            aria-label="Hide notes list"
            title="Hide notes list"
            onClick={() =>
              navigate(`/note/${encodeURIComponent(id)}`, { state: { from: location.pathname } })
            }
          >
            <PanelLeftClose size={16} />
          </button>
        )}
        <div className="ml-auto flex items-center gap-1">
          {Number.isFinite(updated.getTime()) && (
            <time
              className="mr-2 hidden text-xs text-text-muted lg:block"
              title={updated.toLocaleString()}
              dateTime={item.updated_at}
            >
              Edited {updated.toLocaleDateString()}
            </time>
          )}
          <button
            className={cn(btnIcon, pinned && 'bg-accent-soft text-accent')}
            aria-label={pinned ? 'Unpin' : 'Pin to library'}
            title={pinned ? 'Unpin' : 'Pin to library'}
            aria-pressed={pinned}
            onClick={() => patchNoteMeta(id, { pinned: !pinned })}
          >
            <Pin size={16} fill={pinned ? 'currentColor' : 'none'} />
          </button>
          <button
            onClick={() => {
              select(id);
              openDetail();
            }}
            className={cn(btnIcon, 'flex items-center gap-1.5 text-xs')}
          >
            <SlidersHorizontal size={15} /> Properties
          </button>
        </div>
      </div>
      {item.parent_id && (
        <Breadcrumbs id={item.parent_id} className="overflow-x-auto whitespace-nowrap" />
      )}
      <DocumentTitle
        key={id}
        onEnter={() => editor.current?.edit()}
        id={id}
        title={item.title}
        focus={location.state?.focusTitle === true}
      />
      <div className="mb-4 mt-2">
        <SegmentedControl<NoteMode>
          value={noteMode}
          onChange={selectNoteMode}
          options={[
            { value: 'notes', label: 'Notes' },
            { value: 'recipe', label: 'Recipe', title: 'Scale ingredients and convert units' },
          ]}
        />
      </div>

      {noteMode === 'recipe' && !editing ? (
        <RecipeView id={id} body={note} onEdit={() => setEditing(true)} onReplace={commitNote} />
      ) : (
        <>
          {noteMode === 'recipe' && (
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className={cn(btnSecondary, 'px-2.5 py-1 text-xs')}
              >
                <Check size={13} /> Done
              </button>
            </div>
          )}
          <NoteEditor
            key={item.id}
            editorRef={editor}
            value={note}
            remoteNote={note}
            onSave={commitNote}
            placeholder="Write…  (Markdown supported)"
            minHeightClassName="min-h-[30vh]"
          />
        </>
      )}

      {rows.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-text-faint">
            {rows.length} {rows.length === 1 ? 'item' : 'items'}
          </h2>
          <TaskList items={rows} />
        </div>
      )}
      <ItemLinks key={id} id={id} />
    </div>
  );
}

function DocumentTitle({
  id,
  title,
  focus,
  onEnter,
}: {
  id: string;
  title: string;
  focus: boolean;
  onEnter: () => void;
}) {
  // Use the live value until the first keystroke, so a sync or Properties edit
  // immediately changes the heading without stealing focus or clobbering input.
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const commit = useCallback(() => {
    const value = pending.current?.trim();
    pending.current = null;
    if (!value) return;
    mutate((db, dev) => {
      const current = getItem(db, id);
      if (current && !current.deleted && current.title !== value)
        updateItem(db, dev, id, { title: value });
    });
  }, [id]);
  useEffect(() => {
    // Closing the view via navigation does not always trigger blur.
    window.addEventListener('pagehide', commit);
    return () => {
      window.removeEventListener('pagehide', commit);
      commit();
    };
  }, [commit]);
  return (
    <textarea
      rows={1}
      autoFocus={focus}
      aria-label="Document title"
      placeholder="Untitled"
      className="block w-full resize-none rounded-md bg-transparent text-2xl font-bold tracking-tight outline-none [field-sizing:content] focus:ring-2 focus:ring-accent/30"
      value={draft ?? title}
      onFocus={(e) => {
        if (focus && /^Untitled (note|recipe)$/.test(title)) e.currentTarget.select();
      }}
      onChange={(e) => {
        pending.current = e.target.value;
        setDraft(e.target.value);
      }}
      onBlur={() => {
        commit();
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          pending.current = null;
          e.currentTarget.blur();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
          onEnter();
        }
      }}
    />
  );
}
