import { execFileSync } from 'node:child_process';
import { COMMIT_START, type PullRequestChanges, SUBJECT_START, UnreadableGitOutput, parseChanges } from './changes.js';
import { RULES } from './rules.js';

export const TOOL = 'pr-rules';

export interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

export interface Environment {
  PR_TITLE?: string;
  PR_BASE?: string;
  PR_HEAD?: string;
}

class MissingVariable extends Error {}

export function report(changes: PullRequestChanges): Run {
  const violations = RULES.flatMap((rule) => rule.check(changes).map((message) => `error[${rule.name}]: ${message}`));
  const count = violations.length;
  const summary = count === 0 ? `${TOOL}: ok` : `${TOOL}: ${count} ${count === 1 ? 'error' : 'errors'}`;
  return { code: count === 0 ? 0 : 1, stdout: [...violations.flatMap((violation) => [violation, '']), summary, ''].join('\n'), stderr: '' };
}

function required(environment: Environment, name: 'PR_TITLE' | 'PR_BASE'): string {
  const value = environment[name];
  if (value === undefined || value.trim() === '') throw new MissingVariable(`${name} is not set: CI passes the pull request's ${name === 'PR_TITLE' ? 'title' : 'base commit'} in it`);
  return value;
}

function readChanges(environment: Environment, directory: string): PullRequestChanges {
  const git = (args: string[]) => execFileSync('git', args, { cwd: directory, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const base = required(environment, 'PR_BASE');
  const head = environment.PR_HEAD ?? 'HEAD';
  return parseChanges({
    title: required(environment, 'PR_TITLE'),
    nameStatus: git(['diff', '--name-status', '-z', '-M', `${base}...${head}`]),
    log: git(['log', '--no-merges', '--no-renames', '--reverse', '-z', '--name-status', `--format=${COMMIT_START}%H${SUBJECT_START}%s`, `${base}..${head}`]),
  });
}

export function run(environment: Environment, directory: string): Run {
  try {
    return report(readChanges(environment, directory));
  } catch (error) {
    const known = error instanceof MissingVariable || error instanceof UnreadableGitOutput;
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
    return { code: 2, stdout: '', stderr: `${TOOL}: ${known ? '' : 'internal error: '}${message}\n` };
  }
}
