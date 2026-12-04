import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { allowText, entryOf, parseAllow, refuseUnknownRules, unusedEntries } from './allow.js';
import { type Diagnostic, check } from './check.js';
import { loadProjects } from './project.js';
import { RULE_NAMES } from './registry.js';
import { TOOL, ToolError } from './tool.js';

export interface Options {
  allow: string | undefined;
  updateAllow: string | undefined;
}

export interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

export class UsageError extends Error {}

const FLAGS = ['--allow', '--update-allow'] as const;

type Flag = (typeof FLAGS)[number];

const isFlag = (word: string): word is Flag => (FLAGS as readonly string[]).includes(word);

export function usage(): string {
  return `usage: ${TOOL} [--allow <path>] [--update-allow <path>]

Runs the deterministic checks (${RULE_NAMES.join(', ')})
on the production code of src/ (tsconfig.json) and web/ (tsconfig.web.json).

options:
  --allow <path>               suppress listed existing debt; new findings still fail
  --update-allow <path>        write current findings to <path>, keeping the notes of entries that stay

A flag's value is the next word, or follows \`=\`: \`--allow=<path>\`.
`;
}

export function parseArguments(words: string[]): Options {
  const options: Options = { allow: undefined, updateAllow: undefined };
  const given = new Set<Flag>();
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const equals = word.indexOf('=');
    const flag = equals === -1 ? word : word.slice(0, equals);
    if (!isFlag(flag)) throw new UsageError(`unexpected argument '${word}'`);
    if (given.has(flag)) throw new UsageError(`'${flag}' cannot be given more than once`);
    given.add(flag);
    const next = words[i + 1];
    const follows = equals === -1 && next !== undefined && !next.startsWith('-');
    if (equals === -1 && !follows) throw new UsageError(`'${flag}' needs a value`);
    const value = follows ? next : word.slice(equals + 1);
    if (value === '') throw new UsageError(`'${flag}' needs a value`);
    if (follows) i += 1;
    if (flag === '--allow') options.allow = value;
    else options.updateAllow = value;
  }
  if (options.allow !== undefined && options.updateAllow !== undefined) throw new UsageError("'--allow' and '--update-allow' cannot be given together");
  return options;
}

const firstLine = (error: unknown): string => (error instanceof Error ? error.message : String(error)).split('\n')[0];

function readText(path: string, shown: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new ToolError(`${shown}: ${firstLine(error)}`);
  }
}

function writeText(path: string, shown: string, text: string): void {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  } catch (error) {
    throw new ToolError(`${shown}: ${firstLine(error)}`);
  }
}

function render(diagnostics: Diagnostic[], unused: string[], allowPath: string | undefined): string {
  const lines = diagnostics.flatMap((diagnostic) => [`error[${diagnostic.rule}]: ${diagnostic.message}`, `  --> ${diagnostic.file}:${diagnostic.line}:${diagnostic.column}`, `  = allow: ${entryOf(diagnostic)}`, '']);
  if (unused.length > 0) {
    const [noun, verb] = unused.length === 1 ? ['entry', 'matches'] : ['entries', 'match'];
    lines.push(`note: ${unused.length} allowed ${noun} in ${allowPath} no longer ${verb} a finding (run \`node dist/tools/checks/main.js --update-allow ${allowPath}\` to tighten it):`);
    lines.push(...unused.map((line) => `  ${line}`), '');
  }
  const count = diagnostics.length;
  lines.push(count === 0 ? `${TOOL}: ok` : `${TOOL}: ${count} ${count === 1 ? 'error' : 'errors'}`);
  return `${lines.join('\n')}\n`;
}

function execute(options: Options, directory: string): Run {
  const all = check(loadProjects(directory));
  if (options.updateAllow !== undefined) {
    const target = resolve(directory, options.updateAllow);
    const previous = existsSync(target) ? parseAllow(readText(target, options.updateAllow), options.updateAllow) : [];
    writeText(target, options.updateAllow, allowText(all, previous));
    return { code: 0, stdout: '', stderr: `${TOOL}: wrote ${all.length} entries to ${options.updateAllow}\n` };
  }
  const entries = options.allow === undefined ? [] : parseAllow(readText(resolve(directory, options.allow), options.allow), options.allow);
  if (options.allow !== undefined) refuseUnknownRules(entries, options.allow);
  const allowed = new Set(entries.map((entry) => entry.line));
  const reported = all.filter((diagnostic) => !allowed.has(entryOf(diagnostic)));
  return { code: reported.length === 0 ? 0 : 1, stdout: render(reported, unusedEntries(entries, all), options.allow), stderr: '' };
}

export function failed(error: unknown): Run {
  if (error instanceof UsageError) return { code: 2, stdout: '', stderr: `${TOOL}: ${error.message}\n${usage()}` };
  if (error instanceof ToolError) return { code: 2, stdout: '', stderr: `${TOOL}: ${error.message}\n` };
  return { code: 2, stdout: '', stderr: `${TOOL}: internal error: ${firstLine(error)}\n` };
}

export function run(words: string[], directory: string): Run {
  if (words.length === 1 && ['-h', '--help', 'help'].includes(words[0])) return { code: 0, stdout: usage(), stderr: '' };
  try {
    return execute(parseArguments(words), directory);
  } catch (error) {
    return failed(error);
  }
}
