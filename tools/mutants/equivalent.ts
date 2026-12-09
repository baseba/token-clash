export interface Equivalent {
  readonly file: string;
  readonly line: number;
  readonly span: string;
  readonly mutator: string;
  readonly replacement: string;
  readonly reason: string;
  readonly declaredAt: number;
}

export interface MutantKey {
  readonly file: string;
  readonly line: number;
  readonly span: string;
  readonly mutator: string;
  readonly replacement: string;
}

export class UnreadableEquivalents extends Error {}

const ENTRY = /^(?<file>[^\s:]+):(?<span>(?<line>\d+):\d+-\d+:\d+) (?<mutator>\w+) (?<replacement>"(?:[^"\\]|\\.)*") (?<reason>\S.*)$/;

export const FORMAT = '<file>:<line>:<column>-<end line>:<end column> <mutator> <replacement as a JSON string> <reason>';

function parseReplacement(text: string, where: string): string {
  const replacement: unknown = JSON.parse(text);
  if (typeof replacement !== 'string') throw new UnreadableEquivalents(`${where}: the replacement has to be a JSON string`);
  return replacement;
}

export function parseEquivalents(text: string, path: string): Equivalent[] {
  return text.split('\n').flatMap((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return [];
    const where = `${path}:${index + 1}`;
    const groups = ENTRY.exec(line)?.groups;
    if (groups === undefined) throw new UnreadableEquivalents(`${where}: expected ${FORMAT}`);
    const { file = '', span = '', mutator = '', replacement = '', reason = '' } = groups;
    return [{ file, line: Number(groups.line), span, mutator, replacement: parseReplacement(replacement, where), reason, declaredAt: index + 1 }];
  });
}

export const sameMutant = (equivalent: MutantKey, mutant: MutantKey): boolean =>
  equivalent.file === mutant.file && equivalent.span === mutant.span && equivalent.mutator === mutant.mutator && equivalent.replacement === mutant.replacement;

export const entryFor = (mutant: MutantKey, reason: string): string => `${mutant.file}:${mutant.span} ${mutant.mutator} ${JSON.stringify(mutant.replacement)} ${reason}`;
