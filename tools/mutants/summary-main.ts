import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { Plan } from './plan.js';
import { ChunkSummary, mergeRun } from './summary.js';

const Arguments = z.tuple([z.string(), z.string(), z.string(), z.string().regex(/^[0-9a-f]{40}$/), z.enum(['true', 'false'])]);

const parsed = Arguments.safeParse(process.argv.slice(2));
if (!parsed.success) {
  process.stderr.write('usage: npm run mutants:summary -- <plan file> <folder with one summary per chunk> <merged summary file> <commit sha> <true|false: reuse allowed>\n');
  process.exit(2);
}
const [planFile, directory, output, commit, reuse] = parsed.data;
const plan = Plan.parse(JSON.parse(readFileSync(planFile, 'utf8')));
const written = new Map(
  plan
    .flatMap((leg) => leg.chunks)
    .filter((chunk) => existsSync(join(directory, `${chunk.name}.json`)))
    .map((chunk) => [chunk.name, ChunkSummary.parse(JSON.parse(readFileSync(join(directory, `${chunk.name}.json`), 'utf8')))]),
);
const summary = mergeRun(plan, written, { commit, reuseAllowed: reuse === 'true' });
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(summary, null, 2)}\n`);
process.stdout.write(`mutants: merged ${written.size} chunk summaries into ${output}\n`);
for (const chunk of summary.missing) process.stderr.write(`mutants: ${chunk.range} has no summary, so the merged one leaves it out\n`);
if (summary.missing.length > 0) process.exitCode = 1;
