import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Equivalent } from './equivalent.js';
import { type Mutant, describeFailure, describeVerdict, judge } from './verdict.js';

const FILE = 'src/arena/domain/party.ts';
const SCOPE = [{ file: FILE, from: 10, to: 20 }];

const mutant = (overrides: Partial<Mutant>): Mutant => ({
  file: FILE,
  line: 12,
  span: '12:5-12:10',
  mutator: 'EqualityOperator',
  original: 'a < b',
  replacement: 'a <= b',
  status: 'Survived',
  coveredBy: ['src/arena/domain/party.spec.ts > a party fills up'],
  ...overrides,
});

const equivalent = (overrides: Partial<Equivalent>): Equivalent => ({ file: FILE, line: 12, span: '12:5-12:10', mutator: 'EqualityOperator', replacement: 'a <= b', reason: 'same index', declaredAt: 4, ...overrides });

test('killed and timed-out mutants pass, survivors and uncovered ones fail', () => {
  const mutants = [mutant({ status: 'Killed' }), mutant({ status: 'Timeout' }), mutant({ status: 'Survived' }), mutant({ status: 'NoCoverage', line: 13 }), mutant({ status: 'RuntimeError', line: 14 })];
  const verdict = judge(mutants, SCOPE, []);
  assert.equal(verdict.tested, 5);
  assert.deepEqual(verdict.failures.map((failure) => failure.status), ['Survived', 'NoCoverage', 'RuntimeError']);
});

test('a mutant outside the checked lines does not count', () => {
  const verdict = judge([mutant({ line: 9 }), mutant({ line: 21 }), mutant({ file: 'src/arena/domain/queue.ts' })], SCOPE, []);
  assert.equal(verdict.tested, 0);
  assert.deepEqual(verdict.failures, []);
});

test('a declared equivalent lets its survivor pass and only that one, also beside a twin in the same line', () => {
  const verdict = judge([mutant({}), mutant({ replacement: 'a >= b' }), mutant({ span: '12:5-12:30' })], SCOPE, [equivalent({})]);
  assert.deepEqual(verdict.equivalents.map((found) => `${found.span} ${found.replacement}`), ['12:5-12:10 a <= b']);
  assert.deepEqual(verdict.failures.map((found) => `${found.span} ${found.replacement}`), ['12:5-12:10 a >= b', '12:5-12:30 a <= b']);
  assert.deepEqual(verdict.staleEquivalents, []);
});

test('a declared equivalent in the checked lines that matches no survivor is stale, one outside them is not checked', () => {
  const killedNow = equivalent({});
  const elsewhere = equivalent({ line: 40 });
  const verdict = judge([mutant({ status: 'Killed' })], SCOPE, [killedNow, elsewhere]);
  assert.deepEqual(verdict.staleEquivalents, [killedNow]);
  assert.match(describeVerdict(verdict).join('\n'), /tools\/mutants\/equivalent\.allow:4: src\/arena\/domain\/party\.ts:12:5-12:10 EqualityOperator "a <= b" no longer matches a surviving mutant: delete the entry\./);
});

test('a failure names the change, the specs that cover it, and the two ways to fix it', () => {
  assert.deepEqual(describeFailure(mutant({})), [
    'src/arena/domain/party.ts:12:5-12:10 EqualityOperator a < b → a <= b',
    '  Survived: every covering test still passed with this change.',
    '  covering tests:',
    '    src/arena/domain/party.spec.ts > a party fills up',
    '  fix: add a test that fails on this change, or, if no behaviour changes, declare it in tools/mutants/equivalent.allow with a reason:',
    '    src/arena/domain/party.ts:12:5-12:10 EqualityOperator "a <= b" <why no behaviour changes>',
  ]);
});

test('the summary says ok only when nothing fails', () => {
  assert.equal(describeVerdict(judge([mutant({ status: 'Killed' })], SCOPE, [])).at(-1), 'mutants: 1 tested, 0 not killed, 0 declared equivalent, 0 stale entries: ok');
  assert.equal(describeVerdict(judge([mutant({})], SCOPE, [])).at(-1), 'mutants: 1 tested, 1 not killed, 0 declared equivalent, 0 stale entries');
});
