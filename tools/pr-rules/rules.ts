import type { ChangedFile, PullRequestChanges } from './changes.js';

export interface Rule {
  name: string;
  check(changes: PullRequestChanges): string[];
}

const pathsOf = (file: ChangedFile): string[] => (file.status === 'renamed' ? [file.from, file.path] : [file.path]);

const quoted = (paths: readonly string[]): string => paths.map((path) => `\`${path}\``).join(', ');

const MIGRATIONS = 'drizzle/';

function publishedPath(file: ChangedFile): string | undefined {
  switch (file.status) {
    case 'added':
      return undefined;
    case 'modified':
    case 'deleted':
      return file.path.startsWith(MIGRATIONS) ? file.path : undefined;
    case 'renamed':
      return file.from.startsWith(MIGRATIONS) ? file.from : undefined;
  }
}

export const publishedMigration = {
  name: 'published-migration',
  check: (changes) =>
    changes.files.flatMap((file) => {
      const path = publishedPath(file);
      if (path === undefined) return [];
      return [`\`${path}\` is ${file.status}, but a published migration is never edited: production already ran it. Restore it as it is on main with \`git checkout upstream/main -- ${path}\` (\`origin/main\` if you did not fork) and put the change in a new migration with \`npm run db:generate\`.`];
    }),
} as const satisfies Rule;

const INFRA = /^deploy\/(?:[^/]+\.(?:container|network|service|timer)|deploy\.sh)$/;

export const deployAlone = {
  name: 'deploy-alone',
  check: (changes) => {
    const paths = changes.files.flatMap(pathsOf);
    const infra = paths.filter((path) => INFRA.test(path));
    const others = paths.filter((path) => !INFRA.test(path));
    if (infra.length === 0 || others.length === 0) return [];
    return [`${quoted(infra)} change how the host runs the app and stop the automatic deploy until someone installs them by hand, so they go in a PR of their own. Move ${quoted(others)} to another PR, and say in this PR's description that it needs a manual install (README, Deploy).`];
  },
} as const satisfies Rule;

const REPLAY_SNAPSHOTS = new Set(['src/combat/domain/battle.replays.snapshot.txt', 'src/combat/domain/battle.doubles-replays.snapshot.txt']);
const SNAPSHOT = /\.snapshot\.txt$/;

export const snapshotCommit = {
  name: 'snapshot-commit',
  check: (changes) =>
    changes.commits.flatMap((commit) => {
      const others = commit.files.filter((path) => !SNAPSHOT.test(path));
      if (!commit.files.some((path) => REPLAY_SNAPSHOTS.has(path)) || others.length === 0) return [];
      return [`commit ${commit.sha.slice(0, 7)} "${commit.subject}" re-records the replay snapshot together with ${quoted(others)}: split it so the snapshot update (\`UPDATE_SNAPSHOTS=1\`) is a commit of its own that changes only snapshot files, and explain in the PR why the engine moves the battles.`];
    }),
} as const satisfies Rule;

export const TITLE_TYPES = ['build', 'chore', 'docs', 'feat', 'fix', 'perf', 'refactor', 'revert', 'style', 'test'] as const;

const TITLE = new RegExp(`^(?:${TITLE_TYPES.join('|')})\\([a-z0-9][a-z0-9-]*(?:, ?[a-z0-9][a-z0-9-]*)*\\): \\S`);

export const prTitle = {
  name: 'pr-title',
  check: (changes) => {
    if (TITLE.test(changes.title)) return [];
    return [`the PR title "${changes.title}" is not \`type(scope): subject\`. Use one of ${TITLE_TYPES.join(', ')} as type, the lowercase folder or domain it changes as scope, and a short subject, like \`fix(arena): free the seat of a player who leaves\`. Edit the title on GitHub and this check runs again.`];
  },
} as const satisfies Rule;

export const RULES = [publishedMigration, deployAlone, snapshotCommit, prTitle] as const satisfies readonly Rule[];
