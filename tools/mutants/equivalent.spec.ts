import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UnreadableEquivalents, entryFor, parseEquivalents, sameMutant } from './equivalent.js';

const MUTANT = { file: 'src/combat/domain/battle.ts', line: 155, span: '155:7-155:19', mutator: 'EqualityOperator', replacement: 'lock == "a b"' };

test('an entry names the file, span, mutator, replacement and the reason no behaviour changes', () => {
  const text = ['# header', '', 'src/arena/domain/party.ts:12:9-12:30 ConditionalExpression "true" the guard repeats the one in join()'].join('\n');
  assert.deepEqual(parseEquivalents(text, 'equivalent.allow'), [
    { file: 'src/arena/domain/party.ts', line: 12, span: '12:9-12:30', mutator: 'ConditionalExpression', replacement: 'true', reason: 'the guard repeats the one in join()', declaredAt: 3 },
  ]);
});

test('the entry printed for a surviving mutant reads back as the same mutant', () => {
  const [entry] = parseEquivalents(entryFor(MUTANT, 'both sides are null here'), 'equivalent.allow');
  assert.ok(entry);
  assert.ok(sameMutant(entry, MUTANT));
  assert.equal(entry.reason, 'both sides are null here');
});

test('an entry matches only its own file, span, mutator and replacement, even beside a mutant that starts where it does', () => {
  assert.equal(sameMutant(MUTANT, { ...MUTANT, file: 'src/combat/domain/ai.ts' }), false);
  assert.equal(sameMutant(MUTANT, { ...MUTANT, span: '155:7-155:69' }), false);
  assert.equal(sameMutant(MUTANT, { ...MUTANT, mutator: 'ConditionalExpression' }), false);
  assert.equal(sameMutant(MUTANT, { ...MUTANT, replacement: 'lock != "a b"' }), false);
});

test('an entry without a span or a reason, or with a replacement that is not a JSON string, names its line', () => {
  assert.throws(() => parseEquivalents('src/a.ts:3:1 BooleanLiteral "true" because', 'equivalent.allow'), UnreadableEquivalents);
  assert.throws(() => parseEquivalents('\nsrc/a.ts:3:1-3:5 BooleanLiteral "true"', 'equivalent.allow'), new UnreadableEquivalents('equivalent.allow:2: expected <file>:<line>:<column>-<end line>:<end column> <mutator> <replacement as a JSON string> <reason>'));
  assert.throws(() => parseEquivalents('src/a.ts:3:1-3:5 BooleanLiteral true because', 'equivalent.allow'), UnreadableEquivalents);
});
