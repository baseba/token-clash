import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UnreadableEquivalents, entryFor, parseEquivalents, sameMutant } from './equivalent.js';

const MUTANT = { file: 'src/combat/domain/battle.ts', line: 155, mutator: 'EqualityOperator', replacement: 'lock == "a b"' };

test('an entry names the file, line, mutator, replacement and the reason no behaviour changes', () => {
  const text = ['# header', '', 'src/arena/domain/party.ts:12 ConditionalExpression "true" the guard repeats the one in join()'].join('\n');
  assert.deepEqual(parseEquivalents(text, 'equivalent.allow'), [
    { file: 'src/arena/domain/party.ts', line: 12, mutator: 'ConditionalExpression', replacement: 'true', reason: 'the guard repeats the one in join()', declaredAt: 3 },
  ]);
});

test('the entry printed for a surviving mutant reads back as the same mutant', () => {
  const [entry] = parseEquivalents(entryFor(MUTANT, 'both sides are null here'), 'equivalent.allow');
  assert.ok(entry);
  assert.ok(sameMutant(entry, MUTANT));
  assert.equal(entry.reason, 'both sides are null here');
});

test('an entry matches only its own line, mutator and replacement', () => {
  assert.equal(sameMutant(MUTANT, { ...MUTANT, line: 156 }), false);
  assert.equal(sameMutant(MUTANT, { ...MUTANT, mutator: 'ConditionalExpression' }), false);
  assert.equal(sameMutant(MUTANT, { ...MUTANT, replacement: 'lock != "a b"' }), false);
});

test('an entry without a reason, or with a replacement that is not a JSON string, names its line', () => {
  assert.throws(() => parseEquivalents('\nsrc/a.ts:3 BooleanLiteral "true"', 'equivalent.allow'), new UnreadableEquivalents('equivalent.allow:2: expected <file>:<line> <mutator> <replacement as a JSON string> <reason>'));
  assert.throws(() => parseEquivalents('src/a.ts:3 BooleanLiteral true because', 'equivalent.allow'), UnreadableEquivalents);
});
