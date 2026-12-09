import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { importsOf, readSources, specifiersOf } from '../test/source-files.js';
import { PROJECT_ROOT } from './shared/paths.js';

const sources = readSources();
const layerOf = (file: string) => file.split('/')[1];
const isDomain = (file: string) => layerOf(file) === 'domain' || file.startsWith('shared/');

function projectFiles(dir: string, keep: (name: string) => boolean): string[] {
  return readdirSync(join(PROJECT_ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return projectFiles(path, keep);
    return keep(entry.name) ? [path] : [];
  });
}

test('a domain/ folder never calls Math.random(): the randomness comes in as a parameter', () => {
  const bad = sources.filter(({ file, code }) => isDomain(file) && /Math\.random\s*\(/.test(code)).map(({ file }) => file);
  assert.deepEqual(bad, []);
});

const CLOCK = 'shared/domain/clock.ts';
const webFiles = projectFiles('web', (name) => /\.tsx?$/.test(name));

test('a domain/ folder never reads the wall clock: the time comes in as a parameter, only the clock reads it', () => {
  const wallClock = /\bDate\.now\b|\bperformance\.now\b|\bnew\s+Date\b(?!\s*\(\s*[^\s)])|(?<![\w.$]|new\s+)Date\s*\(/;
  const readsClock = (source: { file: string; code: string }) => wallClock.test(source.code) || importsOf(source).some(({ target }) => target === CLOCK);
  const bad = sources.filter((source) => isDomain(source.file) && source.file !== CLOCK && readsClock(source)).map(({ file }) => file);
  assert.ok(sources.some(({ file, code }) => file === CLOCK && wallClock.test(code)));
  assert.deepEqual(bad, []);
});

test('no catch in src/ or web/ swallows an error with an empty block', () => {
  const emptyCatch = /\bcatch\s*(\([^)]*\))?\s*\{\s*\}/;
  const emptyCatchCallback = /\.catch\(\s*(\([^)]*\)|\w+)\s*=>\s*\{\s*\}\s*\)/;
  const webSources = webFiles.map((file) => ({ file, code: readFileSync(join(PROJECT_ROOT, file), 'utf8') }));
  const bad = [...sources, ...webSources].filter(({ code }) => emptyCatch.test(code) || emptyCatchCallback.test(code)).map(({ file }) => file);
  assert.deepEqual(bad, []);
});

test('domain/ and application/ say no with a DomainError: they never throw anything else', () => {
  const bad = sources
    .filter(({ file }) => ['domain', 'application'].includes(layerOf(file)))
    .flatMap(({ file, code }) => [...code.matchAll(/\bthrow\s+(?:new\s+)?([A-Z]\w*)/g)].filter((m) => m[1] !== 'DomainError').map((m) => `${file} throws ${m[1]}`));
  assert.deepEqual(bad, []);
});

test('only platform/http/ and web/ use the Nest exceptions: everyone else throws a DomainError or an HttpError', () => {
  const bad = sources
    .filter(({ file }) => !file.startsWith('platform/http/') && !file.startsWith('web/'))
    .flatMap(({ file, code }) => [...code.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@nestjs\/common'/g)].flatMap((m) => m[1].split(',').map((name) => name.trim()).filter((name) => /Exception$/.test(name)).map((name) => `${file} imports ${name}`)));
  assert.deepEqual(bad, []);
});

test('every @Body() and @Query() of a controller validates with a schema', () => {
  const decorators = sources.filter(({ file }) => file.endsWith('.controller.ts')).flatMap(({ file, code }) => [...code.matchAll(/@(Body|Query)\(([^)]*)\)/g)].map((m) => ({ file, call: m[0], validated: /\bschema:/.test(m[2]) })));
  assert.ok(decorators.length > 0);
  assert.deepEqual(decorators.filter(({ validated }) => !validated).map(({ file, call }) => `${file}: ${call}`), []);
});

test('a DTO takes the list of an enum from the domain: no z.enum([...]) literal in interface/dto/', () => {
  const bad = sources.filter(({ file, code }) => file.includes('/interface/dto/') && /z\.enum\(\s*\[/.test(code)).map(({ file }) => file);
  assert.deepEqual(bad, []);
});

test('every exported DTO is named in the *-dtos.spec.ts of its folder', () => {
  const dtoFiles = sources.filter(({ file }) => /\/interface\/dto\/[^/]+\.dto\.ts$/.test(file));
  assert.ok(dtoFiles.length > 0);
  const bad = dtoFiles.flatMap(({ file, code }) => {
    const folder = join('src', file, '..');
    const specs = readdirSync(join(PROJECT_ROOT, folder)).filter((name) => name.endsWith('-dtos.spec.ts')).map((name) => readFileSync(join(PROJECT_ROOT, folder, name), 'utf8')).join('\n');
    return [...code.matchAll(/^export const (\w+)/gm)].map((m) => m[1]).filter((name) => !new RegExp(`\\b${name}\\b`).test(specs)).map((name) => `${file}: ${name}`);
  });
  assert.deepEqual(bad, []);
});

function testsReading(code: string, naming: RegExp): string[] {
  const tests = [...code.matchAll(/^([ \t]*)(?:test|it)\([\s\S]*?^\1\}\);?$/gm)].map((m) => m[0]);
  const outside = tests.reduce((rest, body) => rest.replace(body, ''), code);
  const constants = [...outside.matchAll(/^\s*const (\w+)\s*=([^;]*)/gm)].filter((m) => naming.test(m[2])).map((m) => m[1]);
  const reads = (body: string) => naming.test(body) || constants.some((name) => new RegExp(`\\b${name}\\b`).test(body));
  return tests.filter(reads);
}

const SKIP_OPTION = /^\s*(?:test|it)\(\s*(['"`])[\s\S]*?\1\s*,\s*\{[^{}]*\bskip\b\s*[:,}]/;
const CONTEXT_SKIP = /(?<![\w.])(?:t|context)\.skip\(/;
const isSkipGuarded = (body: string) => SKIP_OPTION.test(body) || CONTEXT_SKIP.test(body);

test('a test that reads a folder downloaded at install skips when the folder is missing', () => {
  const downloaded = readFileSync(join(PROJECT_ROOT, '.gitignore'), 'utf8').split('\n').map((line) => /^public\/([\w-]+)\/?$/.exec(line.trim())?.[1]).filter((name) => name !== undefined);
  assert.ok(downloaded.includes('anims'));
  const quote = `['"\`]`;
  const naming = new RegExp(`(?:public/|PUBLIC_DIR\\s*,\\s*${quote}|${quote}public${quote}\\s*,\\s*${quote})(${downloaded.join('|')})(?=[/'"\`])`);
  const testFiles = [...projectFiles('src', (name) => name.endsWith('.spec.ts')), ...projectFiles('tools', (name) => name.endsWith('.spec.ts')), ...projectFiles('test', (name) => /\.(e2e-spec\.ts|test\.js)$/.test(name))];
  const readers = testFiles.flatMap((path) => testsReading(readFileSync(join(PROJECT_ROOT, path), 'utf8'), naming).map((body) => ({ path, body })));
  assert.ok(readers.some(({ path }) => path === join('test', 'web', 'battle-anims.test.js')));
  assert.deepEqual(readers.filter(({ body }) => !isSkipGuarded(body)).map(({ path, body }) => `${path}: ${body.split('\n')[0].trim()}`), []);
});

test('the dependencies are the agreed ones: adding one is a decision, not a side effect', () => {
  const manifest = JSON.parse(readFileSync(join(PROJECT_ROOT, 'package.json'), 'utf8')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
  assert.deepEqual(Object.keys(manifest.dependencies).sort(), ['@nestjs/common', '@nestjs/core', '@nestjs/drizzle', '@nestjs/platform-express', '@nestjs/platform-ws', '@nestjs/websockets', '@resvg/resvg-js', 'drizzle-orm', 'reflect-metadata', 'rxjs', 'ws', 'zod']);
  assert.deepEqual(Object.keys(manifest.devDependencies).sort(), ['@solidjs/router', '@solidjs/testing-library', '@solidjs/vite-plugin', '@solidjs/web', '@stryker-mutator/api', '@stryker-mutator/core', '@types/express', '@types/node', '@types/ws', 'drizzle-kit', 'jsdom', 'solid-js', 'typescript', 'vite', 'vitest']);
});

function foreignImports(dir: string, allowed: RegExp): string[] {
  const modules = readdirSync(join(PROJECT_ROOT, dir)).filter((name) => name.endsWith('.js'));
  return modules.flatMap((name) => {
    const code = readFileSync(join(PROJECT_ROOT, dir, name), 'utf8');
    return specifiersOf(code).filter((specifier) => !allowed.test(specifier)).map((specifier) => `${dir}/${name} → ${specifier}`);
  });
}

test('the legacy browser code imports only files of public/ and shared/: no package, no CDN, no build', () => {
  assert.deepEqual(foreignImports('public', /^(\.|\.\.\/shared)\/[\w-]+\.js(\?v=dev)?$/), []);
});

test('a shared module imports only other shared modules: no package, no src/, no public/', () => {
  assert.deepEqual(foreignImports('shared', /^\.\/[\w-]+\.js(\?v=dev)?$/), []);
});

test('web/ never imports from src/: the browser gets the server only through HTTP', () => {
  assert.ok(webFiles.includes(join('web', 'main.tsx')));
  const bad = webFiles.flatMap((file) => specifiersOf(readFileSync(join(PROJECT_ROOT, file), 'utf8')).filter((specifier) => specifier.startsWith('.') && relative(PROJECT_ROOT, resolve(PROJECT_ROOT, dirname(file), specifier)).split(sep)[0] === 'src').map((specifier) => `${file} → ${specifier}`));
  assert.deepEqual(bad, []);
});

test('every *.schema.ts of src/ is listed in drizzle.config.ts: drizzle-kit generate skips a schema it is not given', () => {
  const listed = [...readFileSync(join(PROJECT_ROOT, 'drizzle.config.ts'), 'utf8').matchAll(/'\.\/(src\/[^']+\.schema\.ts)'/g)].map((m) => m[1]).sort();
  const schemas = sources.filter(({ file }) => file.endsWith('.schema.ts')).map(({ file }) => `src/${file}`).sort();
  assert.ok(schemas.includes('src/trainers/infrastructure/trainer.schema.ts'));
  assert.deepEqual(listed, schemas, 'add the missing schema to the schema list of drizzle.config.ts, or remove the one that no longer exists');
});
