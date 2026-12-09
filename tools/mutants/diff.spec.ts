import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { UnreadableDiff, changedDomainLines, changedLinesSince, isDomainSource } from './diff.js';

const patch = (path: string, ...hunks: string[]) => [`diff --git a/${path} b/${path}`, 'index ab6ba32..ec27417 100644', `--- a/${path}`, `+++ b/${path}`, ...hunks].join('\n');

const lines = (sign: '+' | '-', count: number) => Array.from({ length: count }, (_, index) => `${sign}line ${index}`);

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
    patch('src/arena/domain/party.ts', '@@ -10,2 +10,3 @@ export class Party {', ...lines('-', 2), ...lines('+', 3), '@@ -40,3 +42,0 @@ x', ...lines('-', 3), '@@ -50 +49 @@ y', '-old', '+new'),
    patch('src/arena/domain/party.spec.ts', '@@ -1,0 +2,2 @@', ...lines('+', 2)),
  ].join('\n');
  assert.deepEqual(changedDomainLines(diff), [
    { file: 'src/arena/domain/party.ts', from: 10, to: 12 },
    { file: 'src/arena/domain/party.ts', from: 49, to: 49 },
  ]);
});

test('a new file counts whole, a deleted one not at all, and touching hunks merge', () => {
  const created = ['diff --git a/src/tower/domain/new.ts b/src/tower/domain/new.ts', 'new file mode 100644', '--- /dev/null', '+++ b/src/tower/domain/new.ts', '@@ -0,0 +1,4 @@', ...lines('+', 4)].join('\n');
  const deleted = ['diff --git a/src/tower/domain/old.ts b/src/tower/domain/old.ts', 'deleted file mode 100644', '--- a/src/tower/domain/old.ts', '+++ /dev/null', '@@ -1,4 +0,0 @@', ...lines('-', 4)].join('\n');
  const touching = patch('src/tower/domain/lab.ts', '@@ -3 +3,2 @@', '-a', ...lines('+', 2), '@@ -6 +5,2 @@', '-b', ...lines('+', 2), '\\ No newline at end of file');
  assert.deepEqual(changedDomainLines([created, deleted, touching].join('\n')), [
    { file: 'src/tower/domain/lab.ts', from: 3, to: 6 },
    { file: 'src/tower/domain/new.ts', from: 1, to: 4 },
  ]);
});

test('an added line that looks like a file header stays inside its hunk', () => {
  const diff = patch('src/arena/domain/party.ts', '@@ -1,0 +2,2 @@', '+++ counter;', '+--- other;', '@@ -8,0 +10 @@', '+x');
  assert.deepEqual(changedDomainLines(diff), [
    { file: 'src/arena/domain/party.ts', from: 2, to: 3 },
    { file: 'src/arena/domain/party.ts', from: 10, to: 10 },
  ]);
});

test('a diff the parser cannot read is an error, not an empty check', () => {
  assert.throws(() => changedDomainLines(patch('src/arena/domain/party.ts', '@@ broken @@')), UnreadableDiff);
  assert.throws(() => changedDomainLines('+++ "b/src/arena/domain/pa\\303\\261o.ts"'), UnreadableDiff);
  assert.throws(() => changedDomainLines(patch('src/arena/domain/party.ts', '@@ -1 +1,2 @@', '-a', '+b')), new UnreadableDiff('the diff ends inside a hunk'));
  assert.throws(() => changedDomainLines(patch('src/arena/domain/party.ts', '@@ -1 +1 @@', ' context')), UnreadableDiff);
});

test('git reports the changed domain lines of a real repository, with odd content, a space and a non-ASCII letter in a path', () => {
  const directory = mkdtempSync(join(tmpdir(), 'mutants-diff-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=mutants', '-c', 'user.email=mutants@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: directory, stdio: 'ignore' });
  try {
    mkdirSync(join(directory, 'src/a/domain'), { recursive: true });
    writeFileSync(join(directory, 'src/a/domain/rule.ts'), ['one', 'two', 'three', 'four'].join('\n') + '\n');
    writeFileSync(join(directory, 'src/a/domain/two words.ts'), 'one\n');
    writeFileSync(join(directory, 'src/a/domain/año.ts'), 'one\n');
    git('init', '--quiet');
    git('add', '.');
    git('commit', '--quiet', '-m', 'base');
    writeFileSync(join(directory, 'src/a/domain/rule.ts'), ['one', '++ two', 'three', 'four', 'five'].join('\n') + '\n');
    writeFileSync(join(directory, 'src/a/domain/two words.ts'), 'one\nmore\n');
    writeFileSync(join(directory, 'src/a/domain/año.ts'), 'one\nmore\n');
    git('commit', '--quiet', '-am', 'change');
    assert.deepEqual(changedLinesSince(directory, 'HEAD~1'), [
      { file: 'src/a/domain/año.ts', from: 2, to: 2 },
      { file: 'src/a/domain/rule.ts', from: 2, to: 2 },
      { file: 'src/a/domain/rule.ts', from: 5, to: 5 },
      { file: 'src/a/domain/two words.ts', from: 2, to: 2 },
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
