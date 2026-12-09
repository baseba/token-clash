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
      return [`\`${path}\` is ${file.status}, but a published migration is never edited: production already ran it. Restore it with \`git checkout origin/main -- ${path}\` and put the change in a new migration with \`npm run db:generate\`.`];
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

export const RULES = [publishedMigration, deployAlone] as const satisfies readonly Rule[];
