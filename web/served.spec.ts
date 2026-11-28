import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const WEB = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(WEB, '..');
const SOURCE = /\.tsx?$/;
const TEST_ONLY = /\.(spec|setup)\.tsx?$/;
const IMPORT = /^import\s+(type\s+)?[^;]*?\sfrom\s+'([^']+)';$/gm;

const sources = readdirSync(WEB, { recursive: true, encoding: 'utf8' }).filter((file) => SOURCE.test(file) && !TEST_ONLY.test(file));

test('web/ reaches public/ and shared/ modules only through their served URL, so the browser keeps one instance of each', () => {
  const bundled = sources.flatMap((file) =>
    [...readFileSync(join(WEB, file), 'utf8').matchAll(IMPORT)]
      .filter(([, typeOnly, specifier]) => !typeOnly && specifier.startsWith('.') && ['public', 'shared'].includes(relative(ROOT, resolve(WEB, dirname(file), specifier)).split('/')[0]))
      .map(([, , specifier]) => `${file} → ${specifier}`),
  );
  expect(sources).toContain('served.ts');
  expect(bundled).toEqual([]);
});
