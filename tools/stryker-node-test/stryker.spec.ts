import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const FIXTURE = fileURLToPath(new URL('../../../tools/stryker-node-test/fixtures/stryker/', import.meta.url));
const DRIVER = fileURLToPath(new URL('./testing/stryker-fixture.js', import.meta.url));

const Mutants = z.array(z.object({ mutatorName: z.string(), replacement: z.string(), line: z.number(), status: z.string(), coveredBy: z.array(z.string()).optional() }));

let mutants: z.infer<typeof Mutants>;

const statusesOnLine = (line: number) => [...new Set(mutants.filter((mutant) => mutant.line === line).map((mutant) => mutant.status))].sort();

before(() => {
  const environment = { ...process.env };
  delete environment.NODE_TEST_CONTEXT;
  const directory = mkdtempSync(join(tmpdir(), 'stryker-fixture-'));
  try {
    const output = join(directory, 'mutants.json');
    execFileSync(process.execPath, [DRIVER, output], { cwd: FIXTURE, env: environment, stdio: ['ignore', 'ignore', 'pipe'] });
    mutants = Mutants.parse(JSON.parse(readFileSync(output, 'utf8')));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Stryker drives the runner to kill, time out, survive and leave uncovered the mutants of a real file', () => {
  assert.deepEqual([...new Set(mutants.map((mutant) => mutant.status))].sort(), ['Killed', 'NoCoverage', 'Survived', 'Timeout']);
});

test('the lines Stryker hands back count from one', () => {
  const greeting = mutants.find((mutant) => mutant.replacement === '""' && mutant.mutatorName === 'StringLiteral' && mutant.line === 1);
  assert.ok(greeting, 'the mutant of GREETING on the first line');
});

test('a mutant in module code is killed, because each round loads the module again', () => {
  assert.deepEqual(statusesOnLine(1), ['Killed']);
});

test('a loop that never ends times out instead of hanging the run', () => {
  const loop = mutants.find((mutant) => mutant.replacement === 'count -= 1');
  assert.equal(loop?.status, 'Timeout');
});

test('only the boundary of the clamp survives, and the code no test calls has no coverage', () => {
  assert.deepEqual(
    mutants.filter((mutant) => mutant.status === 'Survived').map((mutant) => mutant.replacement),
    ['value >= 10'],
  );
  assert.deepEqual(statusesOnLine(12), ['NoCoverage']);
});

test('a mutant behind a lazy module cache is killed even after other mutants filled the cache in the same worker', () => {
  assert.deepEqual(statusesOnLine(18), ['Killed']);
});
