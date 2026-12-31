import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate, createItem, setItemDepLink, type Db, type SqlParams } from '@carbon/core';
import { taskOutline } from './taskOutline';
import { DEFAULT_PREFS, baseDefaultFilters } from './views';
import { queryRoots } from './listQuery';

test('outline keeps hierarchy, filters blocked children, and folds whole branches without duplicate matches', () => {
  const sql = new DatabaseSync(':memory:');
  const db: Db = {
    run(q, p: SqlParams = []) {
      sql.prepare(q).run(...p);
    },
    get<T>(q: string, p: SqlParams = []) {
      return sql.prepare(q).get(...p) as T | undefined;
    },
    all<T>(q: string, p: SqlParams = []) {
      return sql.prepare(q).all(...p) as T[];
    },
    transaction(fn) {
      return fn();
    },
    exec(q) {
      sql.exec(q);
    },
  };
  try {
    migrate(db);
    const parent = createItem(db, 'a', { title: 'Dinner', flagged: true });
    const pasta = createItem(db, 'a', { title: 'Pasta', parentId: parent.id });
    const tomatoes = createItem(db, 'a', { title: 'Tomatoes', parentId: pasta.id, flagged: true });
    const basil = createItem(db, 'a', { title: 'Basil', parentId: pasta.id });
    createItem(db, 'a', {
      title: 'Deferred',
      parentId: parent.id,
      deferDate: '2999-01-01T00:00:00Z',
    });
    createItem(db, 'a', { type: 'note', title: 'Menu', parentId: parent.id });
    setItemDepLink(db, 'a', tomatoes.id, basil.id, false);
    const prefs = { ...DEFAULT_PREFS, filters: baseDefaultFilters('today') };
    const roots = queryRoots(db, 'today', prefs);
    const today = taskOutline(db, roots, 'today', prefs, new Set());
    assert.deepEqual(
      today.items.map((i) => i.title),
      ['Dinner', 'Pasta', 'Tomatoes', 'Menu'],
    );
    assert.equal(today.depth.get(tomatoes.id), 2);
    const inbox = taskOutline(
      db,
      queryRoots(db, 'inbox', DEFAULT_PREFS),
      'inbox',
      DEFAULT_PREFS,
      new Set(),
    );
    assert.deepEqual(
      inbox.items.map((i) => i.title),
      ['Dinner', 'Pasta', 'Tomatoes', 'Basil', 'Deferred', 'Menu'],
    );
    const folded = taskOutline(db, roots, 'today', prefs, new Set([pasta.id]));
    assert.deepEqual(
      folded.items.map((i) => i.title),
      ['Dinner', 'Pasta', 'Menu'],
    );
    assert.ok(folded.parents.has(pasta.id));
    const filtered = { ...prefs, filters: { ...prefs.filters, flaggedOnly: true } };
    const onlyFlags = taskOutline(db, roots, 'flagged', filtered, new Set([pasta.id]));
    assert.deepEqual(
      onlyFlags.items.map((i) => i.title),
      ['Dinner', 'Tomatoes'],
    );
    assert.equal(onlyFlags.depth.get(tomatoes.id), 1);
    assert.ok(
      taskOutline(db, roots, 'flagged', filtered, new Set([parent.id])).parents.has(parent.id),
    );
  } finally {
    sql.close();
  }
});
