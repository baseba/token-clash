import { test } from 'node:test';
import assert from 'node:assert/strict';
import { towerRunToDomain, towerRunToRow } from './tower.mapper.js';
import type { TowerRunRow } from './tower.schema.js';

const won = { floor: 3, room: 'tough' as const, won: true, growth: [] };
const lost = { floor: 4, won: false, growth: [] };

const row = (changes: Partial<TowerRunRow>): TowerRunRow => ({
  id: 'run',
  trainerId: 'ana',
  difficulty: 'mid',
  length: 10,
  seed: 'run',
  status: 'drafting',
  floor: 4,
  party: [],
  offers: [],
  rewards: [],
  offered: [{ floor: 3, kind: 'tm', detail: 'thunderbolt' }],
  taught: ['thunderbolt'],
  room: null,
  picks: 0,
  rerolls: 0,
  rolls: {},
  log: [],
  detourAt: null,
  restedAt: null,
  twist: null,
  challengeId: null,
  lastResult: null,
  cleared: 3,
  createdAt: 1_000,
  updatedAt: 2_000,
  finishedAt: null,
  ...changes,
});

const saved: readonly TowerRunRow[] = [
  row({ status: 'drafting', floor: 1, cleared: 0 }),
  row({ status: 'climbing' }),
  row({ status: 'climbing', room: 'tough', challengeId: 'battle', lastResult: won }),
  row({ status: 'resting', lastResult: won }),
  row({ status: 'lost', room: 'calm', lastResult: lost, finishedAt: 2_000 }),
  row({ status: 'cleared', floor: 10, cleared: 10, lastResult: { ...won, floor: 10 }, finishedAt: 2_000 }),
  row({ status: 'abandoned', room: 'tough', lastResult: won, finishedAt: 2_000 }),
  row({ status: 'abandoned', floor: 1, cleared: 0, finishedAt: 2_000 }),
];

test('every run status reads back from its row and saves the same columns', () => {
  for (const stored of saved) {
    const { restedAt, ...columns } = stored;
    assert.equal(restedAt, null);
    assert.deepEqual(towerRunToRow(towerRunToDomain(stored)), columns, stored.status);
  }
});

test('a run that rested, lost or cleared needs the floor it played, and a finished run its end time', () => {
  assert.throws(() => towerRunToDomain(row({ status: 'resting' })), /resting tower run run has no lastResult/);
  assert.throws(() => towerRunToDomain(row({ status: 'lost', finishedAt: 2_000 })), /lost tower run run has no lastResult/);
  assert.throws(() => towerRunToDomain(row({ status: 'cleared', finishedAt: 2_000 })), /cleared tower run run has no lastResult/);
  assert.throws(() => towerRunToDomain(row({ status: 'lost', lastResult: lost })), /lost tower run run has no finishedAt/);
  assert.throws(() => towerRunToDomain(row({ status: 'cleared', lastResult: won })), /cleared tower run run has no finishedAt/);
  assert.throws(() => towerRunToDomain(row({ status: 'abandoned' })), /abandoned tower run run has no finishedAt/);
});

test('a run with a status the tower does not know is refused when it loads', () => {
  assert.throws(() => towerRunToDomain(row({ status: 'paused' })), /tower run run has the unknown status paused/);
});
