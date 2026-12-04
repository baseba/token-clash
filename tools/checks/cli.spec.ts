import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { UsageError, failed, parseArguments, run, usage } from './cli.js';
import { workspace } from './testing/program.js';
import { ToolError } from './tool.js';

const CLEAN = { 'src/clean.ts': 'export const ready = true;\n', 'web/Clean.tsx': 'export const Clean = () => <p />;\n' };

const ESCAPES = {
  ...CLEAN,
  'src/loose.ts': 'export function first(list: number[]) {\n  return list[0]!;\n}\n',
  'web/Loose.tsx': 'export const Loose = (props: { value?: string }) => <p>{props.value!}</p>;\n',
  'web/Loose.spec.tsx': 'export const inTest = (value?: string) => value!;\n',
};

test('a clean project exits zero', () => {
  assert.deepEqual(run([], workspace(CLEAN)), { code: 0, stdout: 'checks: ok\n', stderr: '' });
});

test('findings in src and web fail with their location and the line that would allow them; tests are not checked', () => {
  const result = run([], workspace(ESCAPES));
  assert.equal(result.code, 1);
  assert.match(result.stdout, /^error\[no-type-escape\]: `list\[0\]!` asserts .*\n  --> src\/loose\.ts:2:10\n  = allow: no-type-escape src\/loose\.ts::first::non-null\n/);
  assert.match(result.stdout, /  = allow: no-type-escape web\/Loose\.tsx::Loose::non-null\n\nchecks: 2 errors\n$/);
  assert.doesNotMatch(result.stdout, /spec/);
});

test('the allow file suppresses listed debt, notes entries that no longer match, and keeps notes on update', () => {
  const directory = workspace(ESCAPES);
  assert.deepEqual(run(['--update-allow', 'tools/debt.allow'], directory), { code: 0, stdout: '', stderr: 'checks: wrote 2 entries to tools/debt.allow\n' });
  assert.deepEqual(run(['--allow', 'tools/debt.allow'], directory), { code: 0, stdout: 'checks: ok\n', stderr: '' });

  const allow = join(directory, 'tools/debt.allow');
  writeFileSync(allow, readFileSync(allow, 'utf8').replace('no-type-escape web/', '# the form arrives in the next PR\nno-type-escape web/'));
  rmSync(join(directory, 'src/loose.ts'));
  const stale = run(['--allow', 'tools/debt.allow'], directory);
  assert.equal(stale.code, 0);
  const tighten = 'run `node dist/tools/checks/main.js --update-allow tools/debt.allow` to tighten it';
  assert.equal(stale.stdout, `note: 1 allowed entry in tools/debt.allow no longer matches a finding (${tighten}):\n  no-type-escape src/loose.ts::first::non-null\n\nchecks: ok\n`);

  assert.equal(run(['--update-allow', 'tools/debt.allow'], directory).code, 0);
  assert.deepEqual(readFileSync(allow, 'utf8').split('\n').slice(4), ['# the form arrives in the next PR', 'no-type-escape web/Loose.tsx::Loose::non-null', '']);
});

test('a new finding beside allowed debt still fails', () => {
  const directory = workspace(ESCAPES);
  run(['--update-allow', 'debt.allow'], directory);
  const grown = workspace({ ...ESCAPES, 'debt.allow': readFileSync(join(directory, 'debt.allow'), 'utf8'), 'src/loose.ts': 'export function first(list: number[]) {\n  return list[0]! + list[1]!;\n}\n' });
  const result = run(['--allow', 'debt.allow'], grown);
  assert.equal(result.code, 1);
  assert.match(result.stdout, /= allow: no-type-escape src\/loose\.ts::first::non-null#2\n\nchecks: 1 error\n$/);
});

test('a missing tsconfig or an empty root is an error in one line, not a clean report', () => {
  const directory = workspace(CLEAN);
  rmSync(join(directory, 'tsconfig.web.json'));
  assert.deepEqual(run([], directory), { code: 2, stdout: '', stderr: `checks: tsconfig.web.json: not found in ${directory}\n` });
  assert.deepEqual(run([], workspace({ 'src/clean.ts': 'export const ready = true;\n', 'web/Clean.spec.tsx': 'export {};\n' })), {
    code: 2,
    stdout: '',
    stderr: 'checks: tsconfig.web.json: no production code under web/ for checks to check\n',
  });
});

test('a missing or invalid allow file is an error, so a typo never passes silently', () => {
  const directory = workspace({ ...CLEAN, 'bad.allow': 'no-such-rule src/a.ts::A\n', 'keyless.allow': 'no-type-escape\n' });
  assert.deepEqual(run(['--allow', 'bad.allow'], directory), { code: 2, stdout: '', stderr: "checks: bad.allow:1: no rule named 'no-such-rule'\n" });
  assert.deepEqual(run(['--allow', 'keyless.allow'], directory), { code: 2, stdout: '', stderr: 'checks: keyless.allow:1: invalid allowlist entry\n' });
  assert.deepEqual(run(['--update-allow', 'bad.allow'], directory), { code: 0, stdout: '', stderr: 'checks: wrote 0 entries to bad.allow\n' });
  assert.match(run(['--allow', 'missing.allow'], directory).stderr, /^checks: missing\.allow: ENOENT[^\n]*\n$/);
});

test('arguments take a value after a space or an equals sign, once each, and never both flags', () => {
  assert.deepEqual(parseArguments(['--allow', 'a']), { allow: 'a', updateAllow: undefined });
  assert.deepEqual(parseArguments(['--update-allow=b']), { allow: undefined, updateAllow: 'b' });
  assert.throws(() => parseArguments(['--allow']), new UsageError("'--allow' needs a value"));
  assert.throws(() => parseArguments(['--allow=']), new UsageError("'--allow' needs a value"));
  assert.throws(() => parseArguments(['--allow', 'a', '--allow', 'b']), new UsageError("'--allow' cannot be given more than once"));
  assert.throws(() => parseArguments(['--allow', 'a', '--update-allow', 'b']), new UsageError("'--allow' and '--update-allow' cannot be given together"));
  assert.throws(() => parseArguments(['src']), new UsageError("unexpected argument 'src'"));
});

test('help prints the usage, and whatever goes wrong exits with two and one line', () => {
  assert.deepEqual(run(['--help'], '/'), { code: 0, stdout: usage(), stderr: '' });
  assert.deepEqual(failed(new ToolError('broken')), { code: 2, stdout: '', stderr: 'checks: broken\n' });
  assert.deepEqual(failed(new UsageError('bad flag')), { code: 2, stdout: '', stderr: `checks: bad flag\n${usage()}` });
  assert.deepEqual(failed(new TypeError('cannot read\n    at somewhere')), { code: 2, stdout: '', stderr: 'checks: internal error: cannot read\n' });
});
