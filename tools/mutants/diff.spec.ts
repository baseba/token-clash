import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UnreadableDiff, changedDomainLines, isDomainSource } from './diff.js';

const patch = (path: string, ...hunks: string[]) => [`diff --git a/${path} b/${path}`, 'index ab6ba32..ec27417 100644', `--- a/${path}`, `+++ b/${path}`, ...hunks].join('\n');

test('only production files under a domain/ folder of src/ are checked', () => {
  assert.equal(isDomainSource('src/combat/domain/battle.ts'), true);
  assert.equal(isDomainSource('src/combat/domain/engine/effects.ts'), true);
  assert.equal(isDomainSource('src/combat/domain/battle.spec.ts'), false);
  assert.equal(isDomainSource('src/combat/application/skynet.service.ts'), false);
  assert.equal(isDomainSource('web/domain/x.ts'), false);
  assert.equal(isDomainSource('src/catalog/data/movedex.json'), false);
});

test('each hunk gives the lines it adds or rewrites in the new file, and a pure deletion gives none', () => {
  const diff = [
    patch('src/arena/domain/party.ts', '@@ -10,2 +10,3 @@ export class Party {', '-a', '+b', '@@ -40,3 +42,0 @@ x', '@@ -50 +49 @@ y'),
    patch('src/arena/domain/party.spec.ts', '@@ -1,0 +2,9 @@'),
    patch('src/arena/application/queue.service.ts', '@@ -1,0 +2,9 @@'),
  ].join('\n');
  assert.deepEqual(changedDomainLines(diff), [
    { file: 'src/arena/domain/party.ts', from: 10, to: 12 },
    { file: 'src/arena/domain/party.ts', from: 49, to: 49 },
  ]);
});

test('a new file counts whole, a deleted one not at all, and touching hunks merge', () => {
  const created = ['diff --git a/src/tower/domain/new.ts b/src/tower/domain/new.ts', 'new file mode 100644', '--- /dev/null', '+++ b/src/tower/domain/new.ts', '@@ -0,0 +1,4 @@'].join('\n');
  const deleted = ['diff --git a/src/tower/domain/old.ts b/src/tower/domain/old.ts', 'deleted file mode 100644', '--- a/src/tower/domain/old.ts', '+++ /dev/null', '@@ -1,4 +0,0 @@'].join('\n');
  const touching = patch('src/tower/domain/lab.ts', '@@ -3 +3,2 @@', '@@ -6 +5,2 @@');
  assert.deepEqual(changedDomainLines([created, deleted, touching].join('\n')), [
    { file: 'src/tower/domain/lab.ts', from: 3, to: 6 },
    { file: 'src/tower/domain/new.ts', from: 1, to: 4 },
  ]);
});

test('a diff the parser cannot read is an error, not an empty check', () => {
  assert.throws(() => changedDomainLines(patch('src/arena/domain/party.ts', '@@ broken @@')), UnreadableDiff);
  assert.throws(() => changedDomainLines('+++ "b/src/arena/domain/pa\\303\\261o.ts"'), UnreadableDiff);
});
