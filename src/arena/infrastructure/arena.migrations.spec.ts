import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { MIGRATIONS_DIR, openDatabase } from '../../platform/database/database.js';
import { parseSave } from '../../trainers/domain/save-file.js';
import { PROJECT_ROOT } from '../../shared/paths.js';
import { Challenge, type Guest } from '../domain/challenge.js';
import { DrizzleChallengeRepository } from './drizzle-arena.repositories.js';

const INITIAL = '20261117022843_initial';
const BACKFILL = '20261117123258_challenge_mode_visibility_backfill';
const FORMAT = '20261204135546_challenge_format_partners';
const ETERNAMAX_RETIRED = '20261229183701_eternamax_retired';
const { roster } = parseSave(readFileSync(join(PROJECT_ROOT, 'test', 'fixtures', 'export.json'), 'utf8'));
const team = JSON.stringify(roster.slice(0, 2));
const final = JSON.stringify({ winner: 0, sides: [{ team: [{ speciesName: 'Pikachu' }] }, { team: [{ hidden: true }] }] });

const rows = [
  { id: 'old-open', status: 'open', mode: null, visibility: null, host_team: team, created_at: 1 },
  { id: 'old-done', status: 'finished', mode: null, visibility: null, host_team: team, guest_id: 't2', guest_name: 'Beto', guest_team: team, winner_id: 't1', turns: 7, final, created_at: 2, finished_at: 3 },
  { id: 'no-visibility', status: 'finished', mode: 'random', visibility: null, level_cap: 50, host_team: team, guest_id: 'ai:hard', guest_name: 'IA', guest_team: team, ai: 'hard', turns: 4, final, created_at: 4, finished_at: 5 },
  { id: 'current', status: 'cancelled', mode: 'random', visibility: 'public', host_team: '[]', created_at: 6 },
  { id: 'match', status: 'abandoned', mode: 'team', visibility: 'private', host_team: team, guest_id: 'ai:easy#1', guest_name: 'tom ai', guest_team: team, ai: 'easy', ai_only: 0, tournament_id: 'T1', round: 0, match_index: 1, created_at: 7 },
];

function databaseAt(upTo: string[], rowsToWrite: Record<string, string | number | null>[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'tc-migrations-'));
  for (const name of upTo) cpSync(join(MIGRATIONS_DIR, name), join(dir, 'migrations', name), { recursive: true });
  const file = join(dir, 'token-clash.db');
  const client = new DatabaseSync(file);
  migrate(drizzle({ client }), { migrationsFolder: join(dir, 'migrations') });
  for (const row of rowsToWrite) {
    const columns = Object.keys(row);
    client.prepare(`INSERT INTO challenges (host_id, host_name, ${columns.join(', ')}) VALUES ('t1', 'Ana', ${columns.map(() => '?').join(', ')})`).run(...Object.values(row));
  }
  client.close();
  return file;
}

const rawRows = (file: string) => new DatabaseSync(file).prepare('SELECT * FROM challenges ORDER BY id').all().map((row) => ({ ...row }));

test('old rooms without mode or visibility become private team battles; nothing else changes', () => {
  const file = databaseAt([INITIAL], rows);
  const before = rawRows(file);
  const db = openDatabase(file);
  const after = rawRows(file);

  const defaults = { mode: 'team', visibility: 'private' };
  const addedLater = { staging: null, format: null, partners: null };
  assert.deepEqual(
    after,
    before.map((row) => ({ ...row, ...addedLater, mode: row.mode ?? defaults.mode, visibility: row.visibility ?? defaults.visibility })),
  );
  const read = Object.fromEntries(new DrizzleChallengeRepository(db).all().map((c) => [c.id, [c.mode, c.visibility]]));
  assert.deepEqual(read, {
    'old-open': ['team', 'private'],
    'old-done': ['team', 'private'],
    'no-visibility': ['random', 'private'],
    current: ['random', 'public'],
    match: ['team', 'private'],
  });
  const indexes = new DatabaseSync(file).prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'challenges' AND sql IS NOT NULL ORDER BY name").all();
  assert.deepEqual(indexes.map((index) => index.name), ['challenges_guest', 'challenges_host', 'challenges_status', 'challenges_tournament']);
});

test('a NULL written by a rollback between the two steps is filled before the column becomes NOT NULL', () => {
  const rolledBack = { id: 'rolled-back', status: 'open', mode: null, visibility: null, host_team: '[]', created_at: 8 };
  const file = databaseAt([INITIAL, BACKFILL], [rolledBack]);
  const challenge = new DrizzleChallengeRepository(openDatabase(file)).findById('rolled-back');
  assert.deepEqual([challenge?.mode, challenge?.visibility], ['team', 'private']);
  assert.throws(() => new DatabaseSync(file).prepare("INSERT INTO challenges (id, status, host_id, host_name, host_team, created_at) VALUES ('x', 'open', 't1', 'Ana', '[]', 9)").run(), /NOT NULL/);
});

test('challenges written before formats existed read as singles, and so does a row a rollback writes without a format', () => {
  const before = readdirSync(MIGRATIONS_DIR).filter((name) => name < FORMAT);
  const current = rows.map((row) => ({ ...row, mode: row.mode ?? 'team', visibility: row.visibility ?? 'private' }));
  const file = databaseAt(before, current);
  new DrizzleChallengeRepository(openDatabase(file));
  new DatabaseSync(file).prepare("INSERT INTO challenges (id, status, mode, visibility, host_id, host_name, host_team, created_at) VALUES ('rolled-back', 'open', 'team', 'private', 't1', 'Ana', '[]', 9)").run();
  const repository = new DrizzleChallengeRepository(openDatabase(file));
  assert.deepEqual(
    rawRows(file).map((row) => [row.id, row.format, row.partners]),
    ['current', 'match', 'no-visibility', 'old-done', 'old-open', 'rolled-back'].map((id) => [id, null, null]),
  );
  assert.equal(repository.findById('rolled-back')?.lineup.format, 'singles');
  assert.deepEqual(new Set(repository.all().map((challenge) => challenge.lineup.format)), new Set(['singles']));
});

test('a duo challenge keeps its partners across a save and a read', () => {
  const file = databaseAt(readdirSync(MIGRATIONS_DIR), []);
  const repository = new DrizzleChallengeRepository(openDatabase(file));
  const caro: Guest = { id: 't3', name: 'Caro', team: [] };
  const dani: Guest = { id: 't4', name: 'Dani', team: [] };
  const lineup = { format: 'duo' as const, hostPartner: caro, guestPartner: dani };
  repository.save(
    Challenge.restore({ id: 'duo', hostId: 't1', hostName: 'Ana', hostTeam: [], guestId: 't2', guestName: 'Beto', guestTeam: [], mode: 'team', visibility: 'private', lineup, status: 'active', createdAt: 1 }),
  );
  assert.deepEqual(new DrizzleChallengeRepository(openDatabase(file)).findById('duo')?.lineup, lineup);
  assert.deepEqual(rawRows(file).map((row) => [row.format, JSON.parse(String(row.partners))]), [['duo', { host: caro, guest: dani }]]);
});

test('an Eternamax in a past or open battle becomes the original Eternatus, and no other number changes', () => {
  const before = readdirSync(MIGRATIONS_DIR).filter((name) => name < ETERNAMAX_RETIRED);
  const withSpecies = (id: number) => JSON.stringify([{ id: 'm1', finalID: id, baseID: id, level: 10190 }, { id: 'm2', finalID: 25, baseID: 172 }]);
  const partners = (id: number) => JSON.stringify({ host: { id: 't3', name: 'Caro', team: JSON.parse(withSpecies(id)) }, guest: null });
  const ended = (sprite: string, name: string) => JSON.stringify({ winner: 0, sides: [{ team: [{ name, speciesName: name, sprite, hp: 10190 }] }, { team: [{ name: 'Rayo', speciesName: 'Pikachu', sprite: '25' }] }] });
  const file = databaseAt(before, [
    { id: 'battle', status: 'finished', mode: 'team', visibility: 'private', host_team: withSpecies(10190), guest_team: withSpecies(10190), partners: partners(10190), final: ended('eternatus-eternamax', 'Eternatus Dinamax Infinito'), created_at: 1 },
    { id: 'other', status: 'finished', mode: 'team', visibility: 'private', host_team: withSpecies(10191), final, created_at: 2 },
  ]);
  const untouched = rawRows(file)[1];
  openDatabase(file);
  const [battle, other] = rawRows(file);
  assert.deepEqual([battle.host_team, battle.guest_team, battle.partners, battle.final], [withSpecies(890), withSpecies(890), partners(890), ended('890', 'Eternatus')]);
  assert.deepEqual(other, untouched);
});
