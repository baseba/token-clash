import type { LineRange } from './verdict.js';

const DOMAIN_SOURCE = /^src\/(?:[^/]+\/)*domain\/(?:[^/]+\/)*[^/]+\.ts$/;
const HUNK = /^@@ -\d+(?:,\d+)? \+(?<start>\d+)(?:,(?<count>\d+))? @@/;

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

export function changedDomainLines(unifiedDiff: string): LineRange[] {
  const ranges: LineRange[] = [];
  let file: string | undefined;
  for (const line of unifiedDiff.split('\n')) {
    if (line.startsWith('diff --git ')) file = undefined;
    else if (line.startsWith('+++ ')) {
      const path = line.slice(4);
      if (path.startsWith('"')) throw new UnreadableDiff(`a quoted path in the diff: ${path}`);
      file = path.startsWith('b/') && isDomainSource(path.slice(2)) ? path.slice(2) : undefined;
    } else if (line.startsWith('@@') && file !== undefined) {
      const groups = HUNK.exec(line)?.groups;
      if (groups === undefined) throw new UnreadableDiff(`an unreadable hunk header: ${line}`);
      const from = Number(groups.start);
      const count = groups.count === undefined ? 1 : Number(groups.count);
      if (count > 0) ranges.push({ file, from, to: from + count - 1 });
    }
  }
  return merged([...ranges].sort((a, b) => a.file.localeCompare(b.file) || a.from - b.from));
}
