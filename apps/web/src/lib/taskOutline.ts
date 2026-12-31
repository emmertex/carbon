import { getItemsByIds, type Db, type Item } from '@carbon/core';
import { childrenIndex } from './childrenIndex';
import { filterByPrefs } from './filter-expr';
import { excludeOnHold } from './filter';
import { applySort, type Base, type ViewPrefs } from './views';

export interface Outline {
  items: Item[];
  depth: Map<string, number>;
  parents: Set<string>;
}

/** The base chooses roots. Children do not need their own flag, due date or
 * Inbox membership. Explicit filters and Today availability still apply.
 * The structure index is shared with progress rings; only fetch actual descendants
 * of these roots, never a query per row or tag enrichment outside the viewport. */
export function taskOutline(
  db: Db,
  roots: Item[],
  base: Base,
  prefs: ViewPrefs,
  collapsed: Set<string>,
): Outline {
  const index = childrenIndex(db);
  const seen = new Set(roots.map((i) => i.id));
  const ids: string[] = [];
  const queue = [...seen];
  const rootCount = queue.length;
  const folded = new Set<string>();
  for (let n = 0; n < queue.length; ++n) {
    const parent = queue[n]!;
    for (const child of index.get(parent) ?? []) {
      if (seen.has(child.id) || (child.type !== 'task' && child.type !== 'note')) continue;
      // Keep a disclosure affordance even when only a grandchild matches.
      // Only prune known visible parents. A folded, filtered-out intermediate
      // parent has no disclosure arrow to reveal matching grandchildren.
      if (n < rootCount && collapsed.has(parent)) {
        folded.add(parent);
        break;
      }
      seen.add(child.id);
      ids.push(child.id);
      queue.push(child.id);
    }
  }
  const descendants = getItemsByIds(db, ids);
  let candidates = [...descendants.values()];
  if (base === 'today') {
    const now = Date.now();
    candidates = excludeOnHold(
      db,
      candidates.filter(
        (i) => !(i.status === 'active' && i.defer_date && Date.parse(i.defer_date) > now),
      ),
    );
  }
  const visible = filterByPrefs(db, candidates, prefs);
  const result = flattenOutline(roots, descendants, visible, prefs.sort, collapsed);
  for (const id of folded) result.parents.add(id);
  return result;
}

/** A matching grandchild under a filtered-out parent must remain reachable:
 * queryRoots has already removed it from the top-level result. */
function flattenOutline(
  roots: Item[],
  descendants: Map<string, Item>,
  visible: Item[],
  sort: ViewPrefs['sort'],
  collapsed: Set<string>,
): Outline {
  const children = new Map<string, Item[]>();
  const included = new Set([...roots, ...visible].map((i) => i.id));
  for (const item of visible) {
    let parent = item.parent_id;
    const visited = new Set<string>();
    while (parent && !included.has(parent) && !visited.has(parent)) {
      visited.add(parent);
      parent = descendants.get(parent)?.parent_id ?? null;
    }
    if (!parent || !included.has(parent)) continue;
    const siblings = children.get(parent) ?? [];
    siblings.push(item);
    children.set(parent, siblings);
  }
  const depth = new Map<string, number>();
  const items: Item[] = [];
  const stack = roots.map((item) => ({ item, level: 0 })).reverse();
  while (stack.length) {
    const { item, level } = stack.pop()!;
    if (depth.has(item.id)) continue;
    items.push(item);
    depth.set(item.id, level);
    const next = children.get(item.id);
    if (!next || collapsed.has(item.id)) continue;
    // SQLite does not guarantee any order for a batched IN query.
    const ordered =
      next.length === 1
        ? next
        : applySort(
            next.sort(
              (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
            ),
            sort,
          );
    for (let k = ordered.length - 1; k >= 0; --k)
      stack.push({ item: ordered[k]!, level: level + 1 });
  }
  return { items, depth, parents: new Set(children.keys()) };
}
