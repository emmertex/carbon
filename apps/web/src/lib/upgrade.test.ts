import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createItem,
  sha256Hex,
  getSchemaVersion,
  LATEST_SCHEMA_VERSION,
  getItem,
  listPlan,
  listSessions,
  type Db,
  type SqlParams,
} from '@carbon/core';

const storage = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
    key: () => null,
    length: 0,
  },
  window: new EventTarget(),
  document: new EventTarget(),
});
const live = await import('./db');
const { setBlobStoreForTest, getBlob } = await import('./blobs');
const files = new Map<string, unknown>();
setBlobStoreForTest({
  async getItem(k: string) {
    return files.get(k) ?? null;
  },
  async setItem(k: string, v: unknown) {
    files.set(k, v);
    return v;
  },
  async keys() {
    return [...files.keys()];
  },
} as Parameters<typeof setBlobStoreForTest>[0]);
const { inspectBackup, applyImport } = await import('./backup');
const store = new Map<string, unknown>();
const kv = {
  async get(k: string) {
    return store.get(k);
  },
  async put(k: string, v: unknown) {
    store.set(k, v);
  },
  async del(k: string) {
    store.delete(k);
  },
};
live.setKvSeam({ ...kv, transaction: async (fn) => fn(kv) });
live.setBcFactory(() => ({ onmessage: null, postMessage() {}, close() {} }));

// Recreate the last 1.x schema, using the actual 1.3.6 package when supplied.
async function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'carbon-upgrade-'));
  const path = join(dir, 'v1.db');
  const sqlite = new DatabaseSync(path);
  const db: Db = {
    run(sql, p: SqlParams = []) {
      sqlite.prepare(sql).run(...p);
    },
    get<T>(sql: string, p: SqlParams = []) {
      return sqlite.prepare(sql).get(...p) as T | undefined;
    },
    all<T>(sql: string, p: SqlParams = []) {
      return sqlite.prepare(sql).all(...p) as T[];
    },
    exec(sql) {
      sqlite.exec(sql);
    },
    transaction(fn) {
      sqlite.exec('BEGIN');
      try {
        const v = fn();
        sqlite.exec('COMMIT');
        return v;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
  };
  const old: typeof import('@carbon/core') = process.env.CARBON_TEST_V1_CORE
    ? await import(process.env.CARBON_TEST_V1_CORE)
    : await import('@carbon/core');
  old.migrate(db);
  if (getSchemaVersion(db) === 28)
    db.exec("DROP TABLE item_links; UPDATE meta SET value='27' WHERE key='schema_version'");
  assert.equal(getSchemaVersion(db), 27);
  const uid = old.createUser(db, { username: 'fixture' }).id;
  const project = old.createItem(db, 'old', { type: 'project', title: 'Home', ownerId: uid });
  const task = old.createItem(db, 'old', { title: 'Cook', parentId: project.id, ownerId: uid });
  const child = old.createItem(db, 'old', { title: 'Chop', parentId: task.id, ownerId: uid });
  const next = old.createItem(db, 'old', { title: 'Serve', parentId: task.id, ownerId: uid });
  old.setItemDepLink(db, 'old', child.id, next.id, false);
  old.updateItem(db, 'old', child.id, {
    reminder_at: '2027-02-01T06:00:00.000Z',
    geo: '{"lat":-37,"lng":145}',
  });
  const note = old.createItem(db, 'old', {
    type: 'note',
    title: 'Recipe',
    metadata: { noteMode: 'recipe' },
    note: '## Ingredients\nServes: 2\n* 100 g rice',
    ownerId: uid,
  });
  const image = new TextEncoder().encode('fixture file');
  const hash = await sha256Hex(image);
  old.addAttachment(db, 'old', {
    parentType: 'item',
    parentId: note.id,
    itemId: note.id,
    filename: 'recipe.txt',
    mimeType: 'text/plain',
    size: image.length,
    hash,
    createdBy: uid,
  });
  old.addToPlan(db, 'old', uid, task.id);
  old.startTask(db, 'old', child.id, uid);
  old.stopActive(db, 'old', uid);
  sqlite.close();
  const bytes = new Uint8Array(readFileSync(path));
  rmSync(dir, { recursive: true });
  const manifest = old.buildBackupManifest({
    db: bytes,
    blobs: [{ hash, bytes: image }],
    missing: [],
  });
  manifest.db_checksum = await sha256Hex(bytes);
  return { uid, task, child, note, bytes, manifest, hash };
}

test('1.3.6 backup → offline v2 preview, merge twice and reopen without losing nested tasks or time', async () => {
  const { uid, task, child, note, manifest, hash } = await fixture();
  const file = (data: unknown) => new File([JSON.stringify(data)], 'backup.json');
  const { db, deviceId } = await live.initDb();
  try {
    const existing = createItem(db, deviceId, { title: 'Keep me' });
    await assert.rejects(
      inspectBackup(file({ ...manifest, db_checksum: '0'.repeat(64) })),
      /checksum/,
    );
    const parsed = await inspectBackup(file(manifest));
    assert.equal(parsed.schema, 27);
    assert.equal(parsed.itemCount, 5);
    assert.equal(parsed.timeCount, 2);
    assert.ok(!getItem(db, task.id));
    for (let i = 0; i < 2; i++) await applyImport(parsed, { [uid]: { action: 'local' } });
    live.resetDbForTest();
    const { db: reopened } = await live.initDb();
    assert.equal(getSchemaVersion(reopened), LATEST_SCHEMA_VERSION);
    assert.equal(getItem(reopened, existing.id)?.title, 'Keep me');
    assert.equal(getItem(reopened, child.id)?.parent_id, task.id);
    assert.equal(
      reopened.all('SELECT * FROM item_deps WHERE pred_id=? AND deleted=0', [child.id]).length,
      1,
    );
    assert.ok(getItem(reopened, child.id)?.geo);
    assert.ok(getItem(reopened, child.id)?.reminder_at);
    assert.equal(getItem(reopened, note.id)?.note, note.note);
    assert.equal(await (await getBlob(hash, 'text/plain'))?.text(), 'fixture file');
    assert.equal(listPlan(reopened, null).length, 1);
    assert.equal(listSessions(reopened, '2000-01-01', '2100-01-01', null).length, 1);
    assert.equal(reopened.all('SELECT id FROM time_logs').length, 2);
  } finally {
    live.resetDbForTest();
  }
});

test('in-place v27 browser upgrade retains the account and pending oplog after reopen', async () => {
  const { bytes, uid, task, child } = await fixture();
  store.clear();
  store.set('db|local|local', { gen: 1, snap: bytes });
  try {
    const { db } = await live.initDb();
    assert.equal(getSchemaVersion(db), LATEST_SCHEMA_VERSION);
    const pending = db.all('SELECT id FROM ops WHERE synced=0');
    assert.ok(pending.length > 0);
    live.resetDbForTest();
    const { db: reopened } = await live.initDb();
    assert.deepEqual(reopened.all('SELECT id FROM ops WHERE synced=0'), pending);
    assert.equal(getItem(reopened, child.id)?.parent_id, task.id);
    assert.equal(
      reopened.all('SELECT * FROM item_deps WHERE pred_id=? AND deleted=0', [child.id]).length,
      1,
    );
    assert.equal(getItem(reopened, task.id)?.owner_id, uid);
    assert.equal(listSessions(reopened, '2000-01-01', '2100-01-01', uid).length, 1);
  } finally {
    live.resetDbForTest();
  }
});
