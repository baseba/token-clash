import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { domainPlan, statementChunks } from './plan.js';

const SOURCE = [
  "import { rule } from './rule.js';",
  'export type Side = 0 | 1;',
  'export const first = 1;',
  'export const second = 2;',
  'interface Shape {',
  '  side: Side;',
  '}',
  'export function third(shape: Shape) {',
  '  return shape.side + rule;',
  '}',
  'declare const fourth: number;',
  "export { rule } from './rule.js';",
  'export const fifth = 5;',
].join('\n');

test('statements that can hold a mutant are grouped into chunks no longer than the limit', () => {
  assert.deepEqual(statementChunks('src/a/domain/b.ts', SOURCE, 100), [{ file: 'src/a/domain/b.ts', from: 3, to: 13 }]);
  assert.deepEqual(statementChunks('src/a/domain/b.ts', SOURCE, 6), [
    { file: 'src/a/domain/b.ts', from: 3, to: 4 },
    { file: 'src/a/domain/b.ts', from: 8, to: 13 },
  ]);
});

test('a statement longer than the limit stays whole in its own chunk', () => {
  assert.deepEqual(statementChunks('src/a/domain/b.ts', SOURCE, 1), [
    { file: 'src/a/domain/b.ts', from: 3, to: 3 },
    { file: 'src/a/domain/b.ts', from: 4, to: 4 },
    { file: 'src/a/domain/b.ts', from: 8, to: 10 },
    { file: 'src/a/domain/b.ts', from: 13, to: 13 },
  ]);
});

test('two statements that share a line stay in one chunk, so no mutant on that line runs twice', () => {
  const source = ['export const first = {', '  side: 1,', '}; export const second = {', '  side: 2,', '};'].join('\n');
  assert.deepEqual(statementChunks('src/a/domain/b.ts', source, 2), [{ file: 'src/a/domain/b.ts', from: 1, to: 5 }]);
});

function withFiles(files: Record<string, string>, check: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'mutants-plan-'));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    check(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('the plan covers each production file under a domain/ folder that holds code, in path order', () => {
  const files = {
    'src/b/domain/rule.ts': 'export const rule = 1;\n',
    'src/a/domain/deep/battle rules.ts': 'export const twice = (value: number) => value * 2;\n',
    'src/a/domain/types.ts': 'export interface Shape { side: number }\n',
    'src/a/domain/rule.spec.ts': 'export const spec = 1;\n',
    'src/a/application/service.ts': 'export const service = 1;\n',
  };
  withFiles(files, (root) =>
    assert.deepEqual(domainPlan(root, 1), [
      {
        leg: 1,
        chunks: [
          { name: 'a-domain-deep-battle-rules-1', range: 'src/a/domain/deep/battle rules.ts:1-1' },
          { name: 'b-domain-rule-1', range: 'src/b/domain/rule.ts:1-1' },
        ],
      },
    ]),
  );
});

test('every chunk of a file lands in the same leg, so each leg keeps the results it reuses', () => {
  const long = Array.from({ length: 400 }, (_, index) => `export const value${index} = ${index};`).join('\n');
  const files = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((domain) => [`src/${domain}/domain/rule.ts`, long]));
  withFiles(files, (root) => {
    const plan = domainPlan(root, 4);
    const legsOfFile = new Map<string, Set<number>>();
    for (const { leg, chunks } of plan) {
      assert.ok(leg >= 1 && leg <= 4, `leg ${leg}`);
      for (const chunk of chunks) {
        const file = chunk.range.slice(0, chunk.range.lastIndexOf(':'));
        legsOfFile.set(file, new Set([...(legsOfFile.get(file) ?? []), leg]));
      }
    }
    assert.equal(plan.flatMap((leg) => leg.chunks).length, 12);
    assert.deepEqual([...legsOfFile.values()].map((legs) => legs.size), [1, 1, 1, 1, 1, 1]);
  });
});

test('two files whose chunks would share a name stop the plan', () => {
  const files = { 'src/a/domain/b-c.ts': 'export const one = 1;\n', 'src/a/domain/b_c.ts': 'export const two = 2;\n' };
  withFiles(files, (root) => assert.throws(() => domainPlan(root, 16), /a-domain-b-c-1 is taken by another file/));
});
