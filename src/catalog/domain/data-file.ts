import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT } from '../../shared/paths.js';

export const catalogFile = (name: string) => join(PROJECT_ROOT, 'src', 'catalog', 'data', name);

export const readCatalog = (name: string): unknown => JSON.parse(readFileSync(catalogFile(name), 'utf8'));
