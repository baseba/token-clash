import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MatchRow, SeatRow, TournamentRow } from './arena.schema.js';
import { tournamentToDomain, tournamentToRows } from './arena.mapper.js';

const lobbyRow: TournamentRow = {
  id: 'T1',
  hostId: 'ana',
  mode: 'team',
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
