import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unavailable } from '../../shared/domain/errors.js';
import { PROJECT_ROOT } from '../../shared/paths.js';
import type { GithubIdentity } from './trainer.js';

export const CONTRIBUTORS_FILE = join(PROJECT_ROOT, 'src/trainers/data/contributors.json');

const isGithubIdentity = (value: unknown): value is GithubIdentity =>
  typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'number' && Number.isSafeInteger(value.id) && 'login' in value && typeof value.login === 'string';

export function contributorsIn(json: unknown): readonly GithubIdentity[] {
  if (!Array.isArray(json) || !json.every(isGithubIdentity)) throw unavailable(`${CONTRIBUTORS_FILE} no es una lista de cuentas de GitHub: corre npm run contributors.`);
  return json;
}

export const DOWNLOADED_CONTRIBUTORS: readonly GithubIdentity[] = existsSync(CONTRIBUTORS_FILE) ? contributorsIn(JSON.parse(readFileSync(CONTRIBUTORS_FILE, 'utf8'))) : [];

export function contributorsFrom(contributors: readonly GithubIdentity[]): (github: GithubIdentity | undefined) => boolean {
  const ids = new Set(contributors.map((contributor) => contributor.id));
  return (github) => github !== undefined && ids.has(github.id);
}

export const isContributor = contributorsFrom(DOWNLOADED_CONTRIBUTORS);
