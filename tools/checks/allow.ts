import type { Diagnostic } from './check.js';
import { isRuleName } from './registry.js';
import { TOOL, ToolError } from './tool.js';

export interface Entry {
  rule: string;
  line: string;
  notes: string[];
  lineNumber: number;
}

const HEADER = [
  `# Existing debt suppressed by \`${TOOL} --allow\`. A finding not listed here fails.`,
  '# An entry with no finding only warns, and still covers a new finding with its key until `--update-allow` drops it.',
  '# A `#` line just above an entry says why it stays, and passes to the next entry of the same rule when that one goes.',
  '',
];

export const entryOf = (diagnostic: Diagnostic): string => `${diagnostic.rule} ${diagnostic.key}`;

export function parseAllow(text: string, path: string): Entry[] {
  const entries: Entry[] = [];
  let notes: string[] = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (line === '') notes = [];
    else if (line.startsWith('#')) notes.push(line);
    else {
      const space = line.indexOf(' ');
      const rule = space === -1 ? line : line.slice(0, space);
      const key = space === -1 ? '' : line.slice(space + 1).trim();
      if (key === '') throw new ToolError(`${path}:${index + 1}: invalid allowlist entry`);
      entries.push({ rule, line: `${rule} ${key}`, notes, lineNumber: index + 1 });
      notes = [];
    }
  });
  return entries;
}

export function refuseUnknownRules(entries: Entry[], path: string): void {
  const unknown = entries.find((entry) => !isRuleName(entry.rule));
  if (unknown !== undefined) throw new ToolError(`${path}:${unknown.lineNumber}: no rule named '${unknown.rule}'`);
}

function survivingNotes(previous: Entry[], kept: Set<string>): Map<string, string[]> {
  const notesOf = new Map<string, string[]>();
  const orphaned = new Map<string, string[]>();
  for (const entry of previous) {
    const pending = entry.notes.length > 0 ? entry.notes : (orphaned.get(entry.rule) ?? []);
    if (kept.has(entry.line)) {
      notesOf.set(entry.line, pending);
      orphaned.delete(entry.rule);
    } else orphaned.set(entry.rule, pending);
  }
  return notesOf;
}

export function allowText(diagnostics: Diagnostic[], previous: Entry[]): string {
  const lines = [...new Set(diagnostics.map(entryOf))].sort();
  const notesOf = survivingNotes(previous, new Set(lines));
  return [...HEADER, ...lines.flatMap((line) => [...(notesOf.get(line) ?? []), line]), ''].join('\n');
}

export function unusedEntries(entries: Entry[], diagnostics: Diagnostic[]): string[] {
  const current = new Set(diagnostics.map(entryOf));
  return entries.map((entry) => entry.line).filter((line) => !current.has(line));
}
