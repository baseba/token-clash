import type { Diagnostic } from './check.js';
import { isRuleName } from './registry.js';
import { TOOL, ToolError } from './tool.js';

export interface Entry {
  line: string;
  notes: string[];
}

const HEADER = [`# Existing debt suppressed by \`${TOOL} --allow\`. A \`#\` line just above an entry says why it stays.`, '# Fixing an entry never fails; a finding not listed here fails.'];

export const entryOf = (diagnostic: Diagnostic): string => `${diagnostic.rule} ${diagnostic.key}`;

export function parseAllow(text: string, path: string): Entry[] {
  const entries: Entry[] = [];
  let notes: string[] = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    if (line === '') {
      notes = [];
      return;
    }
    if (line.startsWith('#')) {
      if (!HEADER.includes(line)) notes.push(line);
      return;
    }
    const space = line.indexOf(' ');
    const rule = space === -1 ? line : line.slice(0, space);
    const key = space === -1 ? '' : line.slice(space + 1).trim();
    if (!isRuleName(rule) || key === '') throw new ToolError(`${path}:${index + 1}: invalid allowlist entry`);
    entries.push({ line: `${rule} ${key}`, notes });
    notes = [];
  });
  return entries;
}

export function allowText(diagnostics: Diagnostic[], previous: Entry[]): string {
  const notesOf = new Map(previous.map((entry) => [entry.line, entry.notes]));
  const lines = [...new Set(diagnostics.map(entryOf))].sort();
  return [...HEADER, ...lines.flatMap((line) => [...(notesOf.get(line) ?? []), line]), ''].join('\n');
}

export function unusedEntries(entries: Entry[], diagnostics: Diagnostic[]): string[] {
  const current = new Set(diagnostics.map(entryOf));
  return entries.map((entry) => entry.line).filter((line) => !current.has(line));
}
