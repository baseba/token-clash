import { spawn } from 'node:child_process';

const TSC = 'node_modules/typescript/bin/tsc';
const VITE = 'node_modules/vite/bin/vite.js';
const VITEST = 'node_modules/vitest/vitest.mjs';

const TASKS = {
  tscMain: { name: 'tsc main', args: [TSC, '-p', 'tsconfig.json', '--noEmit'] },
  tscWeb: { name: 'tsc web', args: [TSC, '-p', 'tsconfig.web.json', '--noEmit'] },
  viteBuild: { name: 'vite build', args: [VITE, 'build'] },
  tscTest: { name: 'tsc test', args: [TSC, '-p', 'tsconfig.test.json'] },
  tscTools: { name: 'tsc tools', args: [TSC, '-p', 'tsconfig.tools.json'] },
  noComments: { name: 'no-comments', args: ['dist/tools/no-comments.js'] },
  deslopSrc: { name: 'deslop src', args: ['dist/tools/deslop/main.js', '--allow', 'tools/deslop/debt.allow'] },
  deslopWeb: { name: 'deslop web', args: ['dist/tools/deslop/main.js', '--project', 'tsconfig.web.json', '--package', 'web'] },
  checks: { name: 'checks', args: ['dist/tools/checks/main.js'] },
  nodeTest: {
    name: 'node:test',
    args: ['--disable-warning=ExperimentalWarning', '--test', '--test-timeout=120000', 'dist/src/**/*.spec.js', 'dist/tools/**/*.spec.js', 'dist/test/*.e2e-spec.js', 'test/web/*.test.js'],
  },
  nodeTestUnit: {
    name: 'node:test (unit)',
    args: ['--disable-warning=ExperimentalWarning', '--test', '--test-timeout=120000', 'dist/src/**/*.spec.js'],
  },
  nodeTestIntegration: {
    name: 'node:test (integration)',
    args: ['--disable-warning=ExperimentalWarning', '--test', '--test-timeout=120000', 'dist/tools/**/*.spec.js', 'dist/test/*.e2e-spec.js', 'test/web/*.test.js'],
  },
  vitest: { name: 'vitest', args: [VITEST, 'run'] },
};

const MODES = {
  all: [
    [TASKS.tscMain, TASKS.tscWeb, TASKS.viteBuild, TASKS.tscTest, TASKS.tscTools],
    [TASKS.noComments, TASKS.deslopSrc, TASKS.deslopWeb, TASKS.checks],
    [TASKS.nodeTest],
    [TASKS.vitest],
  ],
  checks: [
    [TASKS.tscMain, TASKS.tscWeb, TASKS.tscTools],
    [TASKS.noComments, TASKS.deslopSrc, TASKS.deslopWeb, TASKS.checks],
  ],
  unit: [
    [TASKS.viteBuild, TASKS.tscTest],
    [TASKS.nodeTestUnit],
  ],
  integration: [
    [TASKS.viteBuild, TASKS.tscTest, TASKS.tscTools],
    [TASKS.nodeTestIntegration],
  ],
  web: [[TASKS.vitest]],
};

function runTask(task, streamDirectly) {
  return new Promise((resolve) => {
    const started = performance.now();
    const chunks = [];
    const child = spawn(process.execPath, task.args, { stdio: streamDirectly ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
    if (!streamDirectly) {
      child.stdout.on('data', (chunk) => chunks.push(chunk));
      child.stderr.on('data', (chunk) => chunks.push(chunk));
    }
    child.on('error', (error) => {
      chunks.push(Buffer.from(`${error.message}\n`));
      resolve({ name: task.name, code: 1, elapsed: (performance.now() - started) / 1000, output: Buffer.concat(chunks) });
    });
    child.on('close', (code) => {
      const elapsed = (performance.now() - started) / 1000;
      const result = { name: task.name, code: code ?? 1, elapsed, output: Buffer.concat(chunks) };
      const label = result.code === 0 ? 'ok' : 'FAIL';
      process.stdout.write(`\n[${label} ${elapsed.toFixed(1)}s] ${task.name}\n`);
      if (!streamDirectly && result.output.length > 0) process.stdout.write(result.output);
      resolve(result);
    });
  });
}

async function runWave(tasks) {
  const streamDirectly = tasks.length === 1;
  const results = await Promise.all(tasks.map((task) => runTask(task, streamDirectly)));
  return results.every((result) => result.code === 0);
}

const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
const mode = onlyArg ? onlyArg.slice('--only='.length) : 'all';
const waves = MODES[mode];

if (!waves) {
  process.stderr.write(`Unknown mode "${mode}". Expected one of: ${Object.keys(MODES).join(', ')}\n`);
  process.exitCode = 2;
} else {
  for (const wave of waves) {
    if (!(await runWave(wave))) {
      process.exitCode = 1;
      break;
    }
  }
}
