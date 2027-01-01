import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createItem, getChildren, getItem } from '@carbon/core';

test('clipboard carries a branch across views and consumes a cut only after a valid paste', async () => {
  Object.assign(globalThis, {
    localStorage: { getItem: () => null, setItem() {}, removeItem() {}, length: 0 },
    window: Object.assign(new EventTarget(), { getSelection: () => null }),
    document: Object.assign(new EventTarget(), { querySelector: () => null }),
  });
  const live = await import('./db');
  const store = new Map<string, unknown>();
  const kv = {
    async get(key: string) { return store.get(key); },
    async put(key: string, value: unknown) { store.set(key, value); },
    async del(key: string) { store.delete(key); },
  };
  live.setKvSeam({ ...kv, transaction: async fn => fn(kv) });
  live.setBcFactory(() => ({ onmessage: null, postMessage() {}, close() {} }));
  const { useStore } = await import('./store');
  const { handleTaskClipboard, duplicateTask } = await import('./taskClipboard');
  const { db, deviceId } = await live.initDb();
  try {
    const root = createItem(db, deviceId, { title: 'Root' });
    const child = createItem(db, deviceId, { title: 'Child', parentId: root.id });
    const project = createItem(db, deviceId, { title: 'Project', type: 'project' });
    useStore.setState({ ready: true, selectedId: root.id });
    const data = new Map<string, string>();
    function dispatch(type: string, path = '/inbox') {
      const e = Object.assign(new Event(type, { cancelable: true }), {
        clipboardData: { setData: data.set.bind(data), getData: data.get.bind(data) },
      });
      handleTaskClipboard(e as unknown as ClipboardEvent, path);
      return e.defaultPrevented;
    }
    assert.ok(dispatch('copy'));
    assert.match(data.get('text/plain')!, /Root\n  \* \[ \] Child/);
    duplicateTask(root.id);
    assert.notEqual(useStore.getState().selectedId, root.id);
    useStore.getState().select(null);
    assert.ok(dispatch('paste', '/project/' + project.id));
    const copy = getChildren(db, project.id)[0]!;
    assert.equal(getChildren(db, copy.id)[0]?.title, child.title);
    assert.ok(dispatch('cut'));
    useStore.getState().select(getChildren(db, copy.id)[0]!.id);
    dispatch('paste');
    assert.equal(getItem(db, copy.id)?.parent_id, project.id);
    useStore.getState().select(root.id);
    assert.ok(dispatch('paste'));
    assert.equal(getItem(db, copy.id)?.parent_id, null);
    assert.equal(dispatch('paste'), false);
  } finally {
    live.resetDbForTest();
  }
});
