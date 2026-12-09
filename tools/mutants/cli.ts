import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantResult, PartialStrykerOptions } from '@stryker-mutator/api/core';
import { Stryker } from '@stryker-mutator/core';
import { RUNNER_NAME } from '../stryker-node-test/runner.js';
import { FORMAT, UnreadableEquivalents, parseEquivalents } from './equivalent.js';
import { ImportGraph } from './import-graph.js';
import { EQUIVALENTS_PATH, type LineRange, type Mutant, type Status, describeVerdict, judge } from './verdict.js';

export const TOOL = 'mutants';

export class UsageError extends Error {}

const USAGE = `usage: npm run mutants -- --mutate <src/**/*.ts>[:<from>-<to>] [--mutate …]`;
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

const strykerPattern = (range: LineRange): string => (range.to === Number.MAX_SAFE_INTEGER ? range.file : `${range.file}:${range.from}-${range.to}`);

const compiledSpec = (spec: string): string => `dist/${spec.replace(/\.ts$/, '.js')}`;

const escapeSpaces = (path: string): string => path.replaceAll(' ', '\\ ');

export const sandboxIgnores = (gitignore: string): string[] =>
  gitignore
    .split('\n')
    .map((line) => line.trim().replace(/^\//, ''))
    .filter((line) => line !== '' && !line.startsWith('#') && !line.startsWith('src/'))
    .map((line) => `/${line}`);

export function strykerOptions(targets: readonly LineRange[], specs: readonly string[], ignorePatterns: readonly string[]): PartialStrykerOptions {
  return {
    testRunner: RUNNER_NAME,
    plugins: [fileURLToPath(new URL('../stryker-node-test/runner.js', import.meta.url))],
    buildCommand: `node ${escapeSpaces(fileURLToPath(new URL('./build-sandbox.js', import.meta.url)))}`,
    symlinkNodeModules: false,
    coverageAnalysis: 'perTest',
    mutate: targets.map(strykerPattern),
    nodeTest: { testFiles: specs.map((spec) => ({ compiled: compiledSpec(spec), source: spec })) },
    ignorePatterns: [...ignorePatterns],
    tempDirName: join(tmpdir(), 'token-clash-mutants'),
    reporters: ['progress-append-only'],
    timeoutMS: 10_000,
    timeoutFactor: 3,
    maxTestRunnerReuse: 20,
    concurrency: Math.max(1, Math.floor(availableParallelism() / 2)),
    incremental: false,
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

const STATUSES: ReadonlySet<string> = new Set<Status>(['Killed', 'Timeout', 'Survived', 'NoCoverage', 'CompileError', 'RuntimeError', 'Ignored', 'Pending']);
const isStatus = (status: string): status is Status => STATUSES.has(status);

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

export async function run(args: readonly string[], directory: string): Promise<number> {
  try {
    const targets = parseTargets(args);
    for (const target of targets) if (!existsSync(join(directory, target.file))) throw new UsageError(`${target.file}: no such file`);
    const files = [...new Set(targets.map((target) => target.file))];
    const specs = ImportGraph.read(directory, 'src').specsReaching(files);
    if (specs.length === 0) throw new UsageError(`no spec imports ${files.join(', ')}, so no test can kill a mutant there: add a spec`);
    const equivalents = parseEquivalents(readFileSync(join(directory, EQUIVALENTS_PATH), 'utf8'), EQUIVALENTS_PATH);
    process.stdout.write(`${TOOL}: ${files.join(', ')} against ${specs.length} spec ${specs.length === 1 ? 'file' : 'files'}\n`);
    const ignores = sandboxIgnores(readFileSync(join(directory, '.gitignore'), 'utf8'));
    const options = strykerOptions(targets, specs, ignores);
    const sourceOf = (result: MutantResult): string => relative(directory, resolve(directory, result.fileName));
    const first = await new Stryker(options).runMutationTest();
    const timedOut = first.filter(timedOutByTheClock);
    if (timedOut.length > 0) process.stdout.write(`\n${TOOL}: ${timedOut.length} timed out, running them again one at a time so a busy machine does not pass for an endless loop\n`);
    const results = timedOut.length === 0 ? first : withRechecks(first, await new Stryker({ ...options, mutate: timedOut.map((result) => exactRange(sourceOf(result), result)), concurrency: 1 }).runMutationTest());
    const sources = new Map<string, string[]>();
    const linesOf = (file: string): string[] => {
      const lines = sources.get(file) ?? readFileSync(join(directory, file), 'utf8').split('\n');
      sources.set(file, lines);
      return lines;
    };
    const mutants = results.map((result) => toMutant(result, sourceOf(result), linesOf(sourceOf(result))));
    const verdict = judge(mutants, targets, equivalents);
    process.stdout.write(`\n${describeVerdict(verdict).join('\n')}\n`);
    return verdict.failures.length + verdict.staleEquivalents.length === 0 ? 0 : 1;
  } catch (error) {
    const known = error instanceof UsageError || error instanceof UnreadableEquivalents;
    process.stderr.write(`${TOOL}: ${known ? '' : 'internal error: '}${error instanceof Error ? error.message : String(error)}\n`);
    if (error instanceof UnreadableEquivalents) process.stderr.write(`${TOOL}: each entry is ${FORMAT}\n`);
    return 2;
  }
}
