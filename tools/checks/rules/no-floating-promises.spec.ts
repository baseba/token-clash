import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { noFloatingPromises } from './no-floating-promises.js';

const SAVE = 'declare function save(): Promise<void>;\ndeclare function log(error: unknown): void;\n';

const keys = (code: string, path?: string) => keysOf(noFloatingPromises, `${SAVE}${code}`, path);

test('a promise started as a bare statement is reported, keyed by its scope and callee', () => {
  const [diagnostic, ...rest] = diagnose(noFloatingPromises, `${SAVE}export function store() {\n  save();\n}`);
  assert.deepEqual(rest, []);
  assert.equal(diagnostic.key, 'src/sample.ts::store::floating(save)');
  assert.equal(diagnostic.line, 4);
  assert.match(diagnostic.message, /`save\(\)` starts a promise that nobody awaits or catches/);
});

test('an awaited, caught or explicitly discarded promise passes', () => {
  const code = [
    'export async function store() { await save(); }',
    'export function caught() { save().catch(log); }',
    'export function bothWays() { save().then(() => 1, log); }',
    'export function discarded() { void save(); }',
    'export function discardedInParentheses() { (void save()); }',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a then without a rejection handler still floats', () => {
  assert.deepEqual(keys('export function store() { save().then(() => 1); }'), ['src/sample.ts::store::floating(save().then)']);
});

test('finally keeps the verdict of the chain it closes', () => {
  const code = ['export function caught() { save().catch(log).finally(() => 1); }', 'export function loose() { save().finally(() => 1); }'].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::loose::floating(save().finally)']);
});

test('returned, assigned and stored promises are handed on, not floating', () => {
  const code = [
    'export function handOn() { return save(); }',
    'let pending: Promise<void> | undefined;',
    'export function assign() { pending = save(); }',
    'export function keep() { const later = save(); return later; }',
    'export const later = () => save();',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('values that are not thenable pass, and so does a value typed any', () => {
  const code = ['declare function count(): number;', 'declare const loose: any;', 'export function run() { count(); loose.go(); log(1); }'].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a union that may be a promise floats, such as an optional call or a conditional', () => {
  const code = [
    'declare const store: { save(): Promise<void> } | undefined;',
    'export function maybe() { store?.save(); }',
    'export function either(flag: boolean) { flag ? save() : log(1); }',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::maybe::floating(store.save)', 'src/sample.ts::either::floating(save)']);
});

test('any object with a callable then is a thenable, a then that is data is not', () => {
  const code = [
    'declare const job: { then(done: () => void): void };',
    'declare const note: { then: string };',
    'declare function noteOf(): { then: string };',
    'export function run() { job; noteOf(); return note; }',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::run::floating(job)']);
});

test('a key names the callee without its arguments, so editing them keeps the key', () => {
  const code = [
    'declare function animate(target: string, frames: { opacity: number }[]): Promise<void>;',
    'declare const rooms: { open(): Promise<void> }[];',
    "export function run(arena?: { slide(): Promise<void> }) { animate('a', [{ opacity: 1 }]).finally(() => 1); rooms[0].open(); arena!.slide(); save().catch(); }",
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::run::floating(animate().finally)', 'src/sample.ts::run::floating(rooms[].open)', 'src/sample.ts::run::floating(arena.slide)', 'src/sample.ts::run::floating(save().catch)']);
});

test('async functions and methods called without await float', () => {
  const code = 'export class Room { async close() {} leave() { this.close(); } }';
  assert.deepEqual(keys(code), ['src/sample.ts::Room.leave::floating(this.close)']);
});

test('two floating calls to the same callee in one scope get numbered keys', () => {
  assert.deepEqual(keys('export function twice() { save(); save(); }'), ['src/sample.ts::twice::floating(save)', 'src/sample.ts::twice::floating(save)#2']);
});

test('web handlers are checked the same way', () => {
  const code = 'export function Button() { return <button onClick={() => { save(); }}>ok</button>; }';
  assert.deepEqual(keys(code, 'web/Button.tsx'), ['web/Button.tsx::Button::floating(save)']);
});

test('an arrow whose body is a promise floats where its caller expects nothing back', () => {
  const code = [
    'declare global { namespace JSX { interface IntrinsicElements { button: { onClick?: () => void } } } }',
    'declare function each(run: (index: number) => void): void;',
    'declare function map(run: (index: number) => Promise<void>): void;',
    'export function Button() { return <button onClick={() => save()}>ok</button>; }',
    'export function run() { each(() => save()); map(() => save()); each(() => void save()); each(async () => save()); }',
    'export async function close() { await save().finally(() => save()); }',
  ].join('\n');
  assert.deepEqual(keys(code, 'web/Button.tsx'), ['web/Button.tsx::Button::floating(save)', 'web/Button.tsx::run::floating(save)']);
});

test('each branch of a guard, a conditional or a comma is judged on its own', () => {
  const code = [
    'let pending: Promise<void> | undefined;',
    'export function handled(flag: boolean) { flag && save().catch(log); flag ? save().catch(log) : undefined; flag && (pending = save()); }',
    'export function tested() { pending && log(1); pending ? log(1) : undefined; pending || (pending = save()); pending ?? (pending = save()); }',
    'export function guarded(flag: boolean) { flag && save(); flag || save(); }',
    'export function listed() { save(), log(1); }',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::guarded::floating(save)', 'src/sample.ts::guarded::floating(save)#2', 'src/sample.ts::listed::floating(save)']);
});

test('a handler that may be missing handles nothing', () => {
  const code = 'export function run(onError?: (error: unknown) => void) { save().catch(undefined); save().then(() => 1, null); save().catch(onError); }';
  assert.deepEqual(keys(code), ['src/sample.ts::run::floating(save().catch)', 'src/sample.ts::run::floating(save().then)', 'src/sample.ts::run::floating(save().catch)#2']);
});

test('a generic value is judged by its constraint', () => {
  assert.deepEqual(keys('export function run<T extends Promise<void> | undefined>(get: () => T) { get(); }'), ['src/sample.ts::run::floating(get)']);
});
