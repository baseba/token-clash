import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { noUnvalidatedParse } from './no-unvalidated-parse.js';

const SCHEMA = 'declare const Message: { parse(data: unknown): { t: string }; safeParse(data: unknown): { success: boolean } };\n';

const keys = (code: string, path?: string) => keysOf(noUnvalidatedParse, `${SCHEMA}${code}`, path);

test('a parse result read straight away is reported, keyed by its scope', () => {
  const [diagnostic, ...rest] = diagnose(noUnvalidatedParse, `${SCHEMA}export function read(raw: string) {\n  return JSON.parse(raw).t;\n}`);
  assert.deepEqual(rest, []);
  assert.equal(diagnostic.key, 'src/sample.ts::read::JSON.parse');
  assert.equal(diagnostic.line, 3);
  assert.match(diagnostic.message, /`JSON\.parse\(raw\)` returns `any` and its result is used unchecked/);
});

test('a parse result stored with an inferred any, or a named type, is reported', () => {
  const code = ['export function inferred(raw: string) { const data = JSON.parse(raw); return data; }', 'export function claimed(raw: string) { const data: { t: string } = JSON.parse(raw); return data; }'].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::inferred.data::JSON.parse', 'src/sample.ts::claimed.data::JSON.parse']);
});

test('a parse result handed to a schema or a type guard that takes unknown passes', () => {
  const code = [
    'declare function isMessage(value: unknown): value is { t: string };',
    'export const strict = (raw: string) => Message.parse(JSON.parse(raw));',
    'export const safe = (raw: string) => Message.safeParse((JSON.parse(raw)));',
    'export const guarded = (raw: string) => isMessage(JSON.parse(raw));',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a parse result widened to unknown passes, wherever it lands', () => {
  const code = [
    'export function declared(raw: string) { const data: unknown = JSON.parse(raw); return data; }',
    'export const cast = (raw: string) => JSON.parse(raw) as unknown;',
    'export function returned(raw: string): unknown { return JSON.parse(raw); }',
    'export function assigned(raw: string) { let data: unknown; data = JSON.parse(raw); return data; }',
    'export const wrapped = (raw: string): { data: unknown } => ({ data: JSON.parse(raw) });',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a cast to a named type claims a shape nobody checked and is reported', () => {
  assert.deepEqual(keys('export const cast = (raw: string) => JSON.parse(raw) as { t: string };'), ['src/sample.ts::cast::JSON.parse']);
});

test('a parameter that is not unknown takes the any unchecked, including a generic one', () => {
  const code = ['declare function show(text: string): void;', 'declare function keep<T>(value: T): T;', 'export function run(raw: string) { show(JSON.parse(raw)); return keep(JSON.parse(raw)); }'].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::run::JSON.parse', 'src/sample.ts::run::JSON.parse#2']);
});

test('a parse whose result is thrown away consumes nothing and passes', () => {
  assert.deepEqual(keys('export function validJson(raw: string) { JSON.parse(raw); void JSON.parse(raw); return true; }'), []);
});

test('satisfies unknown leaves the result any, so it is still reported', () => {
  const code = ['declare function show(text: string): void;', 'export function run(raw: string) { const data = JSON.parse(raw) satisfies unknown; show(JSON.parse(raw) satisfies unknown); return data; }'].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::run.data::JSON.parse', 'src/sample.ts::run::JSON.parse']);
});

test('the overload the call binds decides, not the union of every overload', () => {
  const code = [
    "declare function pick(value: string, mode: 'text'): string;",
    "declare function pick(value: unknown, mode: 'raw'): number;",
    "export const text = (raw: string) => pick(JSON.parse(raw), 'text');",
    "export const checked = (raw: string) => pick(JSON.parse(raw), 'raw');",
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::text::JSON.parse']);
});

test('rest parameters, tuple rests and spreads are read at the position the result lands', () => {
  const code = [
    'declare function all(...values: unknown[]): void;',
    'declare function texts(...values: string[]): void;',
    'declare function pair(...values: [string, unknown]): void;',
    'declare function third(first: string, second: string, last: unknown): void;',
    'declare const two: [string, string];',
    "export function run(raw: string) { all('a', JSON.parse(raw)); pair('a', JSON.parse(raw)); third(...two, JSON.parse(raw)); }",
    "export function wrong(raw: string) { texts('a', JSON.parse(raw)); pair(JSON.parse(raw), 1); }",
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::wrong::JSON.parse', 'src/sample.ts::wrong::JSON.parse#2']);
});

test('a fallback chain is judged by where the whole chain lands', () => {
  const code = [
    'declare const cache: unknown;',
    'export function stored(raw: string) { const data: unknown = cache ?? JSON.parse(raw); return data; }',
    'export function loose(raw: string, fresh: boolean) { const data = cache ?? JSON.parse(raw); const other = fresh ? JSON.parse(raw) : cache; return [data, other]; }',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::loose.data::JSON.parse', 'src/sample.ts::loose.other::JSON.parse']);
});

test('the global JSON.parse is found by its declaration, however it is reached', () => {
  const code = ["export function run(raw: string) { const { parse } = JSON; return [globalThis.JSON.parse(raw).t, JSON['parse'](raw).t, parse(raw).t]; }"].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::run::JSON.parse', 'src/sample.ts::run::JSON.parse#2', 'src/sample.ts::run::JSON.parse#3']);
});

test('a JSON that is not the global one is not judged', () => {
  assert.deepEqual(keys('declare function decode(raw: string): any;\nconst JSON = { parse: decode };\nexport const size = (raw: string) => JSON.parse(raw) + 1;'), []);
});

test('web code is checked the same way', () => {
  assert.deepEqual(keys("export const folds = (raw: string) => new Set(JSON.parse(raw || '[]'));", 'web/folds.ts'), ['web/folds.ts::folds::JSON.parse']);
});
