import { mock, type TestContext } from 'node:test';
import type { MutantCoverage } from '@stryker-mutator/api/core';

export interface StrykerGlobal {
  activeMutant?: string;
  currentTestId?: string;
  mutantCoverage?: MutantCoverage;
  hitCount?: number;
  hitLimit?: number;
}

declare global {
  var __stryker__: StrykerGlobal | undefined;
}

export const stryker = (): StrykerGlobal => (globalThis.__stryker__ ??= {});

export const FILE_SCOPE = 'file:';

export const testId = (file: string, name: string): string => `${file} > ${name}`;

export const HOOKS = ['before', 'after', 'beforeEach', 'afterEach'] as const;
type HookKind = (typeof HOOKS)[number];

type Body = (this: unknown, context: TestContext, ...rest: unknown[]) => unknown;

const isBody = (value: unknown): value is Body => typeof value === 'function';

const skipsTheTest = (value: unknown): boolean => typeof value === 'object' && value !== null && 'skip' in value && Boolean(value.skip);

class SpecFile {
  readonly hooks: Record<HookKind, Body[]> = { before: [], after: [], beforeEach: [], afterEach: [] };
  registered = 0;
  finished = 0;
  started = false;

  constructor(readonly name: string) {}

  async runHooks(kind: HookKind, context: TestContext, scope: string): Promise<void> {
    const previous = stryker().currentTestId;
    stryker().currentTestId = scope;
    try {
      for (const hook of this.hooks[kind]) await hook.call(undefined, context);
    } finally {
      stryker().currentTestId = previous;
    }
  }
}

class Session {
  private selected: ReadonlySet<string> | undefined;
  private bail = false;
  private failed = false;
  private files = new Map<string, SpecFile>();

  startRound(selected: ReadonlySet<string> | undefined, bail: boolean): void {
    this.selected = selected;
    this.bail = bail;
    this.failed = false;
    this.files = new Map();
  }

  hook(name: string, kind: HookKind, args: unknown[]): void {
    const body = args[0];
    if (isBody(body)) this.file(name).hooks[kind].push(body);
  }

  testArguments(name: string, given: unknown[]): unknown[] {
    const index = given.findLastIndex(isBody);
    const body = given[index];
    if (!isBody(body) || given.some(skipsTheTest)) return given;
    const args = typeof given[0] === 'string' ? given : [body.name || '<anonymous>', ...given];
    const file = this.file(name);
    file.registered += 1;
    const id = testId(name, String(args[0]));
    const session = this;
    const wrapped = async function (this: unknown, context: TestContext, ...rest: unknown[]): Promise<void> {
      try {
        await session.runSelected(file, id, context, () => body.call(this, context, ...rest));
      } finally {
        await session.finish(file, context);
      }
    };
    return args.with(args.indexOf(body), wrapped);
  }

  private file(name: string): SpecFile {
    const known = this.files.get(name);
    if (known !== undefined) return known;
    const file = new SpecFile(name);
    this.files.set(name, file);
    return file;
  }

  private async runSelected(file: SpecFile, id: string, context: TestContext, body: () => unknown): Promise<void> {
    if (this.selected !== undefined && !this.selected.has(id)) return context.skip('does not cover the mutant');
    if (this.bail && this.failed) return context.skip('an earlier test already killed the mutant');
    try {
      if (!file.started) {
        file.started = true;
        await file.runHooks('before', context, `${FILE_SCOPE}${file.name}`);
      }
      await file.runHooks('beforeEach', context, id);
      stryker().currentTestId = id;
      try {
        await body();
      } finally {
        stryker().currentTestId = undefined;
        await file.runHooks('afterEach', context, id);
      }
    } catch (error) {
      this.failed = true;
      throw error;
    }
  }

  private async finish(file: SpecFile, context: TestContext): Promise<void> {
    file.finished += 1;
    if (file.finished !== file.registered) return;
    try {
      if (file.started) await file.runHooks('after', context, `${FILE_SCOPE}${file.name}`);
    } finally {
      mock.reset();
    }
  }
}

export const session = new Session();
