import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { MIGRATIONS_DIR, openDatabase } from '../../platform/database/database.js';

const ETERNAMAX_RETIRED = '20261229183701_eternamax_retired';

test('an Eternamax climbing the tower, offered or in the last result becomes the original Eternatus', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tc-tower-migrations-'));
  for (const name of readdirSync(MIGRATIONS_DIR).filter((migration) => migration < ETERNAMAX_RETIRED)) cpSync(join(MIGRATIONS_DIR, name), join(dir, 'migrations', name), { recursive: true });
  const file = join(dir, 'token-clash.db');
  const client = new DatabaseSync(file);
  migrate(drizzle({ client }), { migrationsFolder: join(dir, 'migrations') });
  const mons = (id: number) => JSON.stringify([{ uid: 'm1', entry: { id: 'm1', finalID: id, baseID: id }, speciesId: id, exp: 10190 }]);
  const result = (id: number) => JSON.stringify({ floor: 3, won: true, growth: [{ uid: 'm1', fromSpecies: id, toSpecies: id, learned: [] }] });
  client.prepare("INSERT INTO tower_runs (id, trainer_id, difficulty, seed, status, floor, party, offers, rewards, last_result, cleared, created_at, updated_at) VALUES ('r1', 't1', 'mid', 's', 'climbing', 3, ?, ?, '[]', ?, 2, 1, 1)").run(mons(10190), mons(10190), result(10190));
  client.close();
  openDatabase(file);
  const run = new DatabaseSync(file).prepare('SELECT party, offers, last_result FROM tower_runs').get();
  assert.deepEqual({ ...run }, { party: mons(890), offers: mons(890), last_result: result(890) });
});
