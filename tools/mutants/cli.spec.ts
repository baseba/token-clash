import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { MutantResult } from '@stryker-mutator/api/core';
import { determineHitLimitReached } from '@stryker-mutator/api/test-runner';
import { z } from 'zod';
import {
  INCREMENTAL_FILE,
  MAX_CHANGED_LINES,
  UsageError,
  exactRange,
  lineCount,
  parseRequest,
  parseTargets,
  run,
  sandboxIgnores,
  strykerOptions,
  summaryMarkdown,
  timedOutByTheClock,
  toMutant,
  withRechecks,
} from './cli.js';

const FIXTURE = fileURLToPath(new URL('../../../tools/stryker-node-test/fixtures/stryker/', import.meta.url));
const DRIVER = fileURLToPath(new URL('../stryker-node-test/testing/stryker-fixture.js', import.meta.url));

const Position = z.object({ line: z.number(), column: z.number() });
const Mutants = z.array(
  z.object({
    id: z.string(),
    fileName: z.string(),
    mutatorName: z.string(),
    replacement: z.string(),
    location: z.object({ start: Position, end: Position }),
    status: z.enum(['Killed', 'Survived', 'NoCoverage', 'CompileError', 'RuntimeError', 'Timeout', 'Ignored', 'Pending']),
  }),
);

function strykerOnFixture(patterns: readonly string[]): MutantResult[] {
  const environment = { ...process.env };
  delete environment.NODE_TEST_CONTEXT;
  const directory = mkdtempSync(join(tmpdir(), 'mutants-recheck-'));
  try {
    const output = join(directory, 'mutants.json');
    execFileSync(process.execPath, [DRIVER, output, ...patterns], { cwd: FIXTURE, env: environment, stdio: ['ignore', 'ignore', 'pipe'] });
    return Mutants.parse(JSON.parse(readFileSync(output, 'utf8')));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const HIT_LIMIT_REASON = determineHitLimitReached(501, 500)?.reason;

const result = (overrides: Partial<MutantResult>): MutantResult => ({
  id: '1',
  fileName: 'src/a/domain/b.ts',
  mutatorName: 'EqualityOperator',
  replacement: 'a <= b',
  status: 'Timeout',
  location: { start: { line: 2, column: 7 }, end: { line: 2, column: 12 } },
  ...overrides,
});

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

test('Stryker mutates the same ranges and runs the compiled specs under their source names', () => {
  const options = strykerOptions([{ file: 'src/a/domain/b.ts', from: 3, to: 9 }, { file: 'src/a/domain/c.ts', from: 1, to: Number.MAX_SAFE_INTEGER }], ['src/a/domain/b.spec.ts'], []);
  assert.deepEqual(options.mutate, ['src/a/domain/b.ts:3-9', 'src/a/domain/c.ts']);
  assert.deepEqual(options.nodeTest, { testFiles: [{ compiled: 'dist/src/a/domain/b.spec.js', source: 'src/a/domain/b.spec.ts' }] });
});

test('the sandbox skips what git ignores at the root, but never part of src/', () => {
  assert.deepEqual(sandboxIgnores(['node_modules', 'data/', '', 'assets/cache', 'src/trainers/data/contributors.json', '/dist'].join('\n')), [
    '/node_modules',
    '/data/',
    '/assets/cache',
    '/dist',
  ]);
});

test('a Stryker result becomes a mutant with its one-based line, its span and the code it replaces', () => {
  const lines = ['const lock = 1;', '  if (lock != null && ready) {'];
  const mutant = toMutant(
    { id: '7', fileName: '/repo/src/a/domain/b.ts', mutatorName: 'EqualityOperator', replacement: 'lock == null', status: 'Survived', coveredBy: ['t'], location: { start: { line: 2, column: 7 }, end: { line: 2, column: 19 } } },
    'src/a/domain/b.ts',
    lines,
  );
  assert.deepEqual(mutant, { file: 'src/a/domain/b.ts', line: 2, span: '2:7-2:19', mutator: 'EqualityOperator', original: 'lock != null', replacement: 'lock == null', status: 'Survived', coveredBy: ['t'] });
});

test('only a timeout the clock measured is checked again: a reached hit limit counted the loop itself', () => {
  assert.equal(timedOutByTheClock(result({})), true);
  assert.equal(timedOutByTheClock(result({ statusReason: HIT_LIMIT_REASON })), false);
  assert.equal(timedOutByTheClock(result({ status: 'Killed' })), false);
  assert.deepEqual(withRechecks([result({ statusReason: HIT_LIMIT_REASON })], [result({ status: 'Survived' })]).map((mutant) => mutant.status), ['Timeout']);
});

test('a timed-out mutant takes the status of its second run, fails when that run missed it, and every other mutant keeps its first', () => {
  const loop = result({});
  const missed = result({ id: '2', location: { start: { line: 3, column: 7 }, end: { line: 3, column: 12 } } });
  const killed = result({ id: '3', replacement: 'a >= b', status: 'Killed' });
  const rechecked = withRechecks([loop, missed, killed], [result({ id: '9', status: 'Survived' }), result({ id: '8', replacement: 'a >= b', status: 'Survived' })]);
  assert.deepEqual(rechecked.map((mutant) => mutant.status), ['Survived', 'Pending', 'Killed']);
});

test('the exact range of a mutant makes Stryker mutate that same mutant again', () => {
  const first = strykerOnFixture([]);
  const chosen = first.filter((mutant) => mutant.replacement === 'value >= 10' || mutant.replacement === 'count -= 1');
  assert.equal(chosen.length, 2);
  const again = strykerOnFixture(chosen.map((mutant) => exactRange('counter.js', mutant)));
  for (const mutant of chosen) {
    const same = again.find((found) => found.replacement === mutant.replacement && JSON.stringify(found.location) === JSON.stringify(mutant.location));
    assert.equal(same?.status, mutant.status, mutant.replacement);
  }
  assert.deepEqual(withRechecks(first, again).map((mutant) => mutant.status), first.map((mutant) => mutant.status));
});

test('--base alone asks for the domain lines changed since a git ref, and anything else is the --mutate form', () => {
  assert.deepEqual(parseRequest(['--base', 'origin/main']), { kind: 'diff', base: 'origin/main' });
  assert.deepEqual(parseRequest(['--mutate', 'src/a/domain/b.ts']), { kind: 'targets', targets: [{ file: 'src/a/domain/b.ts', from: 1, to: Number.MAX_SAFE_INTEGER }] });
  for (const args of [['--base'], ['--base', '--mutate'], ['--base', 'origin/main', '--mutate', 'src/a/domain/b.ts']]) assert.throws(() => parseRequest(args), UsageError, args.join(' '));
});

test('the changed lines are counted range by range, both ends included', () => {
  assert.equal(lineCount([{ file: 'src/a/domain/b.ts', from: 3, to: 9 }, { file: 'src/a/domain/c.ts', from: 1, to: 1 }]), 8);
});

test('only the --base form keeps incremental results between runs', () => {
  const targets = [{ file: 'src/a/domain/b.ts', from: 3, to: 9 }];
  assert.equal(strykerOptions(targets, [], []).incremental, false);
  const incremental = strykerOptions(targets, [], [], INCREMENTAL_FILE);
  assert.equal(incremental.incremental, true);
  assert.equal(incremental.incrementalFile, INCREMENTAL_FILE);
});

test('the step summary fences the report with more backticks than any line holds', () => {
  assert.equal(summaryMarkdown(['a', 'b']), ['### mutants', '', '```text', 'a', 'b', '```', ''].join('\n'));
  assert.equal(summaryMarkdown(['const quote = ```x```']).split('\n')[2], '````text');
});

function repositoryWithDomainChange(changedLines: number): string {
  const directory = mkdtempSync(join(tmpdir(), 'mutants-base-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=mutants', '-c', 'user.email=mutants@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: directory, stdio: 'ignore' });
  mkdirSync(join(directory, 'src/a/domain'), { recursive: true });
  writeFileSync(join(directory, 'src/a/domain/rule.ts'), 'export const one = 1;\n');
  writeFileSync(join(directory, 'src/a/domain/rule.spec.ts'), 'export const spec = 1;\n');
  git('init', '--quiet');
  git('add', '.');
  git('commit', '--quiet', '-m', 'base');
  writeFileSync(join(directory, 'src/a/domain/rule.spec.ts'), 'export const spec = 2;\n');
  writeFileSync(join(directory, 'src/a/domain/rule.ts'), Array.from({ length: changedLines }, (_, index) => `export const line${index} = ${index};`).join('\n') + '\n');
  git('commit', '--quiet', '-am', 'change');
  return directory;
}

test('with no production line changed under domain/, the --base form passes without starting Stryker', async () => {
  const directory = repositoryWithDomainChange(0);
  try {
    writeFileSync(join(directory, 'src/a/domain/rule.ts'), 'export const one = 1;\n');
    execFileSync('git', ['-c', 'user.name=mutants', '-c', 'user.email=mutants@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-am', 'only the spec changes'], { cwd: directory, stdio: 'ignore' });
    const summary = join(directory, 'summary.md');
    assert.equal(await run(['--base', 'HEAD~2'], directory, summary), 0);
    assert.match(readFileSync(summary, 'utf8'), /no production line under a domain\/ folder changed since HEAD~2/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('more changed domain lines than one run checks fail and ask to split the pull request', async () => {
  const directory = repositoryWithDomainChange(MAX_CHANGED_LINES + 1);
  try {
    const summary = join(directory, 'summary.md');
    assert.equal(await run(['--base', 'HEAD~1'], directory, summary), 2);
    assert.match(readFileSync(summary, 'utf8'), new RegExp(`${MAX_CHANGED_LINES + 1} production lines under domain/ changed, more than the ${MAX_CHANGED_LINES} one run checks: split the pull request`));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
