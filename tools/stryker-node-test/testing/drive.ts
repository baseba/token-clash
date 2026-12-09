import type { DryRunResult, MutantRunResult } from '@stryker-mutator/api/test-runner';
import { z } from 'zod';
import { NodeTestRunner } from '../runner.js';

declare global {
  var fixtureHooks: string[] | undefined;
  var fixtureLoads: Record<string, number> | undefined;
}

const Step = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('dry') }),
  z.object({ kind: z.literal('mutant'), mutant: z.string(), filter: z.array(z.string()).optional(), disableBail: z.boolean() }),
]);
type Step = z.infer<typeof Step>;

const LISTENED = ['beforeExit', 'uncaughtException', 'unhandledRejection', 'SIGINT', 'SIGTERM'] as const;

interface Report {
  readonly result: DryRunResult | MutantRunResult;
  readonly hooks: readonly string[];
  readonly loads: Readonly<Record<string, number>>;
  readonly listeners: Readonly<Record<string, number>>;
}

const listenerCounts = (): Record<string, number> => Object.fromEntries(LISTENED.map((event) => [event, process.listenerCount(event)]));

async function perform(runner: NodeTestRunner, step: Step): Promise<DryRunResult | MutantRunResult> {
  if (step.kind === 'dry') return runner.dryRun({ coverageAnalysis: 'perTest', timeout: 10_000, disableBail: false });
  return runner.mutantRun({
    activeMutant: { id: step.mutant, fileName: 'calc.js', mutatorName: 'Fixture', replacement: step.mutant, location: { start: { line: 0, column: 0 }, end: { line: 0, column: 0 } } },
    sandboxFileName: 'calc.js',
    mutantActivation: step.filter === undefined ? 'static' : 'runtime',
    reloadEnvironment: step.filter === undefined,
    testFilter: step.filter,
    timeout: 10_000,
    disableBail: step.disableBail,
  });
}

const steps = z.array(Step).parse(JSON.parse(process.argv[2] ?? '[]'));
const runner = new NodeTestRunner({ nodeTest: { testFiles: ['calc.spec.js', 'other.spec.js'].map((file) => ({ compiled: file, source: file })) } });
await runner.init();
const keepAlive = setInterval(() => undefined, 60_000);
const baseline = listenerCounts();
const reports: Report[] = [];
for (const step of steps) {
  globalThis.fixtureHooks = [];
  const result = await perform(runner, step);
  reports.push({ result, hooks: globalThis.fixtureHooks, loads: { ...globalThis.fixtureLoads }, listeners: listenerCounts() });
}
clearInterval(keepAlive);
process.stdout.write(JSON.stringify({ baseline, reports }));
