import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChallengeRow, MatchRow, SeatRow, TournamentRow } from './arena.schema.js';
import { challengeToDomain, challengeToRow, tournamentToDomain, tournamentToRows } from './arena.mapper.js';

const lobbyRow: TournamentRow = {
  id: 'T1',
  hostId: 'ana',
  mode: 'team',
  format: 'singles',
  levelCap: null,
  size: 4,
  visibility: 'public',
  status: 'open',
  createdAt: 1,
  startedAt: null,
  drawAt: null,
  aiLevel: null,
  nextAt: null,
  current: null,
  champion: null,
  finishedAt: null,
};
const seats: SeatRow[] = ['ana', 'beto', 'caro', 'dani'].map((seatId, position) => ({ tournamentId: 'T1', position, seatId, name: seatId, ai: null, aiBase: null, ready: true }));
const match = (round: number, position: number, seatA: number, seatB: number, winner: number | null): MatchRow => ({ tournamentId: 'T1', round, position, seatA, seatB, winner, coinFlip: null, challengeId: winner === null ? null : `m${round}${position}` });
const playedBracket = [match(0, 0, 0, 1, 0), match(0, 1, 2, 3, 3), match(1, 0, 0, 3, 3)];

test('a tournament reads back from its rows into the same rows, in every status', () => {
  const finishedRow = { ...lobbyRow, status: 'finished', startedAt: 2, drawAt: 2, champion: 3, finishedAt: 9 };
  const runningRow = { ...lobbyRow, status: 'running', startedAt: 2, drawAt: 2, current: { round: 1, index: 0, challengeId: 'm10' } };
  const runningBracket = [match(0, 0, 0, 1, 0), match(0, 1, 2, 3, 3), { ...match(1, 0, 0, 3, null), challengeId: 'm10' }];
  for (const [row, matches] of [[lobbyRow, []], [finishedRow, playedBracket], [runningRow, runningBracket]] as const) {
    const rows = tournamentToRows(tournamentToDomain(row, seats, [...matches]));
    const { levelCap, aiLevel, ...stored } = row;
    assert.deepEqual(rows.tournament, stored);
    assert.deepEqual(rows.matches, matches);
  }
});

test('a tournament with an unknown status, a drawn one without its bracket or a finished one without its champion does not load', () => {
  assert.throws(() => tournamentToDomain({ ...lobbyRow, status: 'paused', startedAt: 2, drawAt: 2, champion: 0, finishedAt: 9 }, seats, playedBracket), /estado desconocido/);
  assert.throws(() => tournamentToDomain({ ...lobbyRow, status: 'running', startedAt: 2, drawAt: 2 }, seats, []), /sin su llave/);
  assert.throws(() => tournamentToDomain({ ...lobbyRow, status: 'finished', startedAt: 2, drawAt: 2, finishedAt: 9 }, seats, playedBracket), /sin campeón/);
});

const openRow: ChallengeRow = {
  id: 'c9',
  status: 'open',
  mode: 'team',
  levelCap: null,
  visibility: 'private',
  ai: null,
  aiOnly: null,
  hostId: 'ana',
  hostName: 'Ana',
  hostTeam: [],
  guestId: null,
  guestName: null,
  guestTeam: null,
  tournamentId: null,
  round: null,
  matchIndex: null,
  winnerId: null,
  turns: null,
  final: null,
  createdAt: 1,
  finishedAt: null,
  staging: null,
  format: 'singles',
  partners: null,
};
const rival = { guestId: 'beto', guestName: 'Beto', guestTeam: [] };

test('a challenge reads back from its row into the same row, in every status', () => {
  const finishedRow = { ...openRow, ...rival, status: 'finished', winnerId: 'ana', turns: 4, final: { winner: 0, sides: [] }, finishedAt: 5 };
  for (const row of [openRow, { ...openRow, ...rival, status: 'active' }, { ...openRow, ...rival, status: 'abandoned' }, { ...openRow, status: 'cancelled' }, { ...openRow, ...rival, status: 'expired' }, finishedRow, { ...finishedRow, winnerId: null }]) {
    const { levelCap, ...stored } = row;
    assert.deepEqual(challengeToRow(challengeToDomain(row)), stored);
  }
});

test('a challenge reads back from its row into the same row, in every format', () => {
  const caro = { id: 'caro', name: 'Caro', team: [] };
  const dani = { id: 'dani', name: 'Dani', team: [] };
  const active = { ...openRow, ...rival, status: 'active' };
  for (const row of [active, { ...active, format: 'doubles' }, { ...active, format: 'duo', partners: { host: caro, guest: dani } }, { ...active, format: 'duo', partners: { host: caro, guest: null } }]) {
    const { levelCap, ...stored } = row;
    assert.deepEqual(challengeToRow(challengeToDomain(row)), stored);
  }
  assert.deepEqual(challengeToDomain({ ...active, format: 'duo', partners: { host: caro, guest: dani } }).lineup, { format: 'duo', hostPartner: caro, guestPartner: dani });
});

test('a challenge written before formats existed reads as singles and is written back as singles', () => {
  const legacy = challengeToDomain({ ...openRow, ...rival, status: 'active', format: null });
  assert.deepEqual(legacy.lineup, { format: 'singles' });
  assert.equal(challengeToRow(legacy).format, 'singles');
});

test('a duo challenge without its partners or a challenge of an unknown format does not load', () => {
  assert.throws(() => challengeToDomain({ ...openRow, format: 'duo' }), /no tiene a las parejas/);
  assert.throws(() => challengeToDomain({ ...openRow, format: 'triples' }), /formato desconocido/);
});

test('a challenge with an unknown status, a battle in course without its rival or a finished one without its result does not load', () => {
  assert.throws(() => challengeToDomain({ ...openRow, status: 'paused' }), /estado desconocido/);
  assert.throws(() => challengeToDomain({ ...openRow, status: 'active' }), /no tiene rival/);
  assert.throws(() => challengeToDomain({ ...openRow, status: 'abandoned', guestId: 'beto' }), /no tiene rival/);
  assert.throws(() => challengeToDomain({ ...openRow, ...rival, status: 'finished', turns: 3, finishedAt: 2 }), /sin su resultado/);
  assert.equal(challengeToDomain({ ...openRow, status: 'cancelled' }).guest, null);
  assert.deepEqual(challengeToDomain({ ...openRow, ...rival, status: 'expired' }).guest, { id: 'beto', name: 'Beto', team: [] });
});
