import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { ImportGraph, hasRuntimeCode } from './import-graph.js';

const root = mkdtempSync(join(tmpdir(), 'import-graph-'));
after(() => rmSync(root, { recursive: true, force: true }));

const FILES: Record<string, string> = {
  'src/a/domain/rule.ts': `export const rule = 1;`,
  'src/a/domain/service.ts': `import { rule } from './rule.js';\nexport const service = rule;`,
  'src/a/index.ts': `export { service } from './domain/service.js';`,
  'src/a/domain/rule.spec.ts': `import { rule } from './rule.js';`,
  'src/a/far.spec.ts': `import { service } from './index.js';`,
  'src/a/types.spec.ts': `import type { rule } from './domain/rule.js';\nimport { type service } from './domain/service.js';`,
  'src/a/lazy.spec.ts': `const loaded = await import('./domain/rule.js');`,
  'src/b/other.spec.ts': `import { readFileSync } from 'node:fs';`,
};
for (const [path, text] of Object.entries(FILES)) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

test('the specs of a file are those whose runtime imports reach it, the closest first', () => {
  assert.deepEqual(ImportGraph.read(root, 'src').specsReaching(['src/a/domain/rule.ts']), ['src/a/domain/rule.spec.ts', 'src/a/lazy.spec.ts', 'src/a/far.spec.ts']);
});

test('a type-only import loads nothing, so it does not select the spec', () => {
  assert.deepEqual(ImportGraph.read(root, 'src').specsReaching(['src/a/domain/service.ts']), ['src/a/far.spec.ts']);
});

test('a file has runtime code unless every statement in it is a type, an interface or a type-only import or export', () => {
  assert.equal(hasRuntimeCode("import type { A } from './a.js';\nexport type B = A;\nexport interface C { b: B }\nexport type { A };\n"), false);
  assert.equal(hasRuntimeCode('type A = 1;\ninterface B { a: A }\ndeclare const c: B;\n'), false);
  assert.equal(hasRuntimeCode('export type B = 1;\nexport const one = 1;\n'), true);
  assert.equal(hasRuntimeCode('const one = 1;\n'), true);
  assert.equal(hasRuntimeCode("import './side-effect.js';\n"), true);
  assert.equal(hasRuntimeCode('export enum Side { Left }\n'), true);
});
