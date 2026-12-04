import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, keysOf } from '../testing/program.js';
import { exhaustiveUnionSwitch } from './exhaustive-union-switch.js';

const PHASE = "type Phase = 'idle' | 'running' | 'done';\n";

const keys = (code: string) => keysOf(exhaustiveUnionSwitch, code);

test('a switch that names every member of a literal union passes', () => {
  assert.deepEqual(keys(`${PHASE}export function label(phase: Phase) { switch (phase) { case 'idle': return 1; case 'running': return 2; case 'done': return 3; } }`), []);
});

test('a switch that misses a member reports which one, keyed by its function and scrutinee', () => {
  const [diagnostic, ...rest] = diagnose(exhaustiveUnionSwitch, `${PHASE}export function label(phase: Phase) {\n  switch (phase) { case 'idle': return 1; case 'running': return 2; }\n  return 0;\n}`);
  assert.deepEqual(rest, []);
  assert.equal(diagnostic.key, 'src/sample.ts::label::switch(phase)');
  assert.equal(diagnostic.line, 3);
  assert.match(diagnostic.message, /it misses `"done"`/);
});

test('a default that swallows members is reported as hiding them', () => {
  const [diagnostic] = diagnose(exhaustiveUnionSwitch, `${PHASE}export function label(phase: Phase) { switch (phase) { case 'idle': return 1; default: return 0; } }`);
  assert.match(diagnostic.message, /its `default` hides `"running"`, `"done"`/);
});

test('a default after every member, such as a never check, passes', () => {
  const code = `${PHASE}export function label(phase: Phase): number { switch (phase) { case 'idle': return 1; case 'running': return 2; case 'done': return 3; default: { const unreachable: never = phase; return unreachable; } } }`;
  assert.deepEqual(keys(code), []);
});

test('the discriminant of a discriminated union must be covered too', () => {
  const code = "type Shape = { kind: 'circle'; radius: number } | { kind: 'square'; side: number } | { kind: 'line' };\nexport function area(shape: Shape) { switch (shape.kind) { case 'circle': return shape.radius; case 'square': return shape.side; } return 0; }";
  assert.deepEqual(keys(code), ['src/sample.ts::area::switch(shape.kind)']);
});

test('enum members, booleans and numeric literals are finite states as well', () => {
  const code = [
    'enum Light { Red, Amber, Green }',
    'export function go(light: Light) { switch (light) { case Light.Red: return false; case Light.Green: return true; } return false; }',
    'export function flag(on: boolean) { switch (on) { case true: return 1; } return 0; }',
    'export function die(face: 1 | 2 | 3) { switch (face) { case 1: return 1; case 2: return 2; case 3: return 3; } }',
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::go::switch(light)', 'src/sample.ts::flag::switch(on)']);
});

test('a scrutinee that may be undefined needs that case too', () => {
  const code = `${PHASE}export function label(phase?: Phase) { switch (phase) { case 'idle': return 1; case 'running': return 2; case 'done': return 3; } return 0; }`;
  assert.match(diagnose(exhaustiveUnionSwitch, code)[0].message, /misses `undefined`/);
});

test('the narrowed type at the switch is what must be covered', () => {
  const code = `${PHASE}export function label(phase: Phase) { if (phase === 'done') return 3; switch (phase) { case 'idle': return 1; case 'running': return 2; } }`;
  assert.deepEqual(keys(code), []);
});

test('open types, typeof and switch (true) are not finite states and pass', () => {
  const code = [
    "export function size(name: string) { switch (name) { case 'a': return 1; default: return 0; } }",
    "export function kind(value: unknown) { switch (typeof value) { case 'string': return 1; default: return 0; } }",
    'export function sign(value: number) { switch (true) { case value > 0: return 1; default: return 0; } }',
    "export function single(value: 'only') { switch (value) { default: return 0; } }",
  ].join('\n');
  assert.deepEqual(keys(code), []);
});

test('a case whose value is not a literal makes the switch unjudgeable, so it passes', () => {
  const code = `${PHASE}export function label(phase: Phase, other: string) { switch (phase) { case 'idle': return 1; case other: return 2; } return 0; }`;
  assert.deepEqual(keys(code), []);
});

test('two switches on the same scrutinee in one function get numbered keys', () => {
  const code = `${PHASE}export function label(phase: Phase) { switch (phase) { case 'idle': return 1; } switch (phase) { case 'running': return 2; } return 0; }`;
  assert.deepEqual(keys(code), ['src/sample.ts::label::switch(phase)', 'src/sample.ts::label::switch(phase)#2']);
});

test('a case whose value is a union can match only one of its members, so the switch is unjudgeable and passes', () => {
  const code = `${PHASE}export function label(phase: Phase, later: 'running' | 'done') { switch (phase) { case 'idle': return 1; case later: return 2; } return 0; }`;
  assert.deepEqual(keys(code), []);
});

test('a generic scrutinee is judged by its constraint, and parentheses do not hide typeof', () => {
  const code = [
    PHASE,
    "export function label<T extends Phase>(phase: T) { switch (phase) { case 'idle': return 1; } return 0; }",
    "export function kind(value: unknown) { switch ((typeof value)) { case 'string': return 1; default: return 0; } }",
  ].join('\n');
  assert.deepEqual(keys(code), ['src/sample.ts::label::switch(phase)']);
});

test('a type parameter inside a union is judged by its constraint', () => {
  const code = `${PHASE}export function label<T extends Phase>(phase?: T) { switch (phase) { case 'idle': return 1; } return 0; }`;
  assert.match(diagnose(exhaustiveUnionSwitch, code)[0].message, /it misses `undefined`, `"running"`, `"done"`/);
});

test('a case value that names no state, such as a number against an enum, makes the switch unjudgeable', () => {
  assert.deepEqual(keys('enum Color { Red, Blue }\nexport function paint(color: Color) { switch (color) { case 0: return 1; case 1: return 2; } return 0; }'), []);
});
