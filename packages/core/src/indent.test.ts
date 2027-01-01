import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allItems, createItem, deleteItem, getItem, indentItem, outdentItem, updateItem } from './index';
import { openMemoryDb } from './test-helpers';

test('repeated Tab skips hidden siblings without reopening completed tasks or creating rows', () => {
  const db = openMemoryDb();
  const add = (title: string, parentId: string | null = null) =>
    createItem(db, 'dev', { title, parentId });
  const parent = add('Visible');
  const child = add('Already nested', parent.id);
  const filtered = add('Hidden by filter');
  const done = add('Completed');
  updateItem(db, 'dev', done.id, { status: 'done', completed_at: '2026-12-30T10:00:00Z' });
  const removed = add('Deleted');
  deleteItem(db, 'dev', removed.id);
  const task = add('Indent me');
  const before = getItem(db, done.id);
  const visible = [parent, child, task].map(i => ({ id: i.id, parentId: i.parent_id }));
  for (let i = 0; i < 2; i++) {
    assert.equal(indentItem(db, 'dev', task.id, visible), parent.id);
    assert.equal(getItem(db, task.id)?.parent_id, parent.id);
    assert.deepEqual(getItem(db, done.id), before);
    assert.equal(getItem(db, removed.id)?.deleted, true);
    assert.equal(getItem(db, filtered.id)?.parent_id, null);
    assert.equal(allItems(db).length, 5);
    outdentItem(db, 'dev', task.id, null);
  }
});

test('Tab on the first visible child cannot nest under a hidden earlier child', () => {
  const db = openMemoryDb();
  const parent = createItem(db, 'dev', { title: 'Parent' });
  const hidden = createItem(db, 'dev', { title: 'Hidden', parentId: parent.id });
  updateItem(db, 'dev', hidden.id, { status: 'done' });
  const task = createItem(db, 'dev', { title: 'First visible', parentId: parent.id });
  const visible = [{ id: parent.id, parentId: null }, { id: task.id, parentId: parent.id }];
  assert.equal(indentItem(db, 'dev', task.id, visible), undefined);
  assert.equal(getItem(db, task.id)?.parent_id, parent.id);
  assert.equal(getItem(db, hidden.id)?.status, 'done');
});
