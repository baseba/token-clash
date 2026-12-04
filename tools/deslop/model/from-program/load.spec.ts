import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { emptyDirectory, project } from '../../testing/workspace.js';
import { ToolError } from '../../tool.js';
import { DEFAULT_TARGET, type Target, loadProject } from './load.js';

const QUEUE = 'export const LIMIT = 4;\n';

const MIXED = { 'src/queue.ts': QUEUE, 'src/queue.spec.ts': QUEUE, 'src/test/helper.ts': QUEUE, 'tools/check.ts': QUEUE };

function failure(directory: string, target: Target = DEFAULT_TARGET): string {
  try {
    loadProject(directory, target);
  } catch (error) {
    assert.ok(error instanceof ToolError, String(error));
    return error.message;
  }
  return 'loaded';
}

test('only the code under src that is not a spec is read', () => {
  const loaded = loadProject(project(MIXED));
  assert.deepEqual(
    loaded.sources.map((source) => source.path),
    ['src/queue.ts'],
  );
});

test('outside a TypeScript project nothing is loaded', () => {
  assert.equal(failure(emptyDirectory()), 'not inside a TypeScript project');
});

test('a tsconfig that cannot be read as one is an error', () => {
  const unparsed = project({ 'src/queue.ts': QUEUE, 'tsconfig.json': '{ "include": [' });
  assert.ok(failure(unparsed).startsWith(`${join(unparsed, 'tsconfig.json')}: `), failure(unparsed));
  const wrong = project({ 'src/queue.ts': QUEUE, 'tsconfig.json': '{ "compilerOptions": { "target": "ES1" }, "include": ["src/**/*.ts"] }' });
  assert.ok(failure(wrong).startsWith(`${join(wrong, 'tsconfig.json')}: Argument for '--target' option must be:`), failure(wrong));
});

test('a tsconfig that matches no source file is an error', () => {
  const unmatched = project({ 'tools/check.ts': QUEUE });
  assert.ok(failure(unmatched).startsWith(`${join(unmatched, 'tsconfig.json')}: No inputs were found in config file`), failure(unmatched));
  const everywhere = '{ "compilerOptions": { "noEmit": true, "types": [] }, "include": ["**/*.ts"] }';
  const outside = project({ 'tools/check.ts': QUEUE, 'src/queue.spec.ts': QUEUE, 'tsconfig.json': everywhere });
  assert.equal(failure(outside), `${join(outside, 'tsconfig.json')}: no source files under src/`);
});

const WEB = { project: 'tsconfig.web.json', package: 'web' };

const JSX = '{ "compilerOptions": { "jsx": "preserve", "moduleResolution": "bundler", "module": "ESNext", "noEmit": true, "types": [] }, "include": ["web/**/*", "vite.config.ts"] }';

const SOLID = {
  'tsconfig.web.json': JSX,
  'web/App.tsx': 'export const App = () => <main />;\n',
  'web/App.spec.tsx': QUEUE,
  'web/pages/home.setup.tsx': QUEUE,
  'web/lib/format.ts': QUEUE,
  'vite.config.ts': QUEUE,
  'src/queue.ts': QUEUE,
};

test('a given tsconfig is read for its package, TSX included and tests and setups left out', () => {
  const loaded = loadProject(project(SOLID), WEB);
  assert.equal(loaded.packageName, 'web');
  assert.deepEqual(
    loaded.sources.map((source) => source.path),
    ['web/App.tsx', 'web/lib/format.ts'],
  );
});

test('without a target the nearest tsconfig.json is read for src', () => {
  const directory = project(SOLID);
  assert.deepEqual(DEFAULT_TARGET, { project: undefined, package: 'src' });
  const nested = loadProject(join(directory, 'web', 'lib'));
  assert.equal(nested.packageName, 'src');
  assert.deepEqual(
    nested.sources.map((source) => source.path),
    ['src/queue.ts'],
  );
});

test('a given tsconfig is resolved from the directory, never searched upward', () => {
  const directory = project(SOLID);
  assert.equal(loadProject(directory, { ...WEB, project: join(directory, 'tsconfig.web.json') }).sources.length, 2);
  assert.equal(failure(join(directory, 'web'), WEB), 'tsconfig.web.json: no such file');
  assert.equal(failure(directory, { ...WEB, project: 'web' }), 'web: no such file');
});
