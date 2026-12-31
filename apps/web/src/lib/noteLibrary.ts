import type { Db, Item } from '@carbon/core';
import { readNoteMeta } from './noteMeta';

type Source = Pick<
  Item,
  'id' | 'title' | 'parent_id' | 'updated_at' | 'thumb' | 'metadata' | 'note'
>;
type Project = Pick<Item, 'id' | 'title'>;

export type LibraryEntry = Source & {
  pinned: boolean;
  recipe: boolean;
  project: Project | null;
};

/** Only read document fields. A workspace can have thousands of unrelated
 * tasks; follow the few task parents we actually encounter and cache paths.
 * A null parent is also valid (old Inbox notes, locally created documents). */
export function readLibrary(db: Pick<Db, 'all' | 'get'>) {
  const projects = db.all<Project>(
    "SELECT id, title FROM items WHERE type = 'project' AND deleted = 0 ORDER BY title COLLATE NOCASE",
  );
  const parents = new Map<string, Project | null>(projects.map((p) => [p.id, p]));
  function projectOf(parent: string | null) {
    const visited = new Set<string>();
    // A partial sync may have temporarily orphaned a document or created a cycle.
    while (parent && !parents.has(parent) && !visited.has(parent)) {
      visited.add(parent);
      parent =
        db.get<{ parent_id: string | null }>(
          'SELECT parent_id FROM items WHERE id = ? AND deleted = 0',
          [parent],
        )?.parent_id ?? null;
    }
    const project = parent ? (parents.get(parent) ?? null) : null;
    for (const id of visited) parents.set(id, project);
    return project;
  }
  const documents: LibraryEntry[] = db
    .all<Source>(
      `SELECT id, title, parent_id, updated_at, thumb, metadata, note
     FROM items WHERE type = 'note' AND deleted = 0 ORDER BY updated_at DESC, id`,
    )
    .map((row) => {
      const meta = readNoteMeta(row);
      return {
        ...row,
        pinned: meta.pinned === true,
        recipe: meta.noteMode === 'recipe',
        project: projectOf(row.parent_id),
      };
    });
  return { projects, documents };
}

export function libraryGroups(
  documents: LibraryEntry[],
  recipes: boolean,
  projectId: string,
  search: string,
) {
  const pinned: LibraryEntry[] = [];
  const recent: LibraryEntry[] = [];
  const needle = search.trim().toLowerCase();
  for (const item of documents) {
    if (item.recipe !== recipes || (projectId && item.project?.id !== projectId)) continue;
    if (
      needle &&
      !item.title.toLowerCase().includes(needle) &&
      !item.note?.toLowerCase().includes(needle)
    )
      continue;
    (item.pinned ? pinned : recent).push(item);
  }
  return { pinned, recent };
}
