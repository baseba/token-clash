import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';

const SIZE = 1 << 20;

const script = `import { exitAfterOutput } from ${JSON.stringify(new URL('./exit.js', import.meta.url).href)}; process.stdout.write('o'.repeat(${SIZE})); process.stderr.write('e'.repeat(${SIZE})); await exitAfterOutput(3);`;

test('a report larger than a pipe holds reaches the reader whole before the process exits with its code', () => {
  const child = spawnSync(process.execPath, ['--input-type=module', '--eval', script], { maxBuffer: 4 * SIZE });
  assert.equal(child.status, 3);
  assert.equal(child.stdout.length, SIZE);
  assert.equal(child.stderr.length, SIZE);
});

test('a reader that closes the pipe early still gets the exit code, not a crash', async () => {
  const child = spawn(process.execPath, ['--input-type=module', '--eval', script], { stdio: ['ignore', 'pipe', 'ignore'] });
  child.stdout.destroy();
  const [code] = await once(child, 'exit');
  assert.equal(code, 3);
});
