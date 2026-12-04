import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { implicitStateBag } from './implicit-state-bag.js';

const keys = (code: string) => keysOf(implicitStateBag, code);

test('an interface with a status union and four optional fields is a state bag', () => {
  const code = "export interface Match { id: string; status: 'open' | 'playing' | 'over'; guest?: string; startedAt?: number; winner?: string; turns?: number; }";
  const [diagnostic] = diagnose(implicitStateBag, code);
  assert.equal(diagnostic.key, 'src/sample.ts::Match');
  assert.match(diagnostic.message, /`Match` keeps the state `status` beside 4 optional or nullable fields \(`guest`, `startedAt`, `winner`, `turns`\)/);
});

test('nullable fields count as loose as optional ones do', () => {
  const code = "export type Run = { phase: 'climbing' | 'won' | 'lost'; room: number | null; foe: string | null; reward: string | undefined; ended?: number };";
  assert.deepEqual(keys(code), ['src/sample.ts::Run']);
});

test('classes and discriminants named with a state suffix are checked too', () => {
  const code = "export class Socket { connectionState: 'open' | 'closed' = 'open'; room?: string; tour?: string; trainer: string | null = null; since?: number; }";
  assert.deepEqual(keys(code), ['src/sample.ts::Socket']);
});

test('three loose fields stay under the threshold', () => {
  assert.deepEqual(keys("export interface Match { status: 'open' | 'over'; guest?: string; winner?: string; turns?: number; }"), []);
});

test('a bag without a literal-union discriminant is plain optional data', () => {
  const code = [
    'export interface Profile { status: string; avatar?: string; bio?: string; site?: string; github?: string; }',
    "export interface Single { kind: 'only'; a?: string; b?: string; c?: string; d?: string; }",
    'export interface Toggle { state: boolean; a?: string; b?: string; c?: string; d?: string; }',
    "export interface Other { flavour: 'a' | 'b'; a?: string; b?: string; c?: string; d?: string; }",
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('the members of a discriminated union each pass', () => {
  const code = "export type Match = { status: 'open'; guest?: string } | { status: 'over'; guest: string; winner: string; turns: number; endedAt: number };";
  assert.deepEqual(keys(code), []);
});

test('static fields do not count toward the bag', () => {
  const code = "export class Match { status: 'open' | 'over' = 'open'; static a?: string; static b?: string; static c?: string; static d?: string; }";
  assert.deepEqual(keys(code), []);
});

test('a private #status counts as the discriminant', () => {
  const code = "export class Bag { #status: 'a' | 'b' = 'a'; #x: string | null = null; #y: string | null = null; #z: string | null = null; #w: string | null = null; }";
  assert.deepEqual(keys(code), ['src/sample.ts::Bag']);
});

test('constructor parameter properties are fields too', () => {
  const code = "export class Bag { constructor(public status: 'open' | 'closed', public a?: string, public b?: string, private c: string | null = null, readonly d?: string, plain?: string) {} }";
  assert.match(diagnose(implicitStateBag, code)[0].message, /beside 4 optional or nullable fields \(`a`, `b`, `c`, `d`\)/);
});
