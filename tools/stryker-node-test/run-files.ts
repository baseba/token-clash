import { relative, resolve } from 'node:path';
import { run } from 'node:test';
import { TestStatus, type TestResult } from '@stryker-mutator/api/test-runner';
import { specFileOfLocation } from './loader.js';
import { testId } from './session.js';

export class NodeTestChanged extends Error {}

type Teardown = (kill: boolean) => Promise<void>;

function teardownOf(listeners: readonly NodeJS.BeforeExitListener[]): Teardown {
  const added = process.listeners('beforeExit').filter((listener) => !listeners.includes(listener));
  const [teardown] = added;
  if (added.length !== 1 || teardown === undefined) {
    throw new NodeTestChanged(`node:test run() added ${added.length} beforeExit listeners instead of its one teardown: tools/stryker-node-test has to learn how this Node version ends a run`);
  }
  return async (kill) => {
    const finished: unknown = Reflect.apply(teardown, process, [kill]);
    await finished;
  };
}

const errorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.cause instanceof Error ? error.cause.message : error.message;
  return String(error);
};

export async function runFiles(files: readonly string[], timeout: number): Promise<TestResult[]> {
  if (files.length === 0) return [];
  const before = process.listeners('beforeExit');
  const stream = run({ files: [...files], isolation: 'none', concurrency: 1, timeout });
  const teardown = teardownOf(before);
  const results: TestResult[] = [];
  let enqueued = 0;
  for await (const event of stream) {
    if (event.type === 'test:enqueue' && event.data.nesting === 0) enqueued += 1;
    if ((event.type === 'test:pass' || event.type === 'test:fail') && event.data.nesting === 0) {
      const location = event.data.file ?? '';
      const file = specFileOfLocation(location) ?? relative(process.cwd(), location);
      const base = { id: testId(file, event.data.name), name: testId(file, event.data.name), fileName: resolve(file), timeSpentMs: Math.round(event.data.details.duration_ms) };
      if (event.data.skip !== undefined || event.data.todo !== undefined) results.push({ ...base, status: TestStatus.Skipped });
      else if (event.type === 'test:pass') results.push({ ...base, status: TestStatus.Success });
      else results.push({ ...base, status: TestStatus.Failed, failureMessage: errorMessage(event.data.details.error) });
    }
    if (enqueued > 0 && results.length === enqueued) break;
  }
  await teardown(true);
  return results;
}
