import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UsageError, parseTargets, sandboxIgnores, strykerOptions, toMutant } from './cli.js';

test('a target is a production file under src/, whole or as a line range', () => {
  assert.deepEqual(parseTargets(['--mutate', 'src/arena/domain/party.ts:10-20', '--mutate', 'src/combat/domain/battle.ts']), [
    { file: 'src/arena/domain/party.ts', from: 10, to: 20 },
    { file: 'src/combat/domain/battle.ts', from: 1, to: Number.MAX_SAFE_INTEGER },
  ]);
});

test('a spec, a file outside src/, a backwards range or a stray argument is a usage error', () => {
  for (const args of [['--mutate', 'src/arena/domain/party.spec.ts'], ['--mutate', 'tools/mutants/cli.ts'], ['--mutate', 'src/arena/domain/party.ts:20-10'], ['src/arena/domain/party.ts'], []]) {
    assert.throws(() => parseTargets(args), UsageError, args.join(' '));
  }
});

test('Stryker mutates the same ranges and runs the compiled specs', () => {
  const options = strykerOptions([{ file: 'src/a/domain/b.ts', from: 3, to: 9 }, { file: 'src/a/domain/c.ts', from: 1, to: Number.MAX_SAFE_INTEGER }], ['src/a/domain/b.spec.ts'], []);
  assert.deepEqual(options.mutate, ['src/a/domain/b.ts:3-9', 'src/a/domain/c.ts']);
  assert.deepEqual(options.nodeTest, { testFiles: ['dist/src/a/domain/b.spec.js'] });
});

test('the sandbox skips what git ignores at the root, but never part of src/', () => {
  assert.deepEqual(sandboxIgnores(['node_modules', 'data/', '', 'assets/cache', 'src/trainers/data/contributors.json', '/dist'].join('\n')), [
    '/.audit',
    '/node_modules',
    '/data/',
    '/assets/cache',
    '/dist',
  ]);
});

test('a Stryker result becomes a mutant with its one-based line and the code it replaces', () => {
  const lines = ['const lock = 1;', '  if (lock != null && ready) {'];
  const mutant = toMutant(
    { id: '7', fileName: '/repo/src/a/domain/b.ts', mutatorName: 'EqualityOperator', replacement: 'lock == null', status: 'Survived', coveredBy: ['t'], location: { start: { line: 2, column: 7 }, end: { line: 2, column: 19 } } },
    'src/a/domain/b.ts',
    lines,
  );
  assert.deepEqual(mutant, { file: 'src/a/domain/b.ts', line: 2, column: 7, mutator: 'EqualityOperator', original: 'lock != null', replacement: 'lock == null', status: 'Survived', coveredBy: ['t'] });
});
