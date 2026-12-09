import type { ChangedFile, PullRequestChanges } from './changes.js';

export interface Rule {
  name: string;
  check(changes: PullRequestChanges): string[];
}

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

export const RULES = [publishedMigration] as const satisfies readonly Rule[];
