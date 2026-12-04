import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { noSingleLetterNames } from './no-single-letter-names.js';

const keys = (code: string, path?: string) => keysOf(noSingleLetterNames, code, path);

test('every kind of declaration with a one-letter name is reported', () => {
  const code = [
    'export const v = 1;',
    'export function f(p: number) { return p; }',
    'export class C { m() { return 0; } q = 1; }',
    'export interface I { s: string; n(): void }',
    'export type A = { w: number };',
    'export enum E { k }',
    'export function wrap<u>(item: u) { return item; }',
    'export function parse(text: string) { try { return JSON.parse(text); } catch (e) { return e; } }',
  ].join('\n');
  assert.deepEqual(keys(code), [
    'src/sample.ts::v::v',
    'src/sample.ts::f::f',
    'src/sample.ts::f::p',
    'src/sample.ts::C::C',
    'src/sample.ts::C.m::m',
    'src/sample.ts::C.q::q',
    'src/sample.ts::I::I',
    'src/sample.ts::I::s',
    'src/sample.ts::I::n',
    'src/sample.ts::A::A',
    'src/sample.ts::A::w',
    'src/sample.ts::E::E',
    'src/sample.ts::E::k',
    'src/sample.ts::wrap::u',
    'src/sample.ts::parse.e::e',
  ]);
});

test('destructured names count, in variables and in parameters', () => {
  const code = 'export function at({ x, y: top }: { x: number; y: number }) { const [w] = [x + top]; return w; }';
  assert.deepEqual(keys(code), ['src/sample.ts::at::x', 'src/sample.ts::at::x#2', 'src/sample.ts::at::y', 'src/sample.ts::at::w']);
});

test('i, j and an unused _ may name any variable or parameter', () => {
  const code = 'export function grid(rows: number[][]) { for (let i = 0; i < rows.length; i++) for (let j = 0; j < rows[i].length; j++) rows[i][j] = 0; const [_, second] = rows; return second; }';
  assert.deepEqual(keys(code), []);
});

test('the parameters of a one-expression callback may be one letter wherever the callback goes', () => {
  const code = [
    'export const names = (list: { id: string }[]) => list.map((x) => x.id);',
    'export const pairs = (list: string[]) => list.map((x, k) => [x, k]);',
    'export const picked = (list: { id: string }[]) => list.filter(({ id: p }) => p !== "");',
    'export const rules: ((value: number) => boolean)[] = [(v) => v > 0];',
    'export const above = (limit: number) => (v: number) => v > limit;',
    'export const options = { accept: (v: number) => v > 0 };',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a callback in a component is a callback too', () => {
  assert.deepEqual(keys('export const List = (props: { items: string[] }) => <ul>{props.items.map((x) => <li>{x}</li>)}</ul>;', 'web/List.tsx'), []);
});

test('a one-expression arrow that is named, or a callback with a body, keeps the rule', () => {
  const code = ['export const area = (r: number) => r * r;', 'export class Shape { scale = (k: number) => k * 2; }', 'export const log = (list: number[]) => list.forEach((x) => { console.log(x); });'].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::area::r', 'src/sample.ts::Shape.scale::k', 'src/sample.ts::log::x']);
});

test('a comparator may take (a, b), with or without a body, and only in that order', () => {
  const code = [
    'export const sorted = (list: number[]) => list.sort((a, b) => a - b);',
    'export function compare(a: string, b: string): number { if (a === b) return 0; return a < b ? -1 : 1; }',
    'export const same = (a: { id: string }, b: { id: string }): boolean => a.id === b.id;',
    'export function backwards(b: string, a: string): number { return a.localeCompare(b); }',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::backwards::b', 'src/sample.ts::backwards::a']);
});

test('a three-way comparator that returns -1, 0 or 1 is a comparator too', () => {
  const code = [
    'export const sorted = (list: string[]) => list.sort((a, b) => { if (a < b) return -1; if (a > b) return 1; return 0; });',
    'export const order = (a: string, b: string): -1 | 0 | 1 => (a < b ? -1 : a > b ? 1 : 0);',
    'export function maybe(a: string, b: string): number | undefined { return a === b ? undefined : 1; }',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::maybe::a', 'src/sample.ts::maybe::b']);
});

test('(a, b) that do not compare keep the rule: a constructor, or a function that returns no comparison', () => {
  const code = ['export class Pair { constructor(readonly a: number, readonly b: number) {} }', 'export function connect(a: string, b: boolean): void { console.log(a, b); }'].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::Pair.constructor::a', 'src/sample.ts::Pair.constructor::b', 'src/sample.ts::connect::a', 'src/sample.ts::connect::b']);
});

test('a generic may be one capital letter', () => {
  assert.deepEqual(keys('export function first<T, K extends keyof T>(item: T, key: K) { return item[key]; }\nexport type Pair<A, B> = [A, B];'), []);
});

test('the pseudo-random generator may use one letter, in its parameter and inside the function that builds it', () => {
  const code = [
    'type Random = () => number;',
    'export function roll(r: Random) { return Math.floor(r() * 6); }',
    'export function mulberry(seed: number): Random { let a = seed; return () => { a += 1; const t = a * 7; return (t % 100) / 100; }; }',
    'export function noisy(seed: number) { const t = seed * 7; return t; }',
    'export function rollTwice(seed: number, fallback?: Random) { const r = mulberry(seed); const s: Random | undefined = fallback; return [r(), s?.()]; }',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::noisy.t::t']);
});

test('a property every member of a union repeats is one name, so a new member adds no finding', () => {
  const event = "export type Event = { t: 'turn'; turn: number } | { t: 'faint'; side: number }";
  assert.deepEqual(keys(event), ['src/sample.ts::Event::t']);
  assert.deepEqual(keys(`${event} | { t: 'switch'; side: number; z: number }`), ['src/sample.ts::Event::t', 'src/sample.ts::Event::z']);
});

test('a property nested inside a union member is its own name, not the member repeated', () => {
  const code = "export type Event = ({ t: 'a'; meta: { t: number } } & { side: number }) | { t: 'b' };\nexport function find(): { x: number; inner: { x: string } } | undefined { return undefined; }";
  assert.deepEqual(keys(code), ['src/sample.ts::Event::t', 'src/sample.ts::Event::t#2', 'src/sample.ts::find::x', 'src/sample.ts::find::x#2']);
});

test('the same one-letter property in unrelated types of one scope is reported each time', () => {
  assert.deepEqual(keys('export function draw(box: { x: number }, label: { x: string }): { x: boolean } { return { x: box.x > 0 && label.x !== "" }; }'), [
    'src/sample.ts::draw::x',
    'src/sample.ts::draw::x#2',
    'src/sample.ts::draw::x#3',
  ]);
});

test('private names, tuple labels and namespaces count too', () => {
  const code = 'export class Box { #w = 1; #m() { return this.#w; } read() { return this.#m(); } }\nexport type Spot = [x: number, top: number];\nexport namespace N { export const size = 1; }';
  assert.deepEqual(keys(code), ['src/sample.ts::Box.#w::w', 'src/sample.ts::Box.#m::m', 'src/sample.ts::Spot::x', 'src/sample.ts::N::N']);
});

test('an import that picks a one-letter local name is reported; one that keeps the exported name is not', () => {
  const code = "import d from 'node:fs';\nimport * as p from 'node:path';\nimport { join as j2, basename as b, dirname } from 'node:path';\nexport const used = [d, p, j2, b, dirname];";
  assert.deepEqual(keys(code), ['src/sample.ts::<module>::d', 'src/sample.ts::<module>::p', 'src/sample.ts::<module>::b']);
});

test('a method written inside an object literal is a key of that object, like its other keys', () => {
  assert.deepEqual(keys('export const handlers = { k: 1, m() { return 1; }, get g() { return 2; } };'), []);
});

test('a name that only points at a declaration somewhere else is not a declaration', () => {
  const code = "import { join } from 'node:path';\nexport interface Point { left: number }\nexport const origin = { x: 0 };\nexport const read = (point: Point) => point.left + origin.x + join('a').length;";
  assert.deepEqual(keys(code), []);
});

test('the message says which one-letter names are allowed', () => {
  const [diagnostic] = diagnose(noSingleLetterNames, 'export const q = 1;');
  assert.match(diagnostic.message, /`q` is a one-letter name/);
  assert.match(diagnostic.message, /`i` and `j`/);
});
