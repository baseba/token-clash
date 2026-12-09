import { z } from 'zod';
import { Chunk, type Plan } from './plan.js';
import { type LineRange, type Mutant, SHOWN_TESTS, STATUSES, type Verdict, inScope } from './verdict.js';

const Count = z.number().int().nonnegative();

const Statuses = z.record(z.enum(STATUSES), Count);

const FileCounts = z.object({ statuses: Statuses, declaredEquivalent: Count });

const OpenMutant = z.object({
  file: z.string(),
  line: z.number().int().positive(),
  span: z.string(),
  status: z.enum(STATUSES),
  mutator: z.string(),
  original: z.string(),
  replacement: z.string(),
  coveringTests: Count,
  coveredBy: z.array(z.string()),
});

const StaleEntry = z.object({ file: z.string(), span: z.string(), mutator: z.string(), replacement: z.string(), declaredAt: z.number().int().positive() });

export const ChunkSummary = z.object({ files: z.record(z.string(), FileCounts), open: z.array(OpenMutant), stale: z.array(StaleEntry) });

export type ChunkSummary = z.infer<typeof ChunkSummary>;

const RunSummary = ChunkSummary.extend({ commit: z.string(), reuseAllowed: z.boolean(), missing: z.array(Chunk) });

type RunSummary = z.infer<typeof RunSummary>;

type FileCounts = z.infer<typeof FileCounts>;

type Place = { readonly file: string; readonly span: string; readonly mutator: string; readonly replacement: string };

const spanStart = (span: string): number => Number(span.slice(0, span.indexOf(':')));

const byPlace = (first: Place, second: Place): number =>
  first.file.localeCompare(second.file) ||
  spanStart(first.span) - spanStart(second.span) ||
  first.span.localeCompare(second.span) ||
  first.mutator.localeCompare(second.mutator) ||
  first.replacement.localeCompare(second.replacement);

const noCounts = (): FileCounts => ({ statuses: Statuses.parse(Object.fromEntries(STATUSES.map((status) => [status, 0]))), declaredEquivalent: 0 });

export function summarize(mutants: readonly Mutant[], scope: readonly LineRange[], verdict: Verdict): ChunkSummary {
  const files: Record<string, FileCounts> = {};
  for (const mutant of mutants.filter((candidate) => inScope(scope, candidate.file, candidate.line))) {
    const counts = files[mutant.file] ?? noCounts();
    files[mutant.file] = { ...counts, statuses: { ...counts.statuses, [mutant.status]: counts.statuses[mutant.status] + 1 } };
  }
  for (const mutant of verdict.equivalents) {
    const counts = files[mutant.file] ?? noCounts();
    files[mutant.file] = { ...counts, declaredEquivalent: counts.declaredEquivalent + 1 };
  }
  const open = verdict.failures.map(({ file, line, span, status, mutator, original, replacement, coveredBy }) => ({
    file,
    line,
    span,
    status,
    mutator,
    original,
    replacement,
    coveringTests: coveredBy.length,
    coveredBy: coveredBy.slice(0, SHOWN_TESTS),
  }));
  const stale = verdict.staleEquivalents.map(({ file, span, mutator, replacement, declaredAt }) => ({ file, span, mutator, replacement, declaredAt }));
  return { files, open: open.sort(byPlace), stale: stale.sort(byPlace) };
}

function addCounts(total: FileCounts, counts: FileCounts): FileCounts {
  return {
    statuses: Statuses.parse(Object.fromEntries(STATUSES.map((status) => [status, total.statuses[status] + counts.statuses[status]]))),
    declaredEquivalent: total.declaredEquivalent + counts.declaredEquivalent,
  };
}

type RunOrigin = { readonly commit: string; readonly reuseAllowed: boolean };

export function mergeRun(plan: Plan, written: ReadonlyMap<string, ChunkSummary>, { commit, reuseAllowed }: RunOrigin): RunSummary {
  const chunks = plan.flatMap((leg) => leg.chunks);
  const summaries = chunks.flatMap((chunk) => written.get(chunk.name) ?? []);
  const files: Record<string, FileCounts> = {};
  for (const [file, counts] of summaries.flatMap((summary) => Object.entries(summary.files))) files[file] = addCounts(files[file] ?? noCounts(), counts);
  return {
    commit,
    reuseAllowed,
    files: Object.fromEntries(Object.entries(files).sort(([first], [second]) => first.localeCompare(second))),
    open: summaries.flatMap((summary) => summary.open).sort(byPlace),
    stale: summaries.flatMap((summary) => summary.stale).sort(byPlace),
    missing: chunks.filter((chunk) => !written.has(chunk.name)),
  };
}
