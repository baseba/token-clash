import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { noRawTimers } from './no-raw-timers.js';

const TIMERS = [
  'declare function setTimeout(run: (...values: unknown[]) => void, ms?: number): number;',
  'declare function setInterval(run: () => void, ms?: number): number;',
  'declare function clearTimeout(handle: number | undefined): void;',
  'declare function clearInterval(handle: number | undefined): void;',
  'declare function onCleanup(run: () => void): void;',
  'declare function createEffect<T>(compute: () => T, effect: (value: T) => void | (() => void)): void;',
  'declare const window: { setTimeout: typeof setTimeout };',
  '',
].join('\n');

const NODE_TIMERS = [
  'interface Timeout { unref(): Timeout; hasRef(): boolean }',
  'declare function setTimeout(run: () => void, ms?: number): Timeout;',
  'declare function setInterval(run: () => void, ms?: number): Timeout;',
  'declare function clearTimeout(handle: Timeout | undefined): void;',
  'declare function clearInterval(handle: Timeout | undefined): void;',
  '',
].join('\n');

const keys = (code: string, path?: string) => keysOf(noRawTimers, `${TIMERS}${code}`, path);

test('a timer whose handle is dropped cannot be cancelled', () => {
  const [diagnostic, ...rest] = diagnose(noRawTimers, `${TIMERS}export function schedule(run: () => void) {\n  setTimeout(run, 500);\n}`);
  assert.deepEqual(rest, []);
  assert.equal(diagnostic.key, 'src/sample.ts::schedule::discarded(setTimeout)');
  assert.equal(diagnostic.line, 9);
  assert.match(diagnostic.message, /`setTimeout\(…\)` drops its handle, so nothing can cancel it when its owner goes away: keep the handle and `clearTimeout` it on cleanup/);
});

test('unref, void and a comma still drop the handle', () => {
  const code = [
    'export class Service {',
    '  poll(run: () => void) { setTimeout(run, 250).unref(); }',
    '  later(run: () => void) { void setInterval(run, 1000); }',
    '  both(run: () => void) { return (setTimeout(run, 10), 1); }',
    '}',
  ].join('\n');
  assert.deepEqual(keysOf(noRawTimers, `${NODE_TIMERS}${code}`), ['src/sample.ts::Service.poll::discarded(setTimeout)', 'src/sample.ts::Service.later::discarded(setInterval)', 'src/sample.ts::Service.both::discarded(setTimeout)']);
});

test('a handle kept and cleared on cleanup is fine, also when only one branch makes it', () => {
  const code = [
    'export function Ticker(props: { reduced: boolean }) {',
    '  const timer = props.reduced ? undefined : setInterval(() => undefined, 100);',
    '  let retry: number | undefined;',
    '  const connect = () => { retry = setTimeout(connect, 2000); };',
    '  createEffect(() => props.reduced, () => { const pulse = setTimeout(() => undefined, 50); return () => clearTimeout(pulse); });',
    '  onCleanup(() => { clearInterval(timer); clearTimeout(retry); });',
    '  return connect;',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code, 'web/Ticker.tsx'), []);
});

test('a handle kept but never cleared is reported with where it lives', () => {
  const [diagnostic] = diagnose(noRawTimers, `${TIMERS}export class Lobby {\n  private timer: number | null = null;\n  notify() { this.timer = setTimeout(() => { this.timer = null; }, 50); }\n}`);
  assert.equal(diagnostic.key, 'src/sample.ts::Lobby.notify::uncleared(setTimeout)');
  assert.match(diagnostic.message, /keeps its handle in `timer`, but nothing in this file clears it: `clearTimeout` it on cleanup/);
});

test('class fields cleared on module destroy are fine, through a fallback too', () => {
  const code = [
    'export class Sweeper {',
    '  private readonly sweeper = setInterval(() => undefined, 60000);',
    '  private sweep: number | null = null;',
    '  #beat?: number;',
    '  start() { this.sweep ??= setInterval(() => undefined, 1000); this.#beat = setInterval(() => undefined, 30000); }',
    '  onModuleDestroy() { clearInterval(this.sweeper); clearInterval(this.sweep ?? undefined); clearInterval(this.#beat); }',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a handle stored on another object is matched by its declared property', () => {
  const code = 'interface Room { timer: number | null }\nexport function arm(room: Room) { room.timer = setTimeout(() => undefined, 100); }\nexport function disarm(room: Room) { clearTimeout(room.timer ?? undefined); }';
  assert.deepEqual(keys(code), []);
});

test('a handle kept in a collection is fine when the collection is cleared', () => {
  const code = [
    'export function board() {',
    '  const timeouts = new Set<number>();',
    '  const pending: number[] = [];',
    '  const later = (ms: number, run: () => void) => { const timer = setTimeout(() => { timeouts.delete(timer); run(); }, ms); timeouts.add(timer); };',
    '  const queue = (ms: number, run: () => void) => pending.push(setTimeout(run, ms));',
    '  return { later, queue, stop: () => { timeouts.forEach(clearTimeout); pending.forEach((timer) => clearTimeout(timer)); } };',
    '}',
    'export class Radio {',
    '  private readonly timers = new Map<string, number>();',
    '  private readonly backups = new Map<string, number>();',
    '  play(id: string) { this.timers.set(id, setTimeout(() => undefined, 9000)); this.backups.set(id, setTimeout(() => undefined, 9000)); }',
    '  stop(id: string) { clearTimeout(this.timers.get(id)); }',
    '  onModuleDestroy() { for (const timer of this.backups.values()) clearTimeout(timer); }',
    '}',
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a collection that is never cleared leaves its timers uncleared', () => {
  const code = 'export function board() { const timers = new Set<number>(); return (run: () => void) => { timers.add(setTimeout(run, 100)); }; }';
  assert.deepEqual(keys(code), ['src/sample.ts::board::uncleared(setTimeout)']);
});

test('a handle returned to the caller is the caller\'s, unless the caller ignores what it returns', () => {
  const code = [
    'export const schedule = (run: () => void, ms: number) => setTimeout(run, ms);',
    'export function delay(run: () => void, ms: number) { return setTimeout(run, ms); }',
    'export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::sleep::discarded(setTimeout)']);
});

test('a timer with no delay or a zero delay is a timing hack, reported once', () => {
  const code = [
    'const NOW = 0;',
    'export function Form(input: { focus(): void }) {',
    '  setTimeout(() => input.focus());',
    '  const armed = setTimeout(() => input.focus(), 0);',
    '  window.setTimeout(() => input.focus(), NOW);',
    '  onCleanup(() => clearTimeout(armed));',
    '}',
  ].join('\n');
  const [first, ...rest] = diagnose(noRawTimers, `${TIMERS}${code}`, 'web/Form.tsx');
  assert.equal(first.key, 'web/Form.tsx::Form::zero-delay(setTimeout)');
  assert.match(first.message, /`setTimeout\(…\)` with no delay only waits for a later tick to paper over an ordering problem/);
  assert.deepEqual(rest.map((diagnostic) => diagnostic.key), ['web/Form.tsx::Form.armed::zero-delay(setTimeout)', 'web/Form.tsx::Form::zero-delay(setTimeout)#2']);
});

test('a delay that is not a literal zero is a real delay', () => {
  const code = 'export function wait(ms: number) { const timer = setTimeout(() => undefined, ms); const tick = setInterval(() => undefined, 16); onCleanup(() => { clearTimeout(timer); clearInterval(tick); }); }';
  assert.deepEqual(keys(code, 'web/wait.ts'), []);
});

test('timers called through self or window are the same timers', () => {
  const code = 'declare const self: { setInterval: typeof setInterval };\nexport function poll() { self.setInterval(() => undefined, 100); window.setTimeout(() => undefined, 5); }';
  assert.deepEqual(keys(code, 'web/poll.ts'), ['web/poll.ts::poll::discarded(setInterval)', 'web/poll.ts::poll::discarded(setTimeout)']);
});

test('a local function that happens to be called setTimeout on another object is not a timer', () => {
  const code = 'declare const scheduler: { setTimeout(run: () => void, ms: number): number };\nexport function run() { scheduler.setTimeout(() => undefined, 100); }';
  assert.deepEqual(keys(code), []);
});
