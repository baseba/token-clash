import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explore, pick, type Command, type Machine } from '../../../test/state-machine.js';
import { AI_LEVELS } from '../../combat/domain/ai.js';
import type { Random } from '../../shared/domain/random.js';
import { AI_NAMES } from './challenge.js';
import { isFull, Tournament, TOURNAMENT_SIZES, type TournamentStatus } from './tournament.js';

interface Venue {
  tournament: Tournament;
  clock: number;
  matches: number;
}

const STATUSES: readonly TournamentStatus[] = ['open', 'running', 'finished', 'cancelled', 'abandoned'];
const TERMINAL: readonly TournamentStatus[] = ['finished', 'cancelled', 'abandoned'];
const HOST = { id: 'host', name: 'Host' };
const HUMANS = [HOST, ...['pia', 'quique', 'rocio', 'sole', 'tito'].map((id) => ({ id, name: id }))];

function assertBracket(tournament: Tournament): void {
  const bracket = tournament.bracket;
  assert.ok(bracket, 'a drawn tournament has a bracket');
  assert.equal(bracket.length, Math.log2(tournament.size), 'one round per halving of the seats');
  bracket.forEach((round, roundIndex) => assert.equal(round.length, tournament.size / 2 ** (roundIndex + 1), `round ${roundIndex} has half the matches of the one before`));
  const drawn = bracket[0].flatMap((match) => [match.seatA, match.seatB]);
  assert.deepEqual([...drawn].sort((a, b) => a! - b!), Array.from({ length: tournament.size }, (_, i) => i), 'the first round seats everyone exactly once');
  bracket.forEach((round, roundIndex) =>
    round.forEach((match, index) => {
      if (match.winner !== null) assert.ok(match.winner === match.seatA || match.winner === match.seatB, `match ${roundIndex}.${index} was won by one of its two seats`);
      if (match.winner !== null) assert.ok(match.challengeId, `match ${roundIndex}.${index} was played before it had a winner`);
      if (roundIndex === 0) return;
      const [left, right] = [bracket[roundIndex - 1][2 * index], bracket[roundIndex - 1][2 * index + 1]];
      assert.equal(match.seatA, left.winner, `match ${roundIndex}.${index} takes its first seat from the winner before it, never an orphan`);
      assert.equal(match.seatB, right.winner, `match ${roundIndex}.${index} takes its second seat from the winner before it, never an orphan`);
    }),
  );
}

function assertTournamentInvariants(tournament: Tournament): void {
  const { status, seats } = tournament;
  assert.ok(STATUSES.includes(status), `unknown status ${status}`);
  assert.ok((TOURNAMENT_SIZES as readonly number[]).includes(tournament.size));
  assert.ok(seats.length >= 1 && seats.length <= tournament.size, 'never more seats than the size');
  assert.equal(seats[0].id, tournament.hostId, 'the host keeps the first seat');
  assert.equal(seats[0].ai, null, 'the host is human');
  assert.equal(new Set(seats.map((seat) => seat.id)).size, seats.length, 'nobody sits twice');
  for (const seat of seats.filter((candidate) => candidate.ai)) assert.ok(seat.ready && seat.aiBase, `${seat.id} sits ready, with a name`);
  const aiBases = seats.flatMap((seat) => (seat.aiBase ? [seat.aiBase] : []));
  if (aiBases.length <= AI_NAMES.length) assert.equal(new Set(aiBases).size, aiBases.length, 'no two AIs share a name while names are left');
  const drawn = status === 'running' || status === 'finished' || status === 'abandoned';
  if (!drawn) {
    for (const field of ['bracket', 'startedAt', 'drawAt', 'nextAt', 'current', 'champion', 'finishedAt'] as const) assert.equal(tournament[field], undefined, `a ${status} tournament has no ${field}`);
    return;
  }
  assert.ok(isFull(tournament) && seats.every((seat) => seat.ready), 'only a full, ready room is drawn');
  assert.ok(tournament.startedAt !== undefined && tournament.startedAt >= tournament.createdAt);
  assertBracket(tournament);
  const final = tournament.bracket![tournament.bracket!.length - 1][0];
  assert.equal(final.winner !== null, status === 'finished', 'the final has a winner exactly when the tournament is finished');
  assert.equal(tournament.champion !== undefined, status === 'finished', 'only a finished tournament has a champion');
  assert.equal(tournament.finishedAt !== undefined, status === 'finished', 'only a finished tournament has an end time');
  if (status === 'finished') assert.ok(tournament.champion === final.winner && tournament.finishedAt! >= tournament.startedAt!);
  const current = tournament.current;
  if (status === 'finished') assert.ok(!current && tournament.nextAt === null, 'a finished tournament has no match in course nor scheduled');
  if (status === 'running') assert.equal(typeof tournament.nextAt === 'number', !current, 'a running tournament schedules its next match exactly when none is in course');
  if (current) {
    const match = tournament.bracket![current.round][current.index];
    assert.ok(match.seatA !== null && match.seatB !== null && match.winner === null, 'the match in course has two seats and no winner yet');
    assert.equal(match.challengeId, current.challengeId, 'the match in course points at its battle');
  }
}

function start(random: Random, seed: number): Venue {
  const tournament = Tournament.create({ id: `t${seed}`, host: HOST, mode: 'team', size: pick(random, TOURNAMENT_SIZES), visibility: 'public', at: 0 });
  return { tournament, clock: 0, matches: 0 };
}

const lobby = (tournament: Tournament) => tournament.status === 'open';
const isHost = (tournament: Tournament, trainerId: string) => trainerId === tournament.hostId;

const commands: readonly Command<Venue>[] = [
  {
    name: 'join',
    weight: 3,
    issue: ({ tournament }, random) => {
      const trainer = pick(random, HUMANS);
      return {
        label: `join(${trainer.id})`,
        legal: lobby(tournament) && !isFull(tournament) && tournament.seatOf(trainer.id) === -1,
        apply: () => {
          tournament.join(trainer);
          assert.equal(tournament.seats[tournament.seats.length - 1].ready, false, 'a human sits down not ready');
          return true;
        },
      };
    },
  },
  {
    name: 'leave',
    weight: 1,
    issue: ({ tournament }, random) => {
      const trainer = pick(random, HUMANS);
      return { label: `leave(${trainer.id})`, legal: lobby(tournament) && tournament.seatOf(trainer.id) > 0, apply: () => tournament.leave(trainer.id) };
    },
  },
  {
    name: 'kick',
    weight: 0.5,
    issue: ({ tournament }, random) => {
      const by = pick(random, HUMANS.slice(0, 2)).id;
      const index = Math.floor(random() * (tournament.size + 2)) - 1;
      return {
        label: `kick(${by}, ${index})`,
        legal: isHost(tournament, by) && lobby(tournament) && index > 0 && index < tournament.seats.length,
        apply: () => {
          tournament.kick(by, index);
          return true;
        },
      };
    },
  },
  {
    name: 'setReady',
    weight: 4,
    issue: ({ tournament }, random) => {
      const trainer = pick(random, HUMANS);
      const ready = random() < 0.9;
      return {
        label: `setReady(${trainer.id}, ${ready})`,
        legal: lobby(tournament) && tournament.seatOf(trainer.id) !== -1,
        apply: () => {
          tournament.setReady(trainer.id, ready);
          return true;
        },
      };
    },
  },
  {
    name: 'addAis',
    weight: 2,
    issue: ({ tournament }, random) => {
      const by = pick(random, HUMANS.slice(0, 2)).id;
      const level = pick(random, AI_LEVELS);
      const count = 1 + Math.floor(random() * tournament.size);
      return {
        label: `addAis(${by}, ${level}, ${count})`,
        legal: isHost(tournament, by) && lobby(tournament) && !isFull(tournament),
        apply: () => {
          tournament.addAis(by, level, count);
          return true;
        },
      };
    },
  },
  {
    name: 'close',
    weight: 0.5,
    issue: ({ tournament }, random) => {
      const by = pick(random, HUMANS.slice(0, 2)).id;
      return {
        label: `close(${by})`,
        legal: isHost(tournament, by) && lobby(tournament),
        apply: () => {
          tournament.close(by);
          return true;
        },
      };
    },
  },
  {
    name: 'start',
    weight: 3,
    issue: (venue, random) => {
      const { tournament } = venue;
      const at = (venue.clock += 1_000);
      return {
        label: 'start',
        legal: lobby(tournament) && isFull(tournament) && tournament.seats.every((seat) => seat.ready),
        apply: () => tournament.startIfReady({ at, firstMatchAt: at + 1_000, random }),
      };
    },
  },
  {
    name: 'startMatch',
    weight: 5,
    issue: (venue) => {
      const { tournament } = venue;
      if (tournament.status === 'running' && tournament.current) return null;
      const challengeId = `m${(venue.matches += 1)}`;
      return { label: `startMatch(${challengeId})`, legal: tournament.status === 'running', apply: () => tournament.startNextMatch(challengeId) !== null };
    },
  },
  {
    name: 'matchFinished',
    weight: 6,
    issue: (venue, random) => {
      const { tournament } = venue;
      const current = tournament.current;
      if (tournament.status !== 'running' || !current) return null;
      const match = tournament.bracket![current.round][current.index];
      const outsider = tournament.seats.find((_, seatIndex) => seatIndex !== match.seatA && seatIndex !== match.seatB)?.id ?? null;
      const winnerId = pick(random, [tournament.seats[match.seatA!].id, tournament.seats[match.seatB!].id, null, 'nobody', outsider]);
      const now = (venue.clock += 1_000);
      return {
        label: `matchFinished(${current.round}.${current.index}, ${winnerId})`,
        legal: winnerId === null || winnerId !== outsider,
        apply: () => {
          tournament.matchFinished(current, winnerId, { now, nextMatchAt: now + 1_000, random });
          return true;
        },
      };
    },
  },
  {
    name: 'restart',
    weight: 0.5,
    issue: ({ tournament }) => ({ label: 'restart', legal: tournament.status === 'running', apply: () => tournament.recoverAfterRestart() }),
  },
];

const machine: Machine<Venue, TournamentStatus> = {
  seeds: 150,
  steps: 100,
  start,
  aggregate: (venue) => venue.tournament,
  commands,
  edges: {
    join: ['open>open'],
    leave: ['open>open'],
    kick: ['open>open'],
    setReady: ['open>open'],
    addAis: ['open>open'],
    close: ['open>cancelled'],
    start: ['open>running'],
    startMatch: ['running>running'],
    matchFinished: ['running>running', 'running>finished'],
    restart: ['running>abandoned'],
  },
  terminal: TERMINAL,
  assertInvariants: (venue) => assertTournamentInvariants(venue.tournament),
};

test('a tournament walks only the edges of its graph, keeps its seats and bracket consistent after every command and never leaves a terminal status', () => {
  const coverage = explore(machine);
  assert.deepEqual([...coverage.refused].sort(), ['addAis', 'close', 'join', 'kick', 'leave', 'matchFinished', 'restart', 'setReady', 'start', 'startMatch']);
});
