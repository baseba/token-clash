import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChunkSummary, mergeRun, summarize } from './summary.js';
import { type Mutant, type Status, judge } from './verdict.js';

const mutant = (file: string, line: number, status: Status, replacement = 'false', coveredBy: readonly string[] = []): Mutant => ({
  file,
  line,
  span: `${line}:5-${line}:9`,
  mutator: 'BooleanLiteral',
  original: 'true',
  replacement,
  status,
  coveredBy,
});

const zero = { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0, CompileError: 0, RuntimeError: 0, Ignored: 0, Pending: 0 };

const SPECS = ['a.spec.ts > one', 'a.spec.ts > two', 'a.spec.ts > three', 'a.spec.ts > four', 'a.spec.ts > five', 'a.spec.ts > six'];

test('a chunk summary counts every status per file inside the checked lines, lists the open mutants by place and keeps stale entries', () => {
  const mutants = [
    mutant('src/a/domain/b.ts', 4, 'Survived', 'false', SPECS),
    mutant('src/a/domain/b.ts', 2, 'NoCoverage'),
    mutant('src/a/domain/b.ts', 3, 'Killed'),
    mutant('src/a/domain/b.ts', 3, 'Survived', '"Stryker was here"'),
    mutant('src/a/domain/b.ts', 9, 'Survived'),
    mutant('src/a/domain/c.ts', 1, 'Timeout'),
  ];
  const scope = [
    { file: 'src/a/domain/b.ts', from: 1, to: 5 },
    { file: 'src/a/domain/c.ts', from: 1, to: 1 },
  ];
  const declared = [
    { file: 'src/a/domain/b.ts', line: 3, span: '3:5-3:9', mutator: 'BooleanLiteral', replacement: '"Stryker was here"', reason: 'logged only', declaredAt: 1 },
    { file: 'src/a/domain/b.ts', line: 5, span: '5:5-5:9', mutator: 'BooleanLiteral', replacement: 'false', reason: 'gone', declaredAt: 2 },
  ];
  const summary = summarize(mutants, scope, judge(mutants, scope, declared));
  assert.deepEqual(summary.files, {
    'src/a/domain/b.ts': { statuses: { ...zero, Killed: 1, Survived: 2, NoCoverage: 1 }, declaredEquivalent: 1 },
    'src/a/domain/c.ts': { statuses: { ...zero, Timeout: 1 }, declaredEquivalent: 0 },
  });
  assert.deepEqual(
    summary.open.map((open) => `${open.file}:${open.span} ${open.status} ${open.replacement} ${open.coveringTests}`),
    ['src/a/domain/b.ts:2:5-2:9 NoCoverage false 0', 'src/a/domain/b.ts:4:5-4:9 Survived false 6'],
  );
  assert.deepEqual(summary.open[1]?.coveredBy, SPECS.slice(0, 5));
  assert.deepEqual(summary.stale, [{ file: 'src/a/domain/b.ts', span: '5:5-5:9', mutator: 'BooleanLiteral', replacement: 'false', declaredAt: 2 }]);
});

test('the run summary records its commit, adds the counts of a file split across chunks, keeps every open mutant in place order and names the chunks with no summary', () => {
  const plan = [
    { leg: 1, chunks: [{ name: 'b-1', range: 'src/a/domain/b.ts:1-30' }] },
    { leg: 2, chunks: [{ name: 'b-2', range: 'src/a/domain/b.ts:31-60' }, { name: 'c-1', range: 'src/a/domain/c.ts:1-9' }] },
  ];
  const first = ChunkSummary.parse({
    files: { 'src/a/domain/b.ts': { statuses: { ...zero, Killed: 2, Survived: 1 }, declaredEquivalent: 0 } },
    open: [{ ...mutant('src/a/domain/b.ts', 12, 'Survived'), coveringTests: 0 }],
    stale: [],
  });
  const second = ChunkSummary.parse({
    files: { 'src/a/domain/b.ts': { statuses: { ...zero, Killed: 1, NoCoverage: 1 }, declaredEquivalent: 1 } },
    open: [{ ...mutant('src/a/domain/b.ts', 7, 'NoCoverage'), coveringTests: 0 }],
    stale: [],
  });
  const run = mergeRun(plan, new Map([['b-2', first], ['b-1', second]]), { commit: 'c0ffee', reuseAllowed: true });
  assert.equal(run.commit, 'c0ffee');
  assert.equal(run.reuseAllowed, true);
  assert.deepEqual(run.files, { 'src/a/domain/b.ts': { statuses: { ...zero, Killed: 3, Survived: 1, NoCoverage: 1 }, declaredEquivalent: 1 } });
  assert.deepEqual(
    run.open.map((open) => open.line),
    [7, 12],
  );
  assert.deepEqual(run.missing, [{ name: 'c-1', range: 'src/a/domain/c.ts:1-9' }]);
});

test('a chunk summary that leaves out a status count is rejected', () => {
  assert.equal(ChunkSummary.safeParse({ files: { 'src/a/domain/b.ts': { statuses: { Killed: 1 }, declaredEquivalent: 0 } }, open: [], stale: [] }).success, false);
});
