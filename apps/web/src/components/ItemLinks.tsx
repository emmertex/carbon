import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, ChefHat, FileText, Link2, Plus, Unlink, X } from 'lucide-react';
import {
  getItem,
  hasReadAccess,
  hasWriteAccess,
  linkCandidates,
  linkedItems,
  setItemLink,
  type Db,
  type Item,
} from '@carbon/core';
import { useFocusItem } from '@/hooks/useFocusItem';
import { useQuery } from '@/hooks/useQuery';
import { mutate } from '@/lib/mutate';
import { readNoteMeta } from '@/lib/noteMeta';
import { useStore } from '@/lib/store';
import { Modal } from './Modal';
import { btnIcon, inputCls } from './ui/controls';
import { SegmentedControl } from './ui/SegmentedControl';

function describe(db: Db, item: Item, uid: string | null) {
  const path = [];
  const seen = new Set([item.id]);
  let next = item.parent_id;
  while (next && !seen.has(next)) {
    seen.add(next);
    const parent = getItem(db, next);
    if (!parent || parent.deleted || (uid && !hasReadAccess(db, next, uid))) break;
    path.unshift(parent.title || 'Untitled');
    next = parent.parent_id;
  }
  const Icon =
    item.type === 'task' ? Link2 : readNoteMeta(item).noteMode === 'recipe' ? ChefHat : FileText;
  const title = item.title || 'Untitled';
  const editable = !uid || hasWriteAccess(db, item.id, uid);
  return { item, Icon, title, path: path.join(' › '), editable };
}

function Label({ entry }: { entry: ReturnType<typeof describe> }) {
  const { Icon, title, path, item } = entry;
  return (
    <>
      <Icon size={17} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        {(path || item.status !== 'active') && (
          <span className="block truncate text-xs text-text-muted">
            {[path, item.status !== 'active' ? item.status : null].filter(Boolean).join(' · ')}
          </span>
        )}
      </span>
    </>
  );
}

const filters = [
  { value: 'all', label: 'All' },
  { value: 'task', label: 'Tasks' },
  { value: 'note', label: 'Notes' },
  { value: 'recipe', label: 'Recipes' },
] as const;
type Filter = (typeof filters)[number]['value'];

function Picker({
  id,
  uid,
  tasksOnly,
  onClose,
  onPick,
}: {
  id: string;
  uid: string | null;
  tasksOnly: boolean;
  onClose: () => void;
  onPick: (item: Item) => void;
}) {
  const titleId = useId();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>(tasksOnly ? 'task' : 'all');
  const [limit, setLimit] = useState(25);
  useEffect(() => {
    search.current?.focus();
  }, []);
  const results = useQuery(
    (db) => {
      const rows = linkCandidates(db, id, query, filter, limit + 1);
      const entries = rows
        .slice(0, limit)
        .filter((item) => !uid || hasReadAccess(db, item.id, uid))
        .map((item) => describe(db, item, uid));
      return { entries, more: rows.length > limit };
    },
    [id, uid, query, filter, limit],
  );
  return createPortal(
    <Modal
      labelledBy={titleId}
      onClose={onClose}
      panelClassName="flex max-h-[85dvh] w-full max-w-lg flex-col bg-surface p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 id={titleId} className="text-lg font-semibold">
          {tasksOnly ? 'Link a task' : 'Link an item'}
        </h2>
        <button type="button" className={btnIcon} aria-label="Close link picker" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <input
        ref={search}
        className={inputCls}
        placeholder={tasksOnly ? 'Search tasks…' : 'Search tasks, notes and recipes…'}
        aria-label="Search items to link"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(25);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            const first = results?.entries.find((row) => row.editable);
            if (first) onPick(first.item);
          }
        }}
      />
      {!tasksOnly && (
        <SegmentedControl<Filter>
          options={[...filters]}
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setLimit(25);
          }}
          className="mt-3"
          block
        />
      )}
      <div className="mt-3 min-h-0 divide-y divide-border overflow-y-auto">
        {results?.entries.map((entry) => (
          <button
            type="button"
            key={entry.item.id}
            disabled={!entry.editable}
            className="flex w-full items-center gap-3 p-2 text-left text-sm enabled:hover:bg-accent-soft disabled:opacity-60"
            onClick={() => onPick(entry.item)}
          >
            <Label entry={entry} />
            {entry.editable ? (
              <Link2 size={16} className="text-accent" />
            ) : (
              <span className="text-xs">Read only</span>
            )}
          </button>
        ))}
        {!results?.entries.length && !results?.more && (
          <p className="py-5 text-center text-sm text-text-muted">No matching unlinked items.</p>
        )}
        {results?.more && (
          <button
            type="button"
            className="w-full p-3 text-sm text-accent"
            onClick={() => setLimit((n) => n + 25)}
          >
            Show more
          </button>
        )}
      </div>
    </Modal>,
    document.body,
  );
}

/** Links reference original items. They never modify the outline, task
 * availability, note Markdown, or the permissions of either endpoint. */
export function ItemLinks({ id }: { id: string }) {
  const user = useStore((s) => s.currentUser);
  const uid = user && !user.open && !user.is_bot ? user.id : null;
  const toast = useStore((s) => s.showToast);
  const focus = useFocusItem();
  const [picking, setPicking] = useState<string | null>(null);
  const data = useQuery(
    (db) => {
      const item = getItem(db, id);
      if (!item || item.deleted || (uid && !hasReadAccess(db, id, uid))) return null;
      const editable = !uid || hasWriteAccess(db, id, uid);
      const entries = linkedItems(db, id)
        .filter((other) => !uid || hasReadAccess(db, other.id, uid))
        .map((other) => describe(db, other, uid));
      return { item, entries, editable };
    },
    [id, uid],
  );
  if (!data || (!data.editable && !data.entries.length)) return null;
  const note = data.item.type === 'note';
  const label = note ? 'Link task' : 'Link an item';
  function change(other: Item, remove: boolean) {
    setPicking(null);
    const changed = mutate((db, dev) => {
      if (uid && (!hasWriteAccess(db, id, uid) || !hasWriteAccess(db, other.id, uid))) return false;
      if ([id, other.id].some((key) => getItem(db, key)?.deleted !== false)) return false;
      setItemLink(db, dev, id, other.id, remove);
      return true;
    });
    if (!changed) return toast({ message: 'Both items must be available and editable.' });
    toast({
      message: remove ? 'Link removed' : 'Linked items',
      actionLabel: 'Undo',
      onAction: () => change(other, !remove),
    });
  }
  return (
    <section className="mt-5 border-t border-border pt-3" aria-label="Item links">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {data.entries.length > 0 && (
          <h2 className="text-sm font-semibold">
            {note && data.entries.every((entry) => entry.item.type === 'task')
              ? 'Linked tasks'
              : 'Linked items'}
          </h2>
        )}
        {data.editable && (
          <button
            type="button"
            className="flex items-center gap-1 py-2 text-sm font-medium text-accent hover:underline"
            onClick={() => setPicking(id)}
          >
            <Plus size={15} />
            {label}
          </button>
        )}
      </div>
      <div className="divide-y divide-border">
        {data.entries.map((entry) => (
          <div key={entry.item.id} className="flex items-center gap-2">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left text-sm hover:text-accent"
              onClick={() => focus(entry.item)}
            >
              <Label entry={entry} />
              <ArrowUpRight size={14} className="shrink-0 text-text-muted" />
            </button>
            {data.editable && entry.editable && (
              <button
                type="button"
                className={btnIcon}
                title="Remove link"
                aria-label={`Unlink ${entry.title}`}
                onClick={() => change(entry.item, true)}
              >
                <Unlink size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      {picking === id && data.editable && (
        <Picker
          id={id}
          uid={uid}
          tasksOnly={note}
          onClose={() => setPicking(null)}
          onPick={(item) => change(item, false)}
        />
      )}
    </section>
  );
}
