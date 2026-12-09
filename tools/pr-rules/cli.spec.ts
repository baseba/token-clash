import { test } from 'node:test';
import assert from 'node:assert/strict';
import { report, run } from './cli.js';

test('a pull request that breaks no rule exits zero', () => {
  assert.deepEqual(report({ title: 'feat(arena): a change', files: [{ status: 'modified', path: 'src/main.ts' }], commits: [] }), { code: 0, stdout: 'pr-rules: ok\n', stderr: '' });
});

test('every violation is printed with the rule that found it, and the run fails', () => {
  const result = report({ title: 'fix(tower): a change', files: [{ status: 'modified', path: 'drizzle/20261117022843_initial/migration.sql' }, { status: 'deleted', path: 'drizzle/20261117183458_trainer_avatar/snapshot.json' }], commits: [] });
  assert.equal(result.code, 1);
  assert.match(result.stdout, /^error\[published-migration\]: `drizzle\/20261117022843_initial\/migration\.sql` is modified.*\n\nerror\[published-migration\]: `drizzle\/20261117183458_trainer_avatar\/snapshot\.json` is deleted.*\n\npr-rules: 2 errors\n$/);
});

test('without the title or the base commit the tool stops with a usage error, before reading git', () => {
  assert.deepEqual(run({ PR_BASE: 'abc' }, '/nonexistent'), { code: 2, stdout: '', stderr: "pr-rules: PR_TITLE is not set: CI passes the pull request's title in it\n" });
  assert.deepEqual(run({ PR_TITLE: 'feat(arena): x', PR_BASE: ' ' }, '/nonexistent'), { code: 2, stdout: '', stderr: "pr-rules: PR_BASE is not set: CI passes the pull request's base commit in it\n" });
});
