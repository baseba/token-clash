import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT } from '../../shared/paths.js';
import type { GithubIdentity } from './trainer.js';

export const CONTRIBUTORS_FILE = join(PROJECT_ROOT, 'src/trainers/data/contributors.json');

export const DOWNLOADED_CONTRIBUTORS: readonly GithubIdentity[] = existsSync(CONTRIBUTORS_FILE) ? JSON.parse(readFileSync(CONTRIBUTORS_FILE, 'utf8')) : [];

export function contributorsFrom(contributors: readonly GithubIdentity[]): (github: GithubIdentity | undefined) => boolean {
  const ids = new Set(contributors.map((contributor) => contributor.id));
  return (github) => github !== undefined && ids.has(github.id);
}

export const isContributor = contributorsFrom(DOWNLOADED_CONTRIBUTORS);
