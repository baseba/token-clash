import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const FIXTURE = fileURLToPath(new URL('../../../tools/stryker-node-test/fixtures/runner/', import.meta.url));
const PROBE = fileURLToPath(new URL('./testing/teardown-probe.js', import.meta.url));

test('node:test run() with isolation none still ends only through the one beforeExit teardown run-files.ts calls', () => {
  const environment = { ...process.env };
  delete environment.NODE_TEST_CONTEXT;
  const observed: unknown = JSON.parse(execFileSync(process.execPath, [PROBE], { cwd: FIXTURE, env: environment, encoding: 'utf8' }));
  assert.deepEqual(
    observed,
    {
      beforeExitListenersAdded: 1,
      topLevelTests: 4,
      endedBeforeTheTestsCompleted: false,
      afterTheTestsCompleted: 'open',
      afterTeardown: 'ended',
      beforeExitListenersLeft: 0,
    },
    `Node ${process.version} changed how node:test run() ends a run with isolation 'none': update runFiles in tools/stryker-node-test/run-files.ts and this expectation`,
  );
});
