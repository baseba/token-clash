import { registerHooks } from 'node:module';
import { relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FILE_SCOPE, HOOKS } from './session.js';

const SHIM_SCHEME = 'stryker-node-test-shim:';
const SESSION_URL = new URL('./session.js', import.meta.url).href;
const RUNNER_DIRECTORY = new URL('.', import.meta.url).href;

export const specFileOfLocation = (location: string): string | undefined =>
  location.startsWith(SHIM_SCHEME) ? decodeURIComponent(location.slice(SHIM_SCHEME.length)) : undefined;

const withoutQuery = (url: string): string => url.split('?')[0];

function shimSource(file: string): string {
  const name = JSON.stringify(file);
  return [
    `import * as nodeTest from 'node:test';`,
    `import { session } from ${JSON.stringify(SESSION_URL)};`,
    `export function test(...args) { return nodeTest.test(...session.testArguments(${name}, args)); }`,
    `test.skip = nodeTest.test.skip;`,
    `test.todo = nodeTest.test.todo;`,
    `export const it = test;`,
    ...HOOKS.map((hook) => `export function ${hook}(...args) { session.hook(${name}, '${hook}', args); }`),
    `export const mock = nodeTest.mock;`,
    `export default test;`,
    '',
  ].join('\n');
}

function specBodySource(file: string, source: string): string {
  const scope = JSON.stringify(`${FILE_SCOPE}${file}`);
  return `(globalThis.__stryker__ ??= {}).currentTestId = ${scope};${source}\n;globalThis.__stryker__.currentTestId = undefined;\n`;
}

export class ModuleRounds {
  private round = 0;
  private readonly root: string;
  private readonly specs: ReadonlyMap<string, string>;

  constructor(directory: string, specFiles: readonly string[]) {
    this.root = pathToFileURL(directory).href + '/';
    this.specs = new Map(specFiles.map((file) => [pathToFileURL(file).href, relative(directory, file)]));
  }

  install(): void {
    registerHooks({
      resolve: (specifier, context, nextResolve) => {
        const spec = context.parentURL === undefined ? undefined : this.specs.get(withoutQuery(context.parentURL));
        if (specifier === 'node:test' && spec !== undefined) return { url: `${SHIM_SCHEME}${encodeURIComponent(spec)}`, shortCircuit: true };
        const resolved = nextResolve(specifier, context);
        return this.reloads(resolved.url) ? { ...resolved, url: `${resolved.url}?round=${this.round}` } : resolved;
      },
      load: (url, context, nextLoad) => {
        const shimmed = specFileOfLocation(url);
        if (shimmed !== undefined) return { format: 'module', source: shimSource(shimmed), shortCircuit: true };
        const loaded = nextLoad(url, context);
        const spec = this.specs.get(withoutQuery(url));
        if (spec === undefined || loaded.source === undefined) return loaded;
        return { ...loaded, source: specBodySource(spec, typeof loaded.source === 'string' ? loaded.source : new TextDecoder().decode(loaded.source)) };
      },
    });
  }

  startRound(): void {
    this.round += 1;
  }

  private reloads(url: string): boolean {
    return url.startsWith(this.root) && !url.startsWith(RUNNER_DIRECTORY) && !url.includes('?') && !url.includes('/node_modules/');
  }
}
