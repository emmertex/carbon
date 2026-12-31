import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openMemoryDb } from './test-helpers';
import {
  createItem,
  updateItem,
  deleteItem,
  restoreItem,
  getPredecessors,
  getItem,
  getSuccessors,
  ingestRecordOps,
  getUnsyncedRecordOps,
  rebuildSyncLogFromMaterialization,
  linkCandidates,
  linkedItems,
  setItemLink,
  recordOpShapeError,
  migrate,
} from './index';

test('v27 upgrades retain the outline and note body. References do not affect dependencies', () => {
  const db = openMemoryDb();
  const task = createItem(db, 'a', { title: 'Plan dinner' });
  const note = createItem(db, 'a', { type: 'note', title: 'Menu', note: 'Dinner for 8' });
  const before = getItem(db, note.id);
  db.exec("DROP TABLE item_links; UPDATE meta SET value='27' WHERE key='schema_version'");
  assert.equal(migrate(db).from, 27);
  setItemLink(db, 'a', task.id, note.id);
  setItemLink(db, 'b', note.id, task.id);
  assert.deepEqual(linkedItems(db, task.id), [getItem(db, note.id)]);
  assert.deepEqual(linkedItems(db, note.id), [getItem(db, task.id)]);
  assert.deepEqual(getPredecessors(db, task.id), []);
  assert.deepEqual(getSuccessors(db, task.id), []);
  assert.deepEqual(getItem(db, note.id), before);
  assert.deepEqual(linkCandidates(db, task.id, '', 'all'), []);
  updateItem(db, 'a', note.id, { title: 'Friday menu' });
  assert.equal(linkedItems(db, task.id)[0]?.title, 'Friday menu');
  deleteItem(db, 'a', note.id);
  assert.deepEqual(linkedItems(db, task.id), []);
  restoreItem(db, 'a', note.id);
  assert.equal(linkedItems(db, task.id).length, 1);
  setItemLink(db, 'a', note.id, task.id, true);
  assert.deepEqual(linkedItems(db, task.id), []);
  assert.deepEqual(linkedItems(db, note.id), []);
  assert.equal(getItem(db, note.id)?.note, 'Dinner for 8');
  assert.throws(() => setItemLink(db, 'a', task.id, task.id));
});

test('picker filters by kind including recipes, excludes itself and linked tasks', () => {
  const db = openMemoryDb();
  const task = createItem(db, 'a', { title: 'Dinner' });
  const recipe = createItem(db, 'a', {
    title: 'Pasta',
    type: 'note',
    metadata: { noteMode: 'recipe' },
  });
  const note = createItem(db, 'a', { title: 'List', type: 'note' });
  const other = createItem(db, 'a', { title: 'Order pasta' });
  assert.deepEqual(linkCandidates(db, task.id, 'PASTA', 'recipe'), [getItem(db, recipe.id)]);
  assert.deepEqual(linkCandidates(db, task.id, '', 'note'), [getItem(db, note.id)]);
  assert.deepEqual(linkCandidates(db, task.id, 'pasta', 'task'), [getItem(db, other.id)]);
  setItemLink(db, 'a', task.id, other.id);
  assert.deepEqual(linkCandidates(db, task.id, '', 'task'), []);
});

test('out of order incoming links converge including ties, duplicate replay and epoch rebuild', () => {
  const db = openMemoryDb();
  const task = createItem(db, 'a', { title: 'Dinner' });
  const other = createItem(db, 'a', { title: 'Shopping' });
  setItemLink(db, 'a', task.id, other.id);
  const add = getUnsyncedRecordOps(db).find((r) => r.entity === 'item_link')!;
  assert.equal(recordOpShapeError(add), null);
  const del = {
    ...add,
    id: 'deleted',
    device_id: 'b',
    data: { ...(add.data as object), deleted: true },
  };
  assert.ok(recordOpShapeError({ ...add, row_id: 'bad' }));
  ingestRecordOps(db, [del], true);
  assert.deepEqual(linkedItems(db, task.id), []);
  rebuildSyncLogFromMaterialization(db);
  const clock = db.get<{ id: string }>("SELECT id FROM record_ops WHERE entity='item_link'");
  assert.equal(clock?.id, del.id);
  for (const ops of [
    [add, del],
    [del, add],
  ]) {
    const peer = openMemoryDb();
    assert.deepEqual(ingestRecordOps(peer, ops, true).skipped, []);
    assert.equal(ingestRecordOps(peer, ops, true).fresh.length, 0);
    assert.equal(peer.get('SELECT deleted FROM item_links')?.deleted, 1);
  }
});

test('a bulk backup defers link uploads until both create ops are sent', async () => {
  const { pendingSyncPage } = await import('./sync-page');
  const db = openMemoryDb();
  const a = createItem(db, 'a', { title: 'Dinner' });
  const b = createItem(db, 'a', { title: 'Menu', type: 'note' });
  setItemLink(db, 'a', a.id, b.id);
  const first = pendingSyncPage(db, 1);
  assert.equal(first.hasMore, true);
  assert.equal(first.recordOps.length, 0);
  const second = pendingSyncPage(db, 1, undefined, first.next);
  assert.equal(second.ops[0]?.item_id, b.id);
  assert.equal(second.recordOps[0]?.entity, 'item_link');
});
