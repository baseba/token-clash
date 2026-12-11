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
  OverBudget,
  UsageError,
  exactRange,
  parseRequest,
  parseTargets,
  run,
  sandboxIgnores,
  strykerOptions,
  summaryMarkdown,
  timedOutByTheClock,
  toMutant,
  withRechecks,
  withinBudget,
  workerConcurrency,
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

const NO_OUTPUTS = { incrementalFile: undefined, htmlReport: undefined, jsonSummary: undefined };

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
  const options = strykerOptions([{ file: 'src/a/domain/b.ts', from: 3, to: 9 }, { file: 'src/a/domain/c.ts', from: 1, to: Number.MAX_SAFE_INTEGER }], ['src/a/domain/b.spec.ts'], [], NO_OUTPUTS);
  assert.deepEqual(options.mutate, ['src/a/domain/b.ts:3-9', 'src/a/domain/c.ts']);
  assert.deepEqual(options.nodeTest, { testFiles: [{ compiled: 'dist/src/a/domain/b.spec.js', source: 'src/a/domain/b.spec.ts' }] });
  assert.equal(options.buildCommand?.endsWith(' --web'), false);
  const withWeb = strykerOptions([{ file: 'src/a/domain/b.ts', from: 3, to: 9 }], ['src/web/web-assets.spec.ts'], [], NO_OUTPUTS);
  assert.equal(withWeb.buildCommand?.endsWith(' --web'), true);
});

test('CI uses every CPU core for mutation workers while local runs keep half free', () => {
  assert.equal(workerConcurrency(4, true), 4);
  assert.equal(workerConcurrency(4, false), 2);
  assert.equal(workerConcurrency(1, false), 1);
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

test('--base asks for the domain lines changed since a git ref, anything else is the --mutate form, and both take one --incremental file, one --html report and one --json summary', () => {
  const whole = [{ file: 'src/a/domain/b.ts', from: 1, to: Number.MAX_SAFE_INTEGER }];
  assert.deepEqual(parseRequest(['--base', 'origin/main']), { kind: 'diff', base: 'origin/main', ...NO_OUTPUTS });
  assert.deepEqual(parseRequest(['--base', 'origin/main', '--incremental', 'dist/mutants/a.json']), { kind: 'diff', base: 'origin/main', ...NO_OUTPUTS, incrementalFile: 'dist/mutants/a.json' });
  assert.deepEqual(parseRequest(['--mutate', 'src/a/domain/b.ts']), { kind: 'targets', targets: whole, ...NO_OUTPUTS });
  assert.deepEqual(parseRequest(['--incremental', 'dist/mutants/a.json', '--mutate', 'src/a/domain/b.ts', '--html', 'reports/b.html', '--json', 'reports/b.json']), {
    kind: 'targets',
    targets: whole,
    incrementalFile: 'dist/mutants/a.json',
    htmlReport: 'reports/b.html',
    jsonSummary: 'reports/b.json',
  });
  const invalid = [
    ['--base'],
    ['--base', '--mutate'],
    ['--base', 'origin/main', '--mutate', 'src/a/domain/b.ts'],
    ['--base', 'origin/main', '--incremental'],
    ['--base', 'origin/main', '--incremental', '--mutate'],
    ['--base', 'origin/main', '--incremental', 'a.json', '--incremental', 'b.json'],
    ['--mutate', 'src/a/domain/b.ts', '--html'],
    ['--mutate', 'src/a/domain/b.ts', '--json', '--html', 'b.html'],
  ];
  for (const args of invalid) assert.throws(() => parseRequest(args), UsageError, args.join(' '));
});

test('work that outlasts its budget fails with the message, and work that ends in time keeps its result', async () => {
  await assert.rejects(withinBudget(new Promise(() => undefined), 10, 'split the pull request'), new OverBudget('split the pull request'));
  assert.equal(await withinBudget(Promise.resolve(7), 1_000, 'unused'), 7);
});

test('Stryker keeps results between runs only when given an incremental file', () => {
  const targets = [{ file: 'src/a/domain/b.ts', from: 3, to: 9 }];
  assert.equal(strykerOptions(targets, [], [], NO_OUTPUTS).incremental, false);
  const incremental = strykerOptions(targets, [], [], { ...NO_OUTPUTS, incrementalFile: 'dist/mutants/a.json' });
  assert.equal(incremental.incremental, true);
  assert.equal(incremental.incrementalFile, 'dist/mutants/a.json');
});

test('Stryker writes an HTML report only when given a file for it', () => {
  const targets = [{ file: 'src/a/domain/b.ts', from: 3, to: 9 }];
  assert.deepEqual(strykerOptions(targets, [], [], NO_OUTPUTS).reporters, ['progress-append-only']);
  assert.equal(strykerOptions(targets, [], [], NO_OUTPUTS).htmlReporter, undefined);
  const html = strykerOptions(targets, [], [], { ...NO_OUTPUTS, htmlReport: 'reports/b.html' });
  assert.deepEqual(html.reporters, ['progress-append-only', 'html']);
  assert.deepEqual(html.htmlReporter, { fileName: 'reports/b.html' });
});

test('the step summary fences the report with more backticks than any line holds', () => {
  assert.equal(summaryMarkdown(['a', 'b']), ['### mutants', '', '```text', 'a', 'b', '```', ''].join('\n'));
  assert.equal(summaryMarkdown(['const quote = ```x```']).split('\n')[2], '````text');
});

function committedRepository(base: Readonly<Record<string, string>>, change: Readonly<Record<string, string>>): string {
  const directory = mkdtempSync(join(tmpdir(), 'mutants-base-'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=mutants', '-c', 'user.email=mutants@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: directory, stdio: 'ignore' });
  const write = (files: Readonly<Record<string, string>>) => {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(directory, file, '..'), { recursive: true });
      writeFileSync(join(directory, file), text);
    }
  };
  write(base);
  git('init', '--quiet');
  git('add', '.');
  git('commit', '--quiet', '-m', 'base');
  write(change);
  git('add', '.');
  git('commit', '--quiet', '-m', 'change');
  return directory;
}

async function runOnLastCommit(base: Readonly<Record<string, string>>, change: Readonly<Record<string, string>>): Promise<{ code: number; summary: string }> {
  const directory = committedRepository(base, change);
  try {
    const summary = join(directory, 'summary.md');
    const code = await run(['--base', 'HEAD~1'], directory, summary);
    return { code, summary: readFileSync(summary, 'utf8') };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('with no production line changed under domain/, the --base form passes without starting Stryker', async () => {
  const { code, summary } = await runOnLastCommit({ 'src/a/domain/rule.ts': 'export const one = 1;\n', 'src/a/domain/rule.spec.ts': 'export const spec = 1;\n' }, { 'src/a/domain/rule.spec.ts': 'export const spec = 2;\n' });
  assert.equal(code, 0);
  assert.match(summary, /no production line under a domain\/ folder changed since HEAD~1/);
});

test('a change to a file that only declares types passes without starting Stryker, even though no spec loads it', async () => {
  const { code, summary } = await runOnLastCommit({ 'src/a/domain/types.ts': 'export type One = 1;\n' }, { 'src/a/domain/types.ts': "import type { Two } from './two.js';\nexport type One = 1;\nexport interface Pair { one: One; two: Two }\n" });
  assert.equal(code, 0);
  assert.match(summary, /src\/a\/domain\/types\.ts only declares types, so there is nothing to mutate/);
});
