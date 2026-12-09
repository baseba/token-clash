import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMMIT_START, SUBJECT_START, UnreadableGitOutput, parseChanges } from './changes.js';

const record = (sha: string, subject: string, entries: string[]) => `${COMMIT_START}${sha}${SUBJECT_START}${subject}\0${entries.map((entry, index) => `${index === 0 ? '\n' : ''}${entry}\0`).join('')}`;

test('the name-status of the diff becomes added, modified, deleted and renamed files, with the path a rename came from', () => {
  const nameStatus = ['A', 'drizzle/new/migration.sql', 'M', 'README.md', 'T', 'deploy/deploy.sh', 'D', 'src/old.ts', 'R087', 'drizzle/a/migration.sql', 'drizzle/b/migration.sql', ''].join('\0');
  assert.deepEqual(parseChanges({ title: 'docs(readme): x', nameStatus, log: '' }).files, [
    { status: 'added', path: 'drizzle/new/migration.sql' },
    { status: 'modified', path: 'README.md' },
    { status: 'modified', path: 'deploy/deploy.sh' },
    { status: 'deleted', path: 'src/old.ts' },
    { status: 'renamed', from: 'drizzle/a/migration.sql', path: 'drizzle/b/migration.sql' },
  ]);
});

test('the log becomes one commit per record with its subject and the status of each file, in order, and the title loses its outer spaces', () => {
  const log = record('aaa111', 'feat(arena): one', ['M', 'src/a.ts', 'A', 'src/b file.ts']) + record('bbb222', 'test(combat): empty', []) + record('ccc333', 'fix(x): a: b', ['D', 'README.md']);
  assert.deepEqual(parseChanges({ title: '  fix(x): y \n', nameStatus: '', log }), {
    title: 'fix(x): y',
    files: [],
    commits: [
      { sha: 'aaa111', subject: 'feat(arena): one', files: [{ status: 'modified', path: 'src/a.ts' }, { status: 'added', path: 'src/b file.ts' }] },
      { sha: 'bbb222', subject: 'test(combat): empty', files: [] },
      { sha: 'ccc333', subject: 'fix(x): a: b', files: [{ status: 'deleted', path: 'README.md' }] },
    ],
  });
});

test('an entry the parser does not know stops the tool instead of being skipped', () => {
  assert.throws(() => parseChanges({ title: '', nameStatus: 'X\0file\0', log: '' }), UnreadableGitOutput);
  assert.throws(() => parseChanges({ title: '', nameStatus: 'R100\0only-one-path\0', log: '' }), UnreadableGitOutput);
  assert.throws(() => parseChanges({ title: '', nameStatus: '', log: `${COMMIT_START}no-subject\0` }), UnreadableGitOutput);
});
