import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openMemoryDb } from './test-helpers';
import {
  captureTask, createItem, createTag, deleteItem, getChildren, getItem, getItemTags,
  getPredecessors, linkedItems, pasteTask, setItemDepLink, setItemLink, setItemTags, updateItem,
} from './index';

test('duplicate snapshots a branch, preserves order and remaps internal relationships', () => {
  const db = openMemoryDb();
  const root = createItem(db, 'a', { title: 'Original', orderMode: 'sequential' });
  const next = createItem(db, 'a', { title: 'Next' });
  const child = createItem(db, 'a', { title: 'Child', parentId: root.id });
  const second = createItem(db, 'a', { title: 'Second', parentId: root.id });
  const note = createItem(db, 'a', { type: 'note', title: 'Note', note: 'Body', parentId: child.id });
  deleteItem(db, 'a', createItem(db, 'a', { title: 'Gone', parentId: root.id }).id);
  updateItem(db, 'a', child.id, { status: 'done', estimate_minutes: 15 });
  setItemTags(db, 'a', child.id, [createTag(db, 'a', 'Test').id]);
  setItemLink(db, 'a', note.id, second.id);
  setItemDepLink(db, 'a', child.id, second.id, false);
  const clip = captureTask(db, root.id);
  updateItem(db, 'a', root.id, { title: 'Changed' });
  const copy = pasteTask(db, 'a', clip, { after: root.id }, null);
  assert.deepEqual(getChildren(db, null).map(i => i.id), [root.id, copy, next.id]);
  assert.equal(getItem(db, copy)?.title, 'Original');
  assert.equal(getItem(db, copy)?.order_mode, 'sequential');
  const children = getChildren(db, copy);
  assert.deepEqual(children.map(i => i.title), ['Child', 'Second']);
  const first = children[0]!;
  assert.notEqual(first.id, child.id);
  assert.equal(first.estimate_minutes, 15);
  assert.equal(first.status, 'done');
  assert.deepEqual(getItemTags(db, first.id), getItemTags(db, child.id));
  const nested = getChildren(db, first.id)[0]!;
  assert.equal(nested.note, 'Body');
  assert.deepEqual(linkedItems(db, nested.id), [children[1]]);
  assert.deepEqual(getPredecessors(db, children[1]!.id), [first]);
  const again = pasteTask(db, 'a', clip, { parent: child.id }, null);
  assert.notEqual(again, copy);
  assert.equal(getChildren(db, again).length, 2);
});

test('cut moves once requested, keeps IDs and rejects cycles and missing destinations', () => {
  const db = openMemoryDb();
  const root = createItem(db, 'a', { title: 'Root' });
  const child = createItem(db, 'a', { title: 'Child', parentId: root.id });
  const clip = captureTask(db, root.id, true);
  for (const target of [{ parent: child.id }, { after: child.id }, { after: root.id }, { after: 'missing' }])
    assert.throws(() => pasteTask(db, 'a', clip, target, null));
  assert.equal(getItem(db, root.id)?.parent_id, null);
  const project = createItem(db, 'a', { title: 'Project', type: 'project' });
  assert.equal(pasteTask(db, 'a', clip, { parent: project.id }, null), root.id);
  assert.equal(getItem(db, root.id)?.parent_id, project.id);
  assert.equal(getItem(db, child.id)?.parent_id, root.id);
});
