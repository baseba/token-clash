import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantResult, PartialStrykerOptions } from '@stryker-mutator/api/core';
import { Stryker } from '@stryker-mutator/core';
import { RUNNER_NAME } from '../stryker-node-test/runner.js';
import { UnreadableDiff, changedLinesSince } from './diff.js';
import { FORMAT, UnreadableEquivalents, parseEquivalents } from './equivalent.js';
import { ImportGraph, hasRuntimeCode } from './import-graph.js';
import { summarize } from './summary.js';
import { EQUIVALENTS_PATH, type LineRange, type Mutant, STATUSES, type Status, describeVerdict, inScope, judge } from './verdict.js';

export const TOOL = 'mutants';

export class UsageError extends Error {}

const USAGE = `usage: npm run mutants -- --mutate <src/**/*.ts>[:<from>-<to>] [--mutate …] [--incremental <file>] [--html <file>] [--json <file>]
       npm run mutants -- --base <git ref> [--incremental <file>] [--html <file>] [--json <file>]`;

const BUDGET_MINUTES = 24;

export class OverBudget extends Error {}

const RANGE = /^(?<file>[^:]+)(?::(?<from>\d+)-(?<to>\d+))?$/;

export function parseTargets(args: readonly string[]): LineRange[] {
  const targets: LineRange[] = [];
  for (let i = 0; i < args.length; i += 2) {
    const value = args[i + 1];
    if (args[i] !== '--mutate' || value === undefined) throw new UsageError(USAGE);
    const groups = RANGE.exec(value)?.groups;
    if (groups === undefined) throw new UsageError(`${value}: expected <file> or <file>:<from>-<to>`);
    const { file = '', from, to } = groups;
    if (!/^src\/.+\.ts$/.test(file) || file.endsWith('.spec.ts')) throw new UsageError(`${file}: mutants only mutates production code under src/`);
    const range = from === undefined || to === undefined ? { file, from: 1, to: Number.MAX_SAFE_INTEGER } : { file, from: Number(from), to: Number(to) };
    if (range.from > range.to) throw new UsageError(`${value}: the range ends before it starts`);
    targets.push(range);
  }
  if (targets.length === 0) throw new UsageError(USAGE);
  return targets;
}

type Outputs = { readonly incrementalFile: string | undefined; readonly htmlReport: string | undefined; readonly jsonSummary: string | undefined };

type Request = ({ readonly kind: 'targets'; readonly targets: LineRange[] } | { readonly kind: 'diff'; readonly base: string }) & Outputs;

function takeValue(args: readonly string[], flag: string): { readonly value: string | undefined; readonly rest: readonly string[] } {
  const at = args.indexOf(flag);
  if (at === -1) return { value: undefined, rest: args };
  const value = args[at + 1];
  if (value === undefined || value.startsWith('-')) throw new UsageError(USAGE);
  return { value, rest: args.toSpliced(at, 2) };
}

export function parseRequest(args: readonly string[]): Request {
  const incremental = takeValue(args, '--incremental');
  const html = takeValue(incremental.rest, '--html');
  const json = takeValue(html.rest, '--json');
  const outputs = { incrementalFile: incremental.value, htmlReport: html.value, jsonSummary: json.value };
  const rest = json.rest;
  if (rest[0] !== '--base') return { kind: 'targets', targets: parseTargets(rest), ...outputs };
  const base = rest[1];
  if (rest.length !== 2 || base === undefined || base.startsWith('-')) throw new UsageError(USAGE);
  return { kind: 'diff', base, ...outputs };
}

export function withinBudget<T>(work: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new OverBudget(message)), milliseconds);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

export function summaryMarkdown(lines: readonly string[]): string {
  const longestRun = Math.max(2, ...lines.map((line) => Math.max(0, ...[...line.matchAll(/`+/g)].map((run) => run[0].length))));
  const fence = '`'.repeat(longestRun + 1);
  return ['### mutants', '', `${fence}text`, ...lines, fence, ''].join('\n');
}

const strykerPattern = (range: LineRange): string => (range.to === Number.MAX_SAFE_INTEGER ? range.file : `${range.file}:${range.from}-${range.to}`);

const compiledSpec = (spec: string): string => `dist/${spec.replace(/\.ts$/, '.js')}`;

const escapeSpaces = (path: string): string => path.replaceAll(' ', '\\ ');

export const sandboxIgnores = (gitignore: string): string[] =>
  gitignore
    .split('\n')
    .map((line) => line.trim().replace(/^\//, ''))
    .filter((line) => line !== '' && !line.startsWith('#') && !line.startsWith('src/'))
    .map((line) => `/${line}`);

export const workerConcurrency = (cpus: number, ci: boolean): number => (ci ? Math.max(1, cpus) : Math.max(1, Math.floor(cpus / 2)));

export function strykerOptions(targets: readonly LineRange[], specs: readonly string[], ignorePatterns: readonly string[], { incrementalFile, htmlReport }: Outputs): PartialStrykerOptions {
  const buildWeb = specs.some((spec) => spec.startsWith('src/web/'));
  return {
    testRunner: RUNNER_NAME,
    plugins: [fileURLToPath(new URL('../stryker-node-test/runner.js', import.meta.url))],
    buildCommand: `node ${escapeSpaces(fileURLToPath(new URL('./build-sandbox.js', import.meta.url)))}${buildWeb ? ' --web' : ''}`,
    symlinkNodeModules: false,
    coverageAnalysis: 'perTest',
    mutate: targets.map(strykerPattern),
    nodeTest: { testFiles: specs.map((spec) => ({ compiled: compiledSpec(spec), source: spec })) },
    ignorePatterns: [...ignorePatterns],
    tempDirName: join(tmpdir(), 'token-clash-mutants'),
    reporters: htmlReport === undefined ? ['progress-append-only'] : ['progress-append-only', 'html'],
    ...(htmlReport === undefined ? {} : { htmlReporter: { fileName: htmlReport } }),
    timeoutMS: 10_000,
    timeoutFactor: 3,
    maxTestRunnerReuse: 20,
    concurrency: workerConcurrency(availableParallelism(), Boolean(process.env.CI)),
    ...(incrementalFile === undefined ? { incremental: false } : { incremental: true, incrementalFile }),
  };
}

export const exactRange = (file: string, { location: { start, end } }: MutantResult): string => `${file}:${start.line}:${start.column - 1}-${end.line}:${end.column - 1}`;

const sameLocation = (first: MutantResult, second: MutantResult): boolean =>
  first.fileName === second.fileName &&
  first.mutatorName === second.mutatorName &&
  first.replacement === second.replacement &&
  JSON.stringify(first.location) === JSON.stringify(second.location);

export const timedOutByTheClock = (result: MutantResult): boolean => result.status === 'Timeout' && !result.statusReason?.startsWith('Hit limit reached');

export const withRechecks = (results: readonly MutantResult[], rechecked: readonly MutantResult[]): MutantResult[] =>
  results.map((result) =>
    timedOutByTheClock(result) ? (rechecked.find((again) => sameLocation(again, result)) ?? { ...result, status: 'Pending', statusReason: 'the recheck never ran this mutant' }) : result,
  );

const KNOWN_STATUSES: ReadonlySet<string> = new Set(STATUSES);
const isStatus = (status: string): status is Status => KNOWN_STATUSES.has(status);

export function toMutant(result: MutantResult, file: string, lines: readonly string[]): Mutant {
  const { start, end } = result.location;
  const first = lines[start.line - 1] ?? '';
  const original = start.line === end.line ? first.slice(start.column - 1, end.column - 1) : `${first.slice(start.column - 1)} …`;
  return {
    file,
    line: start.line,
    span: `${start.line}:${start.column}-${end.line}:${end.column}`,
    mutator: result.mutatorName,
    original,
    replacement: result.replacement,
    status: isStatus(result.status) ? result.status : 'Pending',
    coveredBy: result.coveredBy ?? [],
  };
}

export async function run(args: readonly string[], directory: string, summaryPath?: string): Promise<number> {
  const report = (lines: readonly string[], stream: NodeJS.WritableStream = process.stdout): void => {
    stream.write(`${lines.join('\n')}\n`);
    if (summaryPath !== undefined) appendFileSync(summaryPath, summaryMarkdown(lines));
  };
  try {
    const request = parseRequest(args);
    const targets = request.kind === 'targets' ? request.targets : changedLinesSince(directory, request.base);
    if (request.kind === 'diff' && targets.length === 0) {
      report([`${TOOL}: no production line under a domain/ folder changed since ${request.base}, so there is nothing to mutate`]);
      return 0;
    }
    for (const target of targets) if (!existsSync(join(directory, target.file))) throw new UsageError(`${target.file}: no such file`);
    const touched = [...new Set(targets.map((target) => target.file))];
    const files = touched.filter((file) => hasRuntimeCode(readFileSync(join(directory, file), 'utf8')));
    if (files.length === 0) {
      report([`${TOOL}: ${touched.join(', ')} only ${touched.length === 1 ? 'declares' : 'declare'} types, so there is nothing to mutate`]);
      return 0;
    }
    const scope = targets.filter((target) => files.includes(target.file));
    const specs = ImportGraph.read(directory, 'src').specsReaching(files);
    if (specs.length === 0) throw new UsageError(`no spec imports ${files.join(', ')}, so no test can kill a mutant there: add a spec`);
    const equivalents = parseEquivalents(readFileSync(join(directory, EQUIVALENTS_PATH), 'utf8'), EQUIVALENTS_PATH);
    process.stdout.write(`${TOOL}: ${scope.map(strykerPattern).join(', ')} against ${specs.length} spec ${specs.length === 1 ? 'file' : 'files'}\n`);
    const ignores = sandboxIgnores(readFileSync(join(directory, '.gitignore'), 'utf8'));
    const options = strykerOptions(scope, specs, ignores, request);
    const sourceOf = (result: MutantResult): string => relative(directory, resolve(directory, result.fileName));
    const mutate = async (): Promise<MutantResult[]> => {
      const first = await new Stryker(options).runMutationTest();
      const timedOut = first.filter((result) => timedOutByTheClock(result) && inScope(scope, sourceOf(result), result.location.start.line));
      if (timedOut.length === 0) return first;
      process.stdout.write(`\n${TOOL}: ${timedOut.length} timed out, running them again one at a time so a busy machine does not pass for an endless loop\n`);
      const recheck = { ...options, mutate: timedOut.map((result) => exactRange(sourceOf(result), result)), concurrency: 1, incremental: false, reporters: ['progress-append-only'] };
      return withRechecks(first, await new Stryker(recheck).runMutationTest());
    };
    const overBudget = `${scope.map(strykerPattern).join(', ')} took more than the ${BUDGET_MINUTES} minutes one run of the job has: split the pull request`;
    const results = request.kind === 'diff' ? await withinBudget(mutate(), BUDGET_MINUTES * 60_000, overBudget) : await mutate();
    const sources = new Map<string, string[]>();
    const linesOf = (file: string): string[] => {
      const lines = sources.get(file) ?? readFileSync(join(directory, file), 'utf8').split('\n');
      sources.set(file, lines);
      return lines;
    };
    const mutants = results.map((result) => toMutant(result, sourceOf(result), linesOf(sourceOf(result))));
    const verdict = judge(mutants, scope, equivalents);
    if (request.jsonSummary !== undefined) {
      mkdirSync(dirname(request.jsonSummary), { recursive: true });
      writeFileSync(request.jsonSummary, `${JSON.stringify(summarize(mutants, scope, verdict), null, 2)}\n`);
    }
    process.stdout.write('\n');
    report(describeVerdict(verdict));
    return verdict.failures.length + verdict.staleEquivalents.length === 0 ? 0 : 1;
  } catch (error) {
    const known = error instanceof UsageError || error instanceof UnreadableEquivalents || error instanceof UnreadableDiff || error instanceof OverBudget;
    const lines = [`${TOOL}: ${known ? '' : 'internal error: '}${error instanceof Error ? error.message : String(error)}`];
    if (error instanceof UnreadableEquivalents) lines.push(`${TOOL}: each entry is ${FORMAT}`);
    report(lines, process.stderr);
    return 2;
  }
}
