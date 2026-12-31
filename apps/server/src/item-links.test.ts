import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createItem,
  createUser,
  getUnsyncedRecordOps,
  migrate,
  setItemLink,
  shareItem,
} from '@carbon/core';
import { openDb } from './sqlite';
import { pullSyncPage } from './sync-pull';
import { validateRecordOp, sessionCredentialFor } from './authorize';
import { buildPullPayload } from './federation';
import { validateSyncBody } from './sync-validate';

test('both sides require read to pull, write to modify. Old clients can backfill after upgrading', () => {
  const db = openDb(':memory:');
  migrate(db);
  const alice = createUser(db, { username: 'alice' });
  const bob = createUser(db, { username: 'bob' });
  const cred = sessionCredentialFor(bob.id);
  const a = createItem(db, 'a', { title: 'A', ownerId: alice.id });
  const b = createItem(db, 'a', { title: 'B', type: 'note', ownerId: alice.id });
  const [first, last] = [a.id, b.id].sort() as [string, string];
  setItemLink(db, 'a', a.id, b.id);
  const op = getUnsyncedRecordOps(db).find((r) => r.entity === 'item_link')!;
  const limits = { count: 100, bytes: 1e6, scan: 1000 };
  const links = (user: string, linkSince?: number, need: string[] = []) =>
    pullSyncPage(db, user, 0, 0, need, undefined, limits, 0, linkSince);
  const hasLink = (page: ReturnType<typeof links>) =>
    page.recordOps.some((r) => r.entity === 'item_link');
  assert.equal(hasLink(links(alice.id)), false);
  assert.equal(hasLink(links('local')), false);
  const legacy = links(alice.id);
  assert.ok(
    hasLink(pullSyncPage(db, alice.id, legacy.cursor, legacy.rcursor, [], undefined, limits, 0, 0)),
  );
  assert.ok(validateSyncBody({ linkSince: -1 }));
  shareItem(db, 'a', first, bob.id, 'write');
  const initial = links(bob.id, 0);
  assert.equal(hasLink(initial), false);
  assert.equal(validateRecordOp(db, cred, op), null);
  shareItem(db, 'a', last, bob.id, 'read');
  assert.ok(hasLink(links(bob.id, initial.linkCursor, [last])));
  assert.equal(validateRecordOp(db, cred, op), null);
  shareItem(db, 'a', last, bob.id, 'write');
  assert.ok(validateRecordOp(db, cred, op));
  assert.equal(validateRecordOp(db, cred, { ...op, row_id: 'bad' }), null);
  assert.equal(
    buildPullPayload(db, [first]).records.some((r) => r.entity === 'item_link'),
    false,
  );
  assert.ok(buildPullPayload(db, [first, last]).records.some((r) => r.entity === 'item_link'));
  db.raw.close();
});
