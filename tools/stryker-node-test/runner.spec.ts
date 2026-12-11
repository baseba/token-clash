import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { TestStatus } from '@stryker-mutator/api/test-runner';
import { z } from 'zod';

const FIXTURE = fileURLToPath(new URL('../../../tools/stryker-node-test/fixtures/runner/', import.meta.url));
const DRIVER = fileURLToPath(new URL('./testing/drive.js', import.meta.url));

const Hits = z.record(z.string(), z.number());
const Result = z.object({
  status: z.string(),
  tests: z.array(z.object({ id: z.string(), status: z.number() })).optional(),
  mutantCoverage: z.object({ static: Hits, perTest: z.record(z.string(), Hits) }).optional(),
  killedBy: z.array(z.string()).optional(),
});
const Driven = z.object({
  baseline: z.record(z.string(), z.number()),
  reports: z.array(z.object({ result: Result, hooks: z.array(z.string()), loads: z.record(z.string(), z.number()), listeners: z.record(z.string(), z.number()) })),
});

const ADDS = 'calc.spec.js > adds';
const DOUBLES = 'calc.spec.js > doubles';
const LOOKS_UP = 'calc.spec.js > looks up';
const ADDS_NEGATIVES = 'other.spec.js > adds negatives';
const ADDS_ZERO = 'other.spec.js > adds zero';
const SKIPPED = 'other.spec.js > needs a downloaded folder';
const ANONYMOUS = 'other.spec.js > <anonymous>';
const EXTRA_ROUNDS = 10;

const steps = [
  { kind: 'dry' },
  { kind: 'mutant', mutant: 'add', filter: [ADDS], disableBail: false },
  { kind: 'mutant', mutant: 'double', filter: [DOUBLES], disableBail: false },
  { kind: 'mutant', mutant: 'add', filter: [ADDS_NEGATIVES, ADDS_ZERO], disableBail: false },
  { kind: 'mutant', mutant: 'add', filter: [ADDS_NEGATIVES, ADDS_ZERO], disableBail: true },
  { kind: 'mutant', mutant: 'sign', disableBail: false },
  { kind: 'mutant', mutant: 'table', filter: [LOOKS_UP], disableBail: false },
  { kind: 'mutant', mutant: 'add', filter: [ANONYMOUS], disableBail: false },
  { kind: 'mutant', mutant: 'add', filter: [ADDS, ADDS_NEGATIVES], disableBail: false },
  { kind: 'mutant', mutant: 'add', filter: [ADDS, ADDS_NEGATIVES], disableBail: true },
  { kind: 'mutant', mutant: 'add', filter: [ADDS_NEGATIVES, ADDS], disableBail: false },
  ...Array.from({ length: EXTRA_ROUNDS }, () => ({ kind: 'mutant', mutant: 'none', disableBail: false })),
];

let driven: z.infer<typeof Driven>;

const report = (step: number) => {
  const found = driven.reports[step];
  assert.ok(found, `the driver reported no step ${step}`);
  return found;
};

before(() => {
  const environment = { ...process.env };
  delete environment.NODE_TEST_CONTEXT;
  driven = Driven.parse(JSON.parse(execFileSync(process.execPath, [DRIVER, JSON.stringify(steps)], { cwd: FIXTURE, env: environment, encoding: 'utf8' })));
});

test('a dry run reports every top-level test by its spec file and name', () => {
  const tests = report(0).result.tests ?? [];
  assert.equal(report(0).result.status, 'complete');
  assert.deepEqual(tests.map((result) => result.id).sort(), [ADDS, DOUBLES, LOOKS_UP, ANONYMOUS, ADDS_NEGATIVES, ADDS_ZERO, SKIPPED]);
  for (const result of tests) assert.equal(result.status, result.id === SKIPPED ? TestStatus.Skipped : TestStatus.Success, result.id);
});

test('a test without a name is known as <anonymous>, in its coverage and in the filter', () => {
  assert.deepEqual(Object.keys(report(0).result.mutantCoverage?.perTest[ANONYMOUS] ?? {}), ['add']);
  assert.deepEqual(report(7).result.killedBy, [ANONYMOUS]);
});

test('coverage goes to the running test, a spec body to every test of its file and module loading to static', () => {
  const coverage = report(0).result.mutantCoverage;
  assert.ok(coverage);
  assert.deepEqual(Object.keys(coverage.perTest[ADDS] ?? {}).sort(), ['add', 'calc.spec.js body']);
  assert.deepEqual(Object.keys(coverage.perTest[LOOKS_UP] ?? {}).sort(), ['calc.spec.js body', 'table']);
  assert.deepEqual(Object.keys(coverage.perTest[ADDS_NEGATIVES] ?? {}), ['add']);
  assert.deepEqual(Object.keys(coverage.static), ['sign']);
});

test('a failing test kills the mutant and a passing one lets it survive', () => {
  assert.equal(report(1).result.status, 'killed');
  assert.deepEqual(report(1).result.killedBy, [ADDS]);
  assert.equal(report(2).result.status, 'survived');
});

test('a mutant run imports only the spec files of the tests it runs', () => {
  assert.equal(report(1).loads['calc.spec.js'], (report(0).loads['calc.spec.js'] ?? 0) + 1);
  assert.equal(report(1).loads['other.spec.js'], report(0).loads['other.spec.js']);
});

test('bail stops at the first killing test unless the run disables it', () => {
  assert.deepEqual(report(3).result.killedBy, [ADDS_NEGATIVES]);
  assert.deepEqual(report(4).result.killedBy, [ADDS_NEGATIVES, ADDS_ZERO]);
});

test('with bail, a spec file after the one that killed the mutant is never imported', () => {
  assert.deepEqual(report(8).result.killedBy, [ADDS]);
  assert.equal(report(8).loads['other.spec.js'], report(7).loads['other.spec.js']);
  assert.deepEqual(report(9).result.killedBy, [ADDS, ADDS_NEGATIVES]);
  assert.equal(report(9).loads['other.spec.js'], (report(8).loads['other.spec.js'] ?? 0) + 1);
  assert.deepEqual(report(10).result.killedBy, [ADDS_NEGATIVES]);
  assert.equal(report(10).loads['calc.spec.js'], report(9).loads['calc.spec.js']);
});

test('every round loads the code again, so a mutant in module code or behind a lazy cache is active', () => {
  assert.equal(report(5).result.status, 'killed');
  assert.equal(report(6).result.status, 'killed');
  assert.equal(report(6).loads['calc.js'], (report(5).loads['calc.js'] ?? 0) + 1);
});

test('the top-level hooks of a spec file run only around its own tests', () => {
  const each = ['calc beforeEach', 'calc afterEach'];
  assert.deepEqual(report(0).hooks, ['calc before', ...each, ...each, ...each, 'calc after', 'other before']);
});

test('the mocks a spec file leaves on are reset before the next round, also when it skips a test', () => {
  for (const { result } of driven.reports.slice(-EXTRA_ROUNDS)) assert.equal(result.status, 'survived');
});

test('rounds leave no process listener behind', () => {
  assert.equal(driven.reports.length, steps.length);
  for (const { listeners } of driven.reports) assert.deepEqual(listeners, driven.baseline);
});
