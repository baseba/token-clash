import { execFileSync } from 'node:child_process';
import type { LineRange } from './verdict.js';

const DOMAIN_SOURCE = /^src\/(?:[^/]+\/)*domain\/(?:[^/]+\/)*[^/]+\.ts$/;
const HUNK = /^@@ -\d+(?:,(?<removed>\d+))? \+(?<start>\d+)(?:,(?<added>\d+))? @@/;

export const isDomainSource = (path: string): boolean => DOMAIN_SOURCE.test(path) && !path.endsWith('.spec.ts');

export class UnreadableDiff extends Error {}

function merged(ranges: readonly LineRange[]): LineRange[] {
  const result: LineRange[] = [];
  for (const range of ranges) {
    const last = result.at(-1);
    if (last !== undefined && last.file === range.file && range.from <= last.to + 1) result[result.length - 1] = { ...last, to: Math.max(last.to, range.to) };
    else result.push(range);
  }
  return result;
}

function newPath(line: string): string | undefined {
  const path = line.slice(4).replace(/\t$/, '');
  if (path.startsWith('"')) throw new UnreadableDiff(`a quoted path in the diff: ${path}`);
  return path.startsWith('b/') ? path.slice(2) : undefined;
}

export function changedDomainLines(unifiedDiff: string): LineRange[] {
  const ranges: LineRange[] = [];
  let file: string | undefined;
  let removing = 0;
  let adding = 0;
  for (const line of unifiedDiff.split('\n')) {
    if (line.startsWith('\\')) continue;
    if (removing > 0 || adding > 0) {
      if (line.startsWith('-') && removing > 0) removing -= 1;
      else if (line.startsWith('+') && adding > 0) adding -= 1;
      else throw new UnreadableDiff(`a line that does not fit its hunk: ${line}`);
      continue;
    }
    if (line.startsWith('diff --git ')) file = undefined;
    else if (line.startsWith('+++ ')) file = newPath(line);
    else if (line.startsWith('@@')) {
      const groups = HUNK.exec(line)?.groups;
      if (groups === undefined) throw new UnreadableDiff(`an unreadable hunk header: ${line}`);
      removing = groups.removed === undefined ? 1 : Number(groups.removed);
      adding = groups.added === undefined ? 1 : Number(groups.added);
      const from = Number(groups.start);
      if (file !== undefined && isDomainSource(file) && adding > 0) ranges.push({ file, from, to: from + adding - 1 });
    }
  }
  if (removing > 0 || adding > 0) throw new UnreadableDiff('the diff ends inside a hunk');
  return merged([...ranges].sort((a, b) => a.file.localeCompare(b.file) || a.from - b.from));
}

export const changedLinesSince = (directory: string, base: string): LineRange[] =>
  changedDomainLines(
    execFileSync('git', ['-c', 'core.quotePath=false', 'diff', '--unified=0', '--no-color', '--no-ext-diff', '--find-renames', '--src-prefix=a/', '--dst-prefix=b/', `${base}...HEAD`, '--', ':(glob)src/**/domain/**/*.ts'], {
      cwd: directory,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    }),
  );
