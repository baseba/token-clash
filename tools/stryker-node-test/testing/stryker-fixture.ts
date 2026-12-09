import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Stryker } from '@stryker-mutator/core';
import { RUNNER_NAME } from '../runner.js';

const results = await new Stryker({
  testRunner: RUNNER_NAME,
  plugins: [fileURLToPath(new URL('../runner.js', import.meta.url))],
  coverageAnalysis: 'perTest',
  mutate: process.argv.slice(3).length > 0 ? process.argv.slice(3) : ['counter.js'],
  nodeTest: { testFiles: [{ compiled: 'counter.spec.js', source: 'counter.spec.js' }] },
  tempDirName: join(tmpdir(), 'token-clash-stryker-fixture'),
  concurrency: 1,
  timeoutMS: 1_000,
  reporters: [],
}).runMutationTest();
writeFileSync(process.argv[2] ?? 'mutants.json', JSON.stringify(results.map(({ id, fileName, mutatorName, replacement, location, status, coveredBy }) => ({ id, fileName, mutatorName, replacement, location, line: location.start.line, status, coveredBy }))));
