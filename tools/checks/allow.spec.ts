import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowText, parseAllow, refuseUnknownRules, unusedEntries } from './allow.js';
import type { Diagnostic } from './check.js';
import { ToolError } from './tool.js';

const finding = (rule: Diagnostic['rule'], key: string): Diagnostic => ({ rule, key, file: key.split('::')[0], line: 1, column: 1, message: '' });

const body = (text: string): string[] => text.split('\n').filter((line) => !line.startsWith('# Existing') && !line.startsWith('# An entry') && !line.startsWith('# A `#`')).filter((line) => line !== '');

test('an entry is a rule and a key; blank lines and the header are not entries, nor notes', () => {
  const text = allowText([finding('no-type-escape', 'web/a.tsx::A::non-null')], []);
  assert.deepEqual(parseAllow(`${text}\n\n`, 'debt.allow'), [{ rule: 'no-type-escape', line: 'no-type-escape web/a.tsx::A::non-null', notes: [], lineNumber: 5 }]);
});

test('a comment just above an entry is its note, and survives a rewrite while the entry stays', () => {
  const previous = parseAllow('# kept on purpose\nimplicit-state-bag src/a.ts::A\n\n# gone soon\nimplicit-state-bag src/b.ts::B\n', 'debt.allow');
  assert.deepEqual(previous[0].notes, ['# kept on purpose']);
  const rewritten = allowText([finding('implicit-state-bag', 'src/a.ts::A'), finding('no-type-escape', 'src/c.ts::C::any')], previous);
  assert.deepEqual(body(rewritten), ['# kept on purpose', 'implicit-state-bag src/a.ts::A', 'no-type-escape src/c.ts::C::any']);
});

test('the note of a fixed entry passes to the next entry of the same rule, and goes when the rule has none left', () => {
  const previous = parseAllow(
    ['# every escape predates the check', 'no-type-escape src/a.ts::A::non-null', 'no-type-escape src/b.ts::B::non-null', '# the bags wait for their own PR', 'implicit-state-bag src/c.ts::C', ''].join('\n'),
    'debt.allow',
  );
  assert.deepEqual(body(allowText([finding('no-type-escape', 'src/b.ts::B::non-null')], previous)), ['# every escape predates the check', 'no-type-escape src/b.ts::B::non-null']);
});

test('an entry with its own note keeps only that note, so notes of fixed entries never stack', () => {
  const previous = parseAllow(['# section one', 'implicit-state-bag src/a.ts::A', '# section two', 'implicit-state-bag src/b.ts::B', ''].join('\n'), 'debt.allow');
  assert.deepEqual(body(allowText([finding('implicit-state-bag', 'src/b.ts::B')], previous)), ['# section two', 'implicit-state-bag src/b.ts::B']);
});

test('a blank line detaches a comment from the entry below it', () => {
  assert.deepEqual(parseAllow('# about the file\n\nimplicit-state-bag src/a.ts::A\n', 'debt.allow')[0].notes, []);
});

test('a missing key is refused with its line; an unknown rule is refused when allowing, and dropped when rewriting', () => {
  assert.throws(() => parseAllow('no-type-escape\n', 'debt.allow'), new ToolError('debt.allow:1: invalid allowlist entry'));
  const retired = parseAllow('\n# an old rule\nno-such-rule src/a.ts::A\n', 'debt.allow');
  assert.throws(() => refuseUnknownRules(retired, 'debt.allow'), new ToolError("debt.allow:3: no rule named 'no-such-rule'"));
  assert.deepEqual(body(allowText([], retired)), []);
});

test('entries no finding matches any more are listed as unused', () => {
  const entries = parseAllow('no-type-escape src/a.ts::A::non-null\nno-type-escape src/a.ts::A::non-null#2\n', 'debt.allow');
  assert.deepEqual(unusedEntries(entries, [finding('no-type-escape', 'src/a.ts::A::non-null')]), ['no-type-escape src/a.ts::A::non-null#2']);
});
