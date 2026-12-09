import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Files, keysOf, modelOf } from '../testing/models.js';
import { project, runIn } from '../testing/workspace.js';
import { checkDead } from './dead.js';
import { resolveNode } from './check.js';
import { isEntry } from '../model/from-program/modules.js';

const MAIN = "import { open } from './socket.js';\n\nopen();\n";

test('an export no code uses is dead, one used in its own file or from another is not', () => {
  const socket = 'export function open(): number {\n  return LIMIT;\n}\n\nexport const LIMIT = 4;\n\nexport const UNUSED = 5;\n';
  assert.deepEqual(keysOf({ 'src/main.ts': MAIN, 'src/socket.ts': socket }), ['unused-export src::socket::UNUSED']);
});

test('an export only a spec uses is dead, and the spec reaches no file', () => {
  const files: Files = {
    'src/main.ts': MAIN,
    'src/socket.ts': "export function open(): void {}\n\nexport const TESTED = 1;\n",
    'src/socket.spec.ts': "import { TESTED } from './socket.js';\nimport { helper } from './testing/helper.js';\n\nexport const checked = TESTED + helper;\n",
    'src/testing/helper.ts': 'export const helper = 2;\n',
  };
  assert.deepEqual(keysOf(files), ['unreachable-file src/testing/helper.ts', 'unused-export src::socket::TESTED']);
});

test('a file no entry point reaches is dead once, and its exports are not reported apart', () => {
  const files: Files = {
    'src/main.ts': MAIN,
    'src/socket.ts': 'export function open(): void {}\n',
    'src/old/queue.ts': "import { LIMIT } from './limits.js';\n\nexport const QUEUE = [LIMIT];\n",
    'src/old/limits.ts': 'export const LIMIT = 1;\nexport const UNUSED = 2;\n',
  };
  assert.deepEqual(keysOf(files), ['unreachable-file src/old/limits.ts', 'unreachable-file src/old/queue.ts']);
});

test('a type-only import and a dynamic import both reach a file', () => {
  const files: Files = {
    'src/main.ts': "import type { Kind } from './kinds.js';\n\nexport async function start(kind: Kind): Promise<number> {\n  const { load } = await import('./loader.js');\n  return load(kind);\n}\n",
    'src/kinds.ts': "export type Kind = 'tcp' | 'udp';\n",
    'src/loader.ts': 'export function load(kind: string): number {\n  return kind.length;\n}\n',
  };
  assert.deepEqual(keysOf(files), []);
});

test('a program starts at main or a .main file at the root, and drizzle-kit loads every schema file by its path', () => {
  assert.ok(isEntry('src/main.ts'));
  assert.ok(isEntry('web/main.tsx'));
  assert.ok(isEntry('src/jev-proxy.main.ts'));
  assert.ok(isEntry('src/trainers/infrastructure/trainer.schema.ts'));
  assert.ok(!isEntry('src/index.ts'));
  assert.ok(!isEntry('src/tools/main.ts'));
  assert.ok(!isEntry('src/domain.ts'));
  const files: Files = {
    'src/main.ts': 'export const UNUSED_IN_MAIN = 1;\n',
    'src/proxy.main.ts': "import { route } from './proxy.js';\n\nroute();\n",
    'src/proxy.ts': 'export function route(): void {}\n',
    'src/store/user.schema.ts': 'export const users = 1;\n',
  };
  assert.deepEqual(keysOf(files), []);
});

test('a package with no entry point is not judged dead', () => {
  assert.deepEqual(keysOf({ 'src/socket.ts': 'export const UNUSED = 1;\n' }), []);
});

test('a re-export no code imports through is dead, though what it forwards is used elsewhere', () => {
  const files: Files = {
    'src/main.ts': "import { open } from './socket.js';\nimport { LIMIT } from './limits.js';\n\nopen(LIMIT);\n",
    'src/limits.ts': 'export const LIMIT = 1;\nexport type Size = number;\n',
    'src/socket.ts': "import type { Size } from './limits.js';\n\nexport { LIMIT } from './limits.js';\nexport type { Size };\n\nexport function open(size: Size): void {\n  void size;\n}\n",
  };
  assert.deepEqual(keysOf(files), ['unused-export src::socket::LIMIT', 'unused-export src::socket::Size']);
});

test('what code imports through a re-export is used, and so is the re-export', () => {
  const files: Files = {
    'src/main.ts': "import { LIMIT } from './socket.js';\n\nexport const DOUBLE = LIMIT * 2;\n",
    'src/limits.ts': 'export const LIMIT = 1;\n',
    'src/socket.ts': "export { LIMIT } from './limits.js';\n",
  };
  assert.deepEqual(keysOf(files), []);
});

test('what an entry point re-exports is used', () => {
  const files: Files = {
    'src/main.ts': "export { open } from './socket.js';\n",
    'src/socket.ts': 'export function open(): void {}\n',
  };
  assert.deepEqual(keysOf(files), []);
});

test('what an entry point re-exports with export * is used', () => {
  const files: Files = {
    'src/main.ts': "export * from './socket.js';\n",
    'src/socket.ts': 'export function open(): void {}\n\nexport const LIMIT = 1;\n',
  };
  assert.deepEqual(keysOf(files), []);
});

test('a member read through a namespace import is used, through a re-export too, and a member left unread is dead with what it forwards', () => {
  const files: Files = {
    'src/main.ts': "import * as api from './api.js';\n\napi.open();\n",
    'src/api.ts': "export { open } from './socket.js';\nexport { close } from './socket.js';\n",
    'src/socket.ts': 'export function open(): void {}\n\nexport function close(): void {}\n',
  };
  assert.deepEqual(keysOf(files), ['unused-export src::api::close', 'unused-export src::socket::close']);
});

test('a namespace used whole, by destructuring or as a value, uses every export of its module', () => {
  const files: Files = {
    'src/main.ts': "import * as api from './api.js';\nimport * as limits from './limits.js';\n\nconst { open } = api;\nopen();\nexport const NAMES = Object.keys(limits);\n",
    'src/api.ts': "export { open } from './socket.js';\n",
    'src/socket.ts': 'export function open(): void {}\n',
    'src/limits.ts': 'export const LOW = 1;\nexport const HIGH = 2;\n',
  };
  assert.deepEqual(keysOf(files), []);
});

test('a namespace an entry point exports, or one held in an object, uses every export of its module', () => {
  const api = 'export function open(): void {}\n';
  assert.deepEqual(keysOf({ 'src/main.ts': "export * as api from './api.js';\n", 'src/api.ts': api }), []);
  assert.deepEqual(keysOf({ 'src/main.ts': "import * as api from './api.js';\n\nexport { api };\n", 'src/api.ts': api }), []);
  assert.deepEqual(keysOf({ 'src/main.ts': "import * as api from './api.js';\n\nconsole.log({ api });\n", 'src/api.ts': api, 'src/globals.d.ts': 'declare const console: { log(value: unknown): void };\n' }), []);
});

test('a member named in a type or through a re-exported namespace is the only one used', () => {
  const files: Files = {
    'src/main.ts': "import * as api from './api.js';\nimport { socket } from './barrel.js';\n\nexport type Used = api.Used | typeof api.open;\nsocket.close();\n",
    'src/api.ts': 'export type Used = number;\nexport type Unused = string;\nexport function open(): void {}\n',
    'src/barrel.ts': "export * as socket from './socket.js';\n",
    'src/socket.ts': 'export function close(): void {}\n\nexport function reset(): void {}\n',
  };
  assert.deepEqual(keysOf(files), ['unused-export src::api::Unused', 'unused-export src::socket::reset']);
});

test('a default export is dead like any other, and an export under another name is used by that name', () => {
  const files: Files = {
    'src/main.ts': "import start from './start.js';\nimport { begin } from './socket.js';\n\nstart();\nbegin();\n",
    'src/start.ts': 'export default function start(): void {}\n',
    'src/socket.ts': 'function open(): void {}\n\nexport { open as begin };\n\nexport default function unused(): void {}\n',
  };
  assert.deepEqual(keysOf(files), ['unused-export src::socket::default']);
});

test('a type written as import() reaches its file', () => {
  const files: Files = {
    'src/main.ts': "export type Late = typeof import('./late.js').LATE;\n",
    'src/late.ts': 'export const LATE = 1;\n',
  };
  assert.deepEqual(keysOf(files), []);
});

test('an export that only uses itself is dead', () => {
  const files: Files = {
    'src/main.ts': MAIN,
    'src/socket.ts': 'export function open(): void {}\n\nexport function countDown(from: number): number {\n  return from === 0 ? 0 : countDown(from - 1);\n}\n\nexport class Node {\n  static empty(): Node {\n    return new Node();\n  }\n}\n',
  };
  assert.deepEqual(keysOf(files), ['unused-export src::socket::Node', 'unused-export src::socket::countDown']);
});

test('a dead export points at its declaration, a dead file at its first line', () => {
  const directory = project({
    'src/main.ts': MAIN,
    'src/socket.ts': 'export function open(): void {}\n\nexport const UNUSED = 1;\n',
    'src/old.ts': 'export const OLD = 1;\n',
  });
  const result = runIn(directory);
  assert.equal(result.code, 1);
  const report = [
    'error[unused-export]: `UNUSED` is dead: `src/socket.ts` exports it and no code uses it',
    '  --> src/socket.ts:3:1',
    '',
    'error[unreachable-file]: `src/old.ts` is dead: no entry point imports it, directly or through other files',
    '  --> src/old.ts:1:1',
    '',
  ];
  assert.ok(result.stdout.includes(report.join('\n')), result.stdout);
});

test('a scope keeps what is dead inside it', () => {
  const model = modelOf({
    'src/main.ts': MAIN,
    'src/socket.ts': 'export function open(): void {}\n\nexport const UNUSED = 1;\n',
    'src/old/queue.ts': 'export const QUEUE = 1;\n',
  });
  const keys = (query: string) => checkDead(model, resolveNode(model, query)).map((diagnostic) => diagnostic.key);
  assert.deepEqual(keys('src::socket'), ['src::socket::UNUSED']);
  assert.deepEqual(keys('src::old'), ['src/old/queue.ts']);
  assert.deepEqual(keys('src'), ['src::socket::UNUSED', 'src/old/queue.ts']);
});
