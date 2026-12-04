import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { noTypeEscape } from './no-type-escape.js';

const keys = (code: string, path?: string) => keysOf(noTypeEscape, code, path);

test('explicit any is reported wherever it is written', () => {
  const code = ['export let loose: any;', 'export const list: Array<any> = [];', 'export function read(value: unknown) { return (value as any).name; }'].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::loose::any', 'src/sample.ts::list::any', 'src/sample.ts::read::any']);
});

test('a cast through unknown is reported once, on the outer cast', () => {
  const code = 'export function force(value: string) { return (value as unknown) as number; }\nexport function forceAgain(value: string) { return <number>(<unknown>value); }';
  assert.deepEqual(keys(code), ['src/sample.ts::force::as-unknown-as', 'src/sample.ts::forceAgain::as-unknown-as']);
});

test('a single cast or a cast to unknown alone is not an escape', () => {
  const code = "export function widen(value: 'a') { return [value as string, value as unknown]; }";
  assert.deepEqual(keys(code), []);
});

test('a non-null assertion is reported with the asserted expression', () => {
  const [diagnostic] = diagnose(noTypeEscape, 'export function first(list: number[]) { return list.find((item) => item > 0)!; }');
  assert.equal(diagnostic.key, 'src/sample.ts::first::non-null');
  assert.match(diagnostic.message, /`list\.find\(\(item\) => item > 0\)!` asserts/);
});

test('a definite assignment on a declaration is not a non-null assertion', () => {
  assert.deepEqual(keys('export class Holder { value!: number; }\nlet later!: string;\nexport const read = () => later;'), []);
});

test('several escapes in one scope get numbered keys, so a new one is never covered by an old entry', () => {
  const code = 'export class Box { open(map: Map<string, number>) { return map.get("a")! + map.get("b")!; } }';
  assert.deepEqual(keys(code), ['src/sample.ts::Box.open::non-null', 'src/sample.ts::Box.open::non-null#2']);
});

test('web components are checked the same way', () => {
  assert.deepEqual(keys('export function Badge(props: { label?: string }) { return <span>{props.label!}</span>; }', 'web/Badge.tsx'), ['web/Badge.tsx::Badge::non-null']);
});

test('a cast through an alias of unknown is still a double cast', () => {
  assert.deepEqual(keys('type Anything = unknown;\nexport const force = (value: string) => value as Anything as number;'), ['src/sample.ts::force::as-unknown-as']);
});

test('a key never carries whitespace, so it reads back from the allow file as written', () => {
  assert.deepEqual(keys("export const headers = { 'line one\\nline two ': [1].at(0)! };"), ['src/sample.ts::headers.lineonelinetwo::non-null']);
});
