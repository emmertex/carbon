import type { Db } from './db';
import type { RecordOp } from './records';
import { getItem, recordRecordOp } from './repo';
import type { Item } from './types';

/** Canonical undirected pair. The prefix makes IDs containing ':' unambiguous. */
export function itemLinkId(first: string, second: string): string {
  return `link:${first.length}:${first}${second}`;
}

export interface ItemLink {
  item_id: string;
  target_id: string;
  deleted: boolean;
}

export function validItemLink(op: RecordOp): op is RecordOp & { data: ItemLink } {
  const data = op.data as Partial<ItemLink> | null;
  return (
    op.entity === 'item_link' &&
    !!data &&
    Object.keys(data).length === 3 &&
    typeof data.item_id === 'string' &&
    !!data.item_id &&
    typeof data.target_id === 'string' &&
    !!data.target_id &&
    data.item_id < data.target_id &&
    typeof data.deleted === 'boolean' &&
    op.row_id === itemLinkId(data.item_id, data.target_id) &&
    op.row_id.length <= 128
  );
}

/** Never require either endpoint to have arrived yet. Pull order and backup
 * replay may deliver an edge first. Readers hide missing or trashed endpoints. */
export function applyItemLink(db: Db, op: RecordOp): void {
  if (!validItemLink(op)) throw new Error('Invalid item link');
  const { item_id, target_id, deleted } = op.data;
  db.run(
    `INSERT INTO item_links (item_id,target_id,deleted,ts,device_id,op_id)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(item_id,target_id) DO UPDATE SET deleted=excluded.deleted,
      ts=excluded.ts,device_id=excluded.device_id,op_id=excluded.op_id
    WHERE (excluded.ts,excluded.device_id,excluded.op_id) >
          (item_links.ts,item_links.device_id,item_links.op_id)`,
    [item_id, target_id, deleted ? 1 : 0, op.ts, op.device_id, op.id],
  );
}

export function setItemLink(db: Db, deviceId: string, a: string, b: string, deleted = false): void {
  const [item_id, target_id] = a < b ? [a, b] : [b, a];
  const id = itemLinkId(item_id, target_id);
  if (!a || !b || a === b || id.length > 128) throw new Error('Invalid item link');
  if (!deleted) {
    const pair = [getItem(db, a), getItem(db, b)];
    if (pair.some((i) => !i || i.deleted || !['task', 'note'].includes(i.type)))
      throw new Error('Select two available tasks or notes');
  }
  recordRecordOp(db, deviceId, 'item_link', id, { item_id, target_id, deleted });
}

const related = `SELECT target_id AS linked FROM item_links WHERE item_id=? AND deleted=0
                 UNION ALL SELECT item_id FROM item_links WHERE target_id=? AND deleted=0`;

export function linkedItems(db: Db, id: string): Item[] {
  return db
    .all<{ id: string }>(
      `SELECT i.id FROM items i JOIN (${related}) e ON e.linked=i.id
    WHERE i.deleted=0 AND EXISTS (SELECT 1 FROM items WHERE id=? AND deleted=0)
    ORDER BY i.type DESC, i.title COLLATE NOCASE, i.id`,
      [id, id, id],
    )
    .map((r) => getItem(db, r.id)!);
}

/** Limit hydration to the visible picker page, even on large workspaces. */
export function linkCandidates(
  db: Db,
  id: string,
  query: string,
  kind: 'all' | 'task' | 'note' | 'recipe',
  limit = 30,
  offset = 0,
): Item[] {
  const recipe = `CASE WHEN json_valid(i.metadata) THEN COALESCE(json_extract(i.metadata,'$.noteMode')='recipe',0) ELSE 0 END`;
  const filter =
    kind === 'task'
      ? "i.type='task'"
      : kind === 'all'
        ? "i.type IN ('task','note')"
        : `i.type='note' AND (${recipe})=${kind === 'recipe' ? 1 : 0}`;
  return db
    .all<{ id: string }>(
      `SELECT i.id FROM items i WHERE i.deleted=0 AND i.id<>?
     AND ${filter} AND instr(lower(COALESCE(NULLIF(i.title,''),'Untitled')),lower(?))>0
     AND i.id NOT IN (${related}) ORDER BY i.updated_at DESC,i.id LIMIT ? OFFSET ?`,
      [id, query.trim(), id, id, limit, offset],
    )
    .map((r) => getItem(db, r.id)!);
}
