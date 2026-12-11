import { resolve } from 'node:path';
import type { MutantCoverage } from '@stryker-mutator/api/core';
import { PluginKind, commonTokens, declareClassPlugin, tokens } from '@stryker-mutator/api/plugin';
import {
  DryRunStatus,
  TestStatus,
  determineHitLimitReached,
  toMutantRunResult,
  type DryRunOptions,
  type DryRunResult,
  type MutantRunOptions,
  type MutantRunResult,
  type TestResult,
  type TestRunner,
  type TestRunnerCapabilities,
} from '@stryker-mutator/api/test-runner';
import { z } from 'zod';
import { ModuleRounds } from './loader.js';
import { runFiles } from './run-files.js';
import { FILE_SCOPE, session, stryker, testId } from './session.js';

export const RUNNER_NAME = 'node-test';

const NodeTestOptions = z.object({ nodeTest: z.object({ testFiles: z.array(z.object({ compiled: z.string(), source: z.string() })) }) });

export const strykerValidationSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  type: 'object',
  properties: {
    nodeTest: {
      type: 'object',
      properties: {
        testFiles: {
          type: 'array',
          items: { type: 'object', properties: { compiled: { type: 'string' }, source: { type: 'string' } }, required: ['compiled', 'source'], additionalProperties: false },
          description: 'The node:test spec files to run, compiled, and the source each one names its tests after, both relative to the sandbox.',
        },
      },
      required: ['testFiles'],
      additionalProperties: false,
    },
  },
};

const emptyCoverage = (): MutantCoverage => ({ static: {}, perTest: {} });

const sourceOfTestId = (id: string): string => {
  const separator = id.indexOf(' > ');
  return separator === -1 ? id : id.slice(0, separator);
};

function withFileScopeSpread(coverage: MutantCoverage, tests: readonly TestResult[]): MutantCoverage {
  const perTest: MutantCoverage['perTest'] = {};
  for (const test of tests) perTest[test.id] = { ...coverage.perTest[test.id] };
  for (const [key, hits] of Object.entries(coverage.perTest)) {
    if (!key.startsWith(FILE_SCOPE)) continue;
    const file = key.slice(FILE_SCOPE.length);
    for (const test of tests) if (test.id.startsWith(testId(file, ''))) perTest[test.id] = { ...hits, ...perTest[test.id] };
  }
  return { static: coverage.static, perTest };
}

export class NodeTestRunner implements TestRunner {
  static inject = tokens(commonTokens.options);
  private readonly specs: ReadonlyMap<string, string>;
  private readonly compiledBySource: ReadonlyMap<string, string>;
  private readonly fileDuration = new Map<string, number>();
  private readonly rounds: ModuleRounds;

  constructor(options: Readonly<Record<string, unknown>>) {
    const entries = NodeTestOptions.parse(options).nodeTest.testFiles.map(({ compiled, source }) => [resolve(compiled), source] as const);
    this.specs = new Map(entries);
    this.compiledBySource = new Map(entries.map(([compiled, source]) => [source, compiled]));
    this.rounds = new ModuleRounds(this.specs);
  }

  capabilities(): TestRunnerCapabilities {
    return { reloadEnvironment: true };
  }

  async init(): Promise<void> {
    this.rounds.install();
  }

  async dryRun(options: DryRunOptions): Promise<DryRunResult> {
    const coverage = emptyCoverage();
    const global = stryker();
    global.activeMutant = undefined;
    global.hitCount = undefined;
    global.hitLimit = undefined;
    global.mutantCoverage = coverage;
    try {
      const tests = await this.round([...this.specs.keys()], undefined, false, options.timeout);
      this.fileDuration.clear();
      for (const test of tests) {
        const source = sourceOfTestId(test.id);
        this.fileDuration.set(source, (this.fileDuration.get(source) ?? 0) + test.timeSpentMs);
      }
      return { status: DryRunStatus.Complete, tests, mutantCoverage: options.coverageAnalysis === 'off' ? undefined : withFileScopeSpread(coverage, tests) };
    } catch (error) {
      return { status: DryRunStatus.Error, errorMessage: error instanceof Error ? error.message : String(error) };
    }
  }

  async mutantRun(options: MutantRunOptions): Promise<MutantRunResult> {
    const global = stryker();
    global.activeMutant = options.activeMutant.id;
    global.hitLimit = options.hitLimit;
    global.hitCount = options.hitLimit === undefined ? undefined : 0;
    global.mutantCoverage = emptyCoverage();
    const selected = options.testFilter === undefined ? undefined : new Set(options.testFilter);
    const files = this.orderedFiles(options.testFilter);
    try {
      const tests = await this.round(files, selected, !options.disableBail, options.timeout);
      return toMutantRunResult(determineHitLimitReached(global.hitCount, global.hitLimit) ?? { status: DryRunStatus.Complete, tests }, options.disableBail);
    } catch (error) {
      return toMutantRunResult({ status: DryRunStatus.Error, errorMessage: error instanceof Error ? error.message : String(error) });
    } finally {
      global.activeMutant = undefined;
    }
  }

  private orderedFiles(testFilter: readonly string[] | undefined): string[] {
    if (testFilter === undefined) {
      return [...this.specs]
        .sort(([, first], [, second]) => (this.fileDuration.get(first) ?? 0) - (this.fileDuration.get(second) ?? 0))
        .map(([compiled]) => compiled);
    }
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const id of testFilter) {
      const source = sourceOfTestId(id);
      if (seen.has(source)) continue;
      const compiled = this.compiledBySource.get(source);
      if (compiled === undefined) continue;
      seen.add(source);
      ordered.push(compiled);
    }
    return ordered;
  }

  private async round(files: readonly string[], selected: ReadonlySet<string> | undefined, bail: boolean, timeout: number): Promise<TestResult[]> {
    this.rounds.startRound();
    session.startRound(selected, bail);
    stryker().currentTestId = undefined;
    const tests: TestResult[] = [];
    for (const file of files) {
      tests.push(...(await runFiles([file], timeout)));
      if (bail && tests.some((test) => test.status === TestStatus.Failed)) break;
    }
    return tests;
  }
}

export const strykerPlugins = [declareClassPlugin(PluginKind.TestRunner, RUNNER_NAME, NodeTestRunner)];
