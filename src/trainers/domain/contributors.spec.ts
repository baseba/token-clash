import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DomainError } from '../../shared/domain/errors.js';
import { CONTRIBUTORS_FILE, contributorsAt, contributorsFrom, contributorsIn, DOWNLOADED_CONTRIBUTORS } from './contributors.js';

const listed = { id: 48297670, login: 'baseba' };
const isListed = contributorsFrom([listed, { id: 249806540, login: 'j-uribe' }]);

test('a GitHub account on the list is a contributor, matched by id and not by login', () => {
  assert.ok(isListed({ id: listed.id, login: 'renamed-account' }));
  assert.ok(!isListed({ id: 1, login: listed.login }));
});

test('a trainer without GitHub is not a contributor', () => {
  assert.ok(!isListed(undefined));
});

test('without a downloaded list nobody is a contributor', () => {
  assert.ok(!contributorsFrom([])(listed));
});

test('the contributors file is read as a list of GitHub ids and logins, and anything else stops the server with a hint', () => {
  const rows = [listed, { id: 249806540, login: 'j-uribe' }];
  assert.equal(contributorsIn(rows), rows);
  assert.deepEqual(contributorsIn([]), []);
  for (const broken of [{}, null, [null], [{ id: '48297670', login: 'baseba' }], [{ id: 48297670 }], [{ id: 48297670, login: 7 }], [listed, 'baseba'], [{ id: Number.NaN, login: 'nadie' }]]) {
    assert.throws(() => contributorsIn(broken), (error: unknown) => error instanceof DomainError && error.kind === 'unavailable' && /npm run contributors/.test(error.message));
  }
});

test('the downloaded contributors file is a list of GitHub ids and logins sorted by id', { skip: !existsSync(CONTRIBUTORS_FILE) ? 'corre npm run contributors para bajar la lista' : false }, () => {
  assert.ok(DOWNLOADED_CONTRIBUTORS.length > 0);
  for (const row of DOWNLOADED_CONTRIBUTORS) {
    assert.deepEqual(Object.keys(row).sort(), ['id', 'login']);
    assert.ok(Number.isSafeInteger(row.id) && row.id > 0);
    assert.ok(typeof row.login === 'string' && row.login.length > 0);
  }
  const ids = DOWNLOADED_CONTRIBUTORS.map((row) => row.id);
  assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
  assert.equal(new Set(ids).size, ids.length);
});

test('without a downloaded contributors file nobody is a contributor, and a downloaded one is read as is', () => {
  const folder = mkdtempSync(join(tmpdir(), 'contributors-'));
  try {
    assert.deepEqual(contributorsAt(join(folder, 'missing.json')), []);
    const file = join(folder, 'contributors.json');
    writeFileSync(file, JSON.stringify([listed]));
    assert.deepEqual(contributorsAt(file), [listed]);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
