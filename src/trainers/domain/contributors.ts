import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unavailable } from '../../shared/domain/errors.js';
import { PROJECT_ROOT } from '../../shared/paths.js';
import type { GithubIdentity } from './trainer.js';

export const CONTRIBUTORS_FILE = join(PROJECT_ROOT, 'src/trainers/data/contributors.json');

const isGithubIdentity = (value: unknown): value is GithubIdentity =>
  typeof value === 'object' && value !== null && 'id' in value && Number.isSafeInteger(value.id) && 'login' in value && typeof value.login === 'string';

export function contributorsIn(json: unknown): readonly GithubIdentity[] {
  if (!Array.isArray(json) || !json.every(isGithubIdentity)) throw unavailable(`${CONTRIBUTORS_FILE} no es una lista de cuentas de GitHub: corre npm run contributors.`);
  return json;
}

export function contributorsAt(file: string): readonly GithubIdentity[] {
  return existsSync(file) ? contributorsIn(JSON.parse(readFileSync(file, 'utf8'))) : [];
}

export const DOWNLOADED_CONTRIBUTORS = contributorsAt(CONTRIBUTORS_FILE);

export function contributorsFrom(contributors: readonly GithubIdentity[]): (github: GithubIdentity | undefined) => boolean {
  const ids = new Set(contributors.map((contributor) => contributor.id));
  return (github) => github !== undefined && ids.has(github.id);
}

export const isContributor = contributorsFrom(DOWNLOADED_CONTRIBUTORS);
