import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangedFile, Commit, PullRequestChanges } from './changes.js';
import { publishedMigration } from './rules.js';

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
