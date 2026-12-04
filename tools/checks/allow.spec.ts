import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowText, parseAllow, unusedEntries } from './allow.js';
import type { Diagnostic } from './check.js';
import { ToolError } from './tool.js';

const finding = (rule: Diagnostic['rule'], key: string): Diagnostic => ({ rule, key, file: key.split('::')[0], line: 1, column: 1, message: '' });

test('an entry is a rule and a key; blank lines and the header are not entries', () => {
  const text = allowText([finding('no-type-escape', 'web/a.tsx::A::non-null')], []);
  assert.deepEqual(parseAllow(`${text}\n\n`, 'debt.allow'), [{ line: 'no-type-escape web/a.tsx::A::non-null', notes: [] }]);
});

test('a comment just above an entry is its note, and survives a rewrite while the entry stays', () => {
  const previous = parseAllow('# kept on purpose\nimplicit-state-bag src/a.ts::A\n\n# gone soon\nimplicit-state-bag src/b.ts::B\n', 'debt.allow');
  assert.deepEqual(previous[0].notes, ['# kept on purpose']);
  const rewritten = allowText([finding('implicit-state-bag', 'src/a.ts::A'), finding('no-type-escape', 'src/c.ts::C::any')], previous);
  assert.deepEqual(rewritten.split('\n').slice(2), ['# kept on purpose', 'implicit-state-bag src/a.ts::A', 'no-type-escape src/c.ts::C::any', '']);
});

test('a blank line detaches a comment from the entry below it', () => {
  assert.deepEqual(parseAllow('# about the file\n\nimplicit-state-bag src/a.ts::A\n', 'debt.allow')[0].notes, []);
});

test('an unknown rule or a missing key is refused with its line', () => {
  assert.throws(() => parseAllow('\nno-such-rule src/a.ts::A\n', 'debt.allow'), new ToolError('debt.allow:2: invalid allowlist entry'));
  assert.throws(() => parseAllow('no-type-escape\n', 'debt.allow'), new ToolError('debt.allow:1: invalid allowlist entry'));
});

test('entries no finding matches any more are listed as unused', () => {
  const entries = parseAllow('no-type-escape src/a.ts::A::non-null\nno-type-escape src/a.ts::A::non-null#2\n', 'debt.allow');
  assert.deepEqual(unusedEntries(entries, [finding('no-type-escape', 'src/a.ts::A::non-null')]), ['no-type-escape src/a.ts::A::non-null#2']);
});
