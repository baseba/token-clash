import { type Equivalent, type MutantKey, entryFor, sameMutant } from './equivalent.js';

export interface LineRange {
  readonly file: string;
  readonly from: number;
  readonly to: number;
}

export type Status = 'Killed' | 'Timeout' | 'Survived' | 'NoCoverage' | 'CompileError' | 'RuntimeError' | 'Ignored' | 'Pending';

export interface Mutant extends MutantKey {
  readonly column: number;
  readonly original: string;
  readonly status: Status;
  readonly coveredBy: readonly string[];
}

export interface Verdict {
  readonly tested: number;
  readonly failures: readonly Mutant[];
  readonly equivalents: readonly Mutant[];
  readonly staleEquivalents: readonly Equivalent[];
}

const PASSING: ReadonlySet<Status> = new Set(['Killed', 'Timeout']);
const EXCUSABLE: ReadonlySet<Status> = new Set(['Survived', 'NoCoverage']);

const inScope = (scope: readonly LineRange[], file: string, line: number): boolean =>
  scope.some((range) => range.file === file && range.from <= line && line <= range.to);

export function judge(mutants: readonly Mutant[], scope: readonly LineRange[], declared: readonly Equivalent[]): Verdict {
  const scoped = mutants.filter((mutant) => inScope(scope, mutant.file, mutant.line));
  const open = scoped.filter((mutant) => !PASSING.has(mutant.status));
  const isDeclared = (mutant: Mutant) => EXCUSABLE.has(mutant.status) && declared.some((equivalent) => sameMutant(equivalent, mutant));
  return {
    tested: scoped.length,
    failures: open.filter((mutant) => !isDeclared(mutant)),
    equivalents: open.filter(isDeclared),
    staleEquivalents: declared.filter((equivalent) => inScope(scope, equivalent.file, equivalent.line) && !open.some((mutant) => isDeclared(mutant) && sameMutant(equivalent, mutant))),
  };
}

const SHOWN_TESTS = 5;

const specOf = (testId: string): string => testId.replace(/^dist\/(.*)\.spec\.js > /, '$1.spec.ts > ');

const WHY: Readonly<Record<Status, string>> = {
  Survived: 'every covering test still passed with this change',
  NoCoverage: 'no test runs this line',
  CompileError: 'the mutant did not build, so no test judged it',
  RuntimeError: 'the test runner errored on this mutant, so no test judged it',
  Ignored: 'Stryker ignored this mutant, so no test judged it',
  Pending: 'Stryker never ran this mutant',
  Killed: 'a test failed',
  Timeout: 'the tests never finished',
};

export const EQUIVALENTS_PATH = 'tools/mutants/equivalent.allow';

export function describeFailure(mutant: Mutant): string[] {
  const covering = mutant.coveredBy.map(specOf);
  const tests = covering.length === 0 ? ['  covering tests: none'] : ['  covering tests:', ...covering.slice(0, SHOWN_TESTS).map((test) => `    ${test}`)];
  if (covering.length > SHOWN_TESTS) tests.push(`    and ${covering.length - SHOWN_TESTS} more`);
  return [
    `${mutant.file}:${mutant.line} ${mutant.mutator} ${mutant.original} → ${mutant.replacement}`,
    `  ${mutant.status}: ${WHY[mutant.status]}.`,
    ...tests,
    `  fix: add a test that fails on this change, or, if no behaviour changes, declare it in ${EQUIVALENTS_PATH} with a reason:`,
    `    ${entryFor(mutant, '<why no behaviour changes>')}`,
  ];
}

export function describeVerdict(verdict: Verdict): string[] {
  const stale = verdict.staleEquivalents.map(
    (equivalent) => `${EQUIVALENTS_PATH}:${equivalent.declaredAt}: ${equivalent.file}:${equivalent.line} ${equivalent.mutator} ${JSON.stringify(equivalent.replacement)} no longer matches a surviving mutant: delete the entry.`,
  );
  const lines = [...verdict.failures.flatMap((mutant) => [...describeFailure(mutant), '']), ...stale];
  const problems = verdict.failures.length + verdict.staleEquivalents.length;
  const summary = `mutants: ${verdict.tested} tested, ${verdict.failures.length} not killed, ${verdict.equivalents.length} declared equivalent, ${verdict.staleEquivalents.length} stale ${verdict.staleEquivalents.length === 1 ? 'entry' : 'entries'}`;
  return [...lines, problems === 0 ? `${summary}: ok` : summary];
}
