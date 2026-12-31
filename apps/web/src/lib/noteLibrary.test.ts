import { strict as assert } from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { Db, SqlParams } from '@carbon/core';

// noteMeta uses the same local preferences as the app.
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
});
const { readLibrary, libraryGroups } = await import('./noteLibrary');

test('library preserves v1.3 notes, nested parents and recipe metadata, including incomplete syncs', () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(`
      CREATE TABLE items (id TEXT PRIMARY KEY, type TEXT, title TEXT, parent_id TEXT,
        updated_at TEXT, deleted INTEGER, metadata TEXT, note TEXT, thumb TEXT);
      INSERT INTO items VALUES
        ('home','project','Home',NULL,'1',0,NULL,NULL,NULL),
        ('dinner','task','Dinner','home','2',0,NULL,NULL,NULL),
        ('plan','note','Menu','dinner','1',0,'{"pinned":true}','Pasta and salad',NULL),
        ('pasta','note','Roast tomato pasta','dinner','2',0,'{"noteMode":"recipe","recipe":{"servings":4}}','Basil',NULL),
        ('legacy','note','Recipe ideas',NULL,'3',0,NULL,NULL,NULL),
        ('orphan','note','Shopping','absent','4',0,'malformed','Tomatoes',NULL),
        ('cycle','note','Someday','cycle','5',0,'{"pinned":"false"}',NULL,NULL),
        ('deleted','note','Old menu','dinner','6',1,NULL,NULL,NULL);
    `);
    const db: Pick<Db, 'all' | 'get'> = {
      all: <T>(sql: string, params: SqlParams = []) => sqlite.prepare(sql).all(...params) as T[],
      get: <T>(sql: string, params: SqlParams = []) =>
        sqlite.prepare(sql).get(...params) as T | undefined,
    };
    const { projects, documents } = readLibrary(db);
    assert.deepEqual(
      projects.map((p) => p.title),
      ['Home'],
    );
    const notes = libraryGroups(documents, false, '', '');
    assert.deepEqual(
      notes.pinned.map((n) => n.id),
      ['plan'],
    );
    assert.deepEqual(
      notes.recent.map((n) => n.id),
      ['cycle', 'orphan', 'legacy'],
    );
    assert.deepEqual(
      libraryGroups(documents, false, 'home', 'PASTA').pinned.map((n) => n.id),
      ['plan'],
    );
    assert.deepEqual(
      libraryGroups(documents, true, 'home', '  bAsIl  ').recent.map((n) => n.id),
      ['pasta'],
    );
    assert.deepEqual(libraryGroups(documents, true, '', 'Menu'), { pinned: [], recent: [] });
    assert.deepEqual(libraryGroups(documents, false, 'home', 'shopping'), {
      pinned: [],
      recent: [],
    });
  } finally {
    sqlite.close();
  }
});
