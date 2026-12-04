import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { parallelStateSignals } from './parallel-state-signals.js';

const SIGNAL = 'declare function createSignal<T>(value: T): [() => T, (next: T) => void];\n';

const keys = (code: string, path = 'web/Page.tsx') => keysOf(parallelStateSignals, `${SIGNAL}${code}`, path);

test('three boolean or nullable signals in one component are a hidden state machine', () => {
  const code = 'export function Page() {\n  const [loading, setLoading] = createSignal(false);\n  const [error, setError] = createSignal<string | null>(null);\n  const [open, setOpen] = createSignal(false);\n  return [loading, setLoading, error, setError, open, setOpen];\n}';
  const [diagnostic] = diagnose(parallelStateSignals, `${SIGNAL}${code}`, 'web/Page.tsx');
  assert.equal(diagnostic.key, 'web/Page.tsx::Page');
  assert.equal(diagnostic.line, 2);
  assert.match(diagnostic.message, /`Page` keeps its state in 3 parallel boolean or nullable signals \(`loading`, `error`, `open`\)/);
});

test('arrow components are keyed by the variable that holds them', () => {
  const code = 'export const Page = () => { const [a] = createSignal(false); const [b] = createSignal(true); const [c] = createSignal<number | undefined>(undefined); return [a, b, c]; };';
  assert.deepEqual(keys(code), ['web/Page.tsx::Page']);
});

test('two signals, or signals holding plain values, stay under the threshold', () => {
  const code = [
    'export function Two() { const [a] = createSignal(false); const [b] = createSignal(false); return [a, b]; }',
    "export function Values() { const [a] = createSignal(0); const [b] = createSignal(''); const [c] = createSignal<string[]>([]); const [d] = createSignal(false); return [a, b, c, d]; }",
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('signals of a nested function belong to it, not to the component around it', () => {
  const code = 'export function Page() { const [a] = createSignal(false); function inner() { const [b] = createSignal(false); const [c] = createSignal(false); return [b, c]; } return [a, inner]; }';
  assert.deepEqual(keys(code), []);
});

test('signals declared at module level form a store and are keyed as the module', () => {
  const code = 'const [muted] = createSignal(false);\nconst [playing] = createSignal(false);\nconst [track] = createSignal<string | null>(null);\nexport const store = { muted, playing, track };';
  assert.deepEqual(keys(code, 'web/state/audio.ts'), ['web/state/audio.ts::<module>']);
});

test('a class with three private mutable boolean or nullable fields is reported', () => {
  const code = 'export class Connection { #room: string | null = null; private inLobby = false; private alive = true; constructor(readonly ip: string) {} }';
  const [diagnostic] = diagnose(parallelStateSignals, code);
  assert.equal(diagnostic.key, 'src/sample.ts::Connection');
  assert.match(diagnostic.message, /3 parallel private mutable boolean or nullable fields \(`#room`, `inLobby`, `alive`\)/);
});

test('public, readonly and static fields are not private state', () => {
  const code = 'export class Entity { avatar?: string; github?: string; lastSeen?: number; private readonly a: boolean = false; private static b = false; private c = false; private d = 0; }';
  assert.deepEqual(keysOf(parallelStateSignals, code), []);
});

test('private constructor parameter properties are private state fields too', () => {
  const code = 'export class Panel { constructor(private loading = false, private open = false, private error: string | null = null, private readonly fixed = false, plain = false) {} }';
  assert.deepEqual(keysOf(parallelStateSignals, code), ['src/sample.ts::Panel']);
});
