import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangedFile, Commit, PullRequestChanges } from './changes.js';
import { deployAlone, prTitle, publishedMigration, snapshotCommit } from './rules.js';

const changes = ({ title = 'feat(arena): a change', files = [], commits = [] }: { title?: string; files?: ChangedFile[]; commits?: Commit[] }): PullRequestChanges => ({ title, files, commits });

const commit = (sha: string, files: ChangedFile[]): Commit => ({ sha, subject: `subject of ${sha}`, files });

const modified = (path: string): ChangedFile => ({ status: 'modified', path });

const added = (path: string): ChangedFile => ({ status: 'added', path });

const REPLAYS = 'src/combat/domain/battle.replays.snapshot.txt';
const DOUBLES_REPLAYS = 'src/combat/domain/battle.doubles-replays.snapshot.txt';
const DOUBLES_CUT = 'src/combat/domain/doubles-cut.snapshot.txt';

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
  assert.match(messages[2], /^`drizzle\/20261118151842_trainer_shop\/migration\.sql` is renamed.*git checkout upstream\/main -- drizzle\/20261118151842_trainer_shop\/migration\.sql.*npm run db:generate/);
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

test('snapshot-commit: a commit that re-records a snapshot of src/combat/domain/ changes only snapshot files; a new snapshot may come with its spec', () => {
  const clean = changes({
    commits: [
      commit('a1b2c3d4e5', [modified('src/combat/domain/moves.ts'), modified('src/combat/domain/moves.spec.ts'), modified('docs/notes.snapshot.txt')]),
      commit('f6e5d4c3b2', [modified(REPLAYS), modified(DOUBLES_REPLAYS), modified(DOUBLES_CUT)]),
      commit('5566778899', [added('src/combat/domain/triples.snapshot.txt'), added('src/combat/domain/triples.spec.ts'), modified('src/combat/domain/battle.ts')]),
    ],
  });
  assert.deepEqual(snapshotCommit.check(clean), []);
  const mixed = changes({
    commits: [
      commit('a1b2c3d4e5', [modified(DOUBLES_REPLAYS), modified('src/combat/domain/moves.ts')]),
      commit('f6e5d4c3b2', [modified(REPLAYS)]),
      commit('0011223344', [{ status: 'deleted', path: DOUBLES_CUT }, added('src/combat/domain/doubles.spec.ts')]),
    ],
  });
  const remedy = 'split it so the snapshot update (`UPDATE_SNAPSHOTS=1`) is a commit of its own that changes only snapshot files, and explain in the PR why the engine moves it. A new snapshot may come with its new spec.';
  assert.deepEqual(snapshotCommit.check(mixed), [
    `commit a1b2c3d "subject of a1b2c3d4e5" re-records a snapshot together with \`src/combat/domain/moves.ts\`: ${remedy}`,
    `commit 0011223 "subject of 0011223344" re-records a snapshot together with \`src/combat/domain/doubles.spec.ts\`: ${remedy}`,
  ]);
});

test('pr-title: type(scope): subject with a type from the list, a lowercase scope and a subject', () => {
  const passing = ['feat(arena): free the seat', 'fix(chat, platform): two scopes', 'refactor(jev-proxy): rename', 'test(combat): pin guards', 'revert(combat): undo the guard'];
  assert.deepEqual(passing.flatMap((title) => prTitle.check(changes({ title }))), []);
  const failing = ['feat: no scope', 'feature(arena): unknown type', 'Fix(arena): uppercase type', 'fix(Arena): uppercase scope', 'fix(arena):no space', 'fix(arena): ', 'fix(): empty scope', 'Revert "fix(arena): x"', ''];
  assert.deepEqual(
    failing.map((title) => prTitle.check(changes({ title })).length),
    failing.map(() => 1),
  );
  assert.match(prTitle.check(changes({ title: 'feat: no scope' }))[0], /^the PR title "feat: no scope" is not `type\(scope\): subject`\. Use one of build, chore, docs, feat, fix, perf, refactor, revert, style, test as type/);
});
