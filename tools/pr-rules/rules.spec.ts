import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangedFile, Commit, PullRequestChanges } from './changes.js';
import { deployAlone, publishedMigration } from './rules.js';

const changes = ({ title = 'feat(arena): a change', files = [], commits = [] }: { title?: string; files?: ChangedFile[]; commits?: Commit[] }): PullRequestChanges => ({ title, files, commits });

test('published-migration: a new migration passes, and editing, deleting or renaming one that exists fails', () => {
  const added = changes({ files: [{ status: 'added', path: 'drizzle/20261208000000_new/migration.sql' }, { status: 'modified', path: 'src/arena/infrastructure/arena.schema.ts' }] });
  assert.deepEqual(publishedMigration.check(added), []);
  const intoMigrations = changes({ files: [{ status: 'renamed', from: 'notes/draft.sql', path: 'drizzle/20261208000000_new/migration.sql' }] });
  assert.deepEqual(publishedMigration.check(intoMigrations), []);
  const touched = changes({
    files: [
      { status: 'modified', path: 'drizzle/20261117022843_initial/migration.sql' },
      { status: 'deleted', path: 'drizzle/20261117183458_trainer_avatar/snapshot.json' },
      { status: 'renamed', from: 'drizzle/20261118151842_trainer_shop/migration.sql', path: 'drizzle/20261118151843_trainer_shop/migration.sql' },
    ],
  });
  const messages = publishedMigration.check(touched);
  assert.equal(messages.length, 3);
  assert.match(messages[0], /^`drizzle\/20261117022843_initial\/migration\.sql` is modified, but a published migration is never edited/);
  assert.match(messages[1], /`drizzle\/20261117183458_trainer_avatar\/snapshot\.json` is deleted/);
  assert.match(messages[2], /^`drizzle\/20261118151842_trainer_shop\/migration\.sql` is renamed.*git checkout origin\/main -- drizzle\/20261118151842_trainer_shop\/migration\.sql.*npm run db:generate/);
});

test('deploy-alone: host files may change together, but nothing else rides along, not even the README', () => {
  const alone = changes({ files: [{ status: 'modified', path: 'deploy/token-clash.container' }, { status: 'modified', path: 'deploy/token-clash.network' }, { status: 'modified', path: 'deploy/deploy.sh' }, { status: 'added', path: 'deploy/token-clash-backup.timer' }, { status: 'added', path: 'deploy/token-clash-backup.service' }] });
  assert.deepEqual(deployAlone.check(alone), []);
  const notHostFiles = changes({ files: [{ status: 'modified', path: 'deploy/Containerfile' }, { status: 'modified', path: 'src/main.ts' }, { status: 'modified', path: 'deploy/nested/x.container' }] });
  assert.deepEqual(deployAlone.check(notHostFiles), []);
  const mixed = changes({ files: [{ status: 'modified', path: 'deploy/token-clash-jev.container' }, { status: 'modified', path: 'README.md' }, { status: 'modified', path: 'src/main.ts' }] });
  assert.deepEqual(deployAlone.check(mixed), [
    '`deploy/token-clash-jev.container` change how the host runs the app and stop the automatic deploy until someone installs them by hand, so they go in a PR of their own. Move `README.md`, `src/main.ts` to another PR, and say in this PR\'s description that it needs a manual install (README, Deploy).',
  ]);
  const renamedOut = changes({ files: [{ status: 'renamed', from: 'deploy/token-clash.network', path: 'notes/token-clash.network' }] });
  assert.match(deployAlone.check(renamedOut)[0], /^`deploy\/token-clash\.network` change .* Move `notes\/token-clash\.network` to another PR/);
});
