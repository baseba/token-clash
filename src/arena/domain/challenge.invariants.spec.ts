import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explore, pick, type Command, type Machine } from '../../../test/state-machine.js';
import type { Random } from '../../shared/domain/random.js';
import { BATTLE_MODES, Challenge, MATCH_FORMATS, ROOM_MAX_AGE_MS, SINGLES, VISIBILITIES, type ChallengeStatus } from './challenge.js';

interface Room {
  challenge: Challenge;
  readyCheck: boolean;
}

const STATUSES: readonly ChallengeStatus[] = ['open', 'active', 'finished', 'cancelled', 'abandoned', 'expired'];
const TERMINAL: readonly ChallengeStatus[] = ['finished', 'cancelled', 'abandoned', 'expired'];
const HOST = { id: 'ana', name: 'Ana' };
const TRAINERS = [HOST, { id: 'beto', name: 'Beto' }, { id: 'caro', name: 'Caro' }];
const CREATED_AT = 1_000;

function assertChallengeInvariants(challenge: Challenge): void {
  const { status } = challenge;
  assert.ok(STATUSES.includes(status), `unknown status ${status}`);
  assert.ok(BATTLE_MODES.includes(challenge.mode) && VISIBILITIES.includes(challenge.visibility));
  assert.ok(challenge.id && challenge.hostId && challenge.hostName && Number.isFinite(challenge.createdAt));
  const seated = challenge.guestId !== undefined;
  assert.equal(challenge.guestName !== undefined, seated, 'a guest always comes with a name');
  assert.equal(challenge.guestTeam !== undefined, seated, 'a guest always comes with a team');
  if (seated) assert.notEqual(challenge.guestId, challenge.hostId, 'nobody fights themselves');
  const finished = status === 'finished';
  assert.equal(challenge.finishedAt !== undefined, finished, 'only a finished battle has an end time');
  assert.equal(challenge.turns !== undefined, finished, 'only a finished battle counts turns');
  assert.equal(challenge.final !== undefined, finished, 'only a finished battle keeps its final state');
  if (finished) assert.ok(challenge.finishedAt! >= challenge.createdAt && challenge.turns! >= 0);
  if (challenge.winnerId !== undefined) assert.ok(finished && [challenge.hostId, challenge.guestId].includes(challenge.winnerId), 'the winner is one of the two players');
  if (status === 'open') assert.ok(!seated && !challenge.ai && !challenge.tournamentId, 'an open room is a human duel waiting for a rival');
  if (status === 'active' || status === 'finished' || status === 'abandoned') assert.ok(seated, `a ${status} battle has two players`);
  if (status === 'cancelled' || status === 'expired') assert.ok(!challenge.tournamentId, 'a tournament match is never closed nor expires');
  if (status === 'expired') assert.ok(!challenge.ai, 'a battle against the AI never expires');
  if (challenge.ai) assert.equal(challenge.visibility, 'private', 'a battle against the AI is private');
  if (challenge.aiOnly) assert.ok(challenge.ai, 'an AI-only match has an AI');
  if (challenge.tournamentId) assert.ok(Number.isInteger(challenge.round) && Number.isInteger(challenge.match) && challenge.visibility === 'private');
  assert.ok(MATCH_FORMATS.includes(challenge.lineup.format));
  assert.equal(challenge.lineup.format, 'singles', 'nothing creates a doubles or duo challenge yet');
  const seats = challenge.seats();
  assert.equal(new Set(seats.map((seat) => seat.id)).size, seats.length, 'nobody sits twice');
  assert.deepEqual(seats.map((seat) => seat.side), seated ? [0, 1] : [0], 'singles seats the host on side 0 and the guest on side 1');
  assert.equal(challenge.sideOf(challenge.hostId), 0);
  if (seated) assert.equal(challenge.sideOf(challenge.guestId), 1);
  if (challenge.winnerId) assert.notEqual(challenge.sideOf(challenge.winnerId), null, 'the winner sits in the battle');
}

function start(random: Random, seed: number): Room {
  const id = `c${seed}`;
  const mode = pick(random, BATTLE_MODES);
  const roll = random();
  if (roll < 0.5) return { challenge: Challenge.open({ id, host: HOST, hostTeam: [], mode, visibility: pick(random, VISIBILITIES), at: CREATED_AT }), readyCheck: false };
  if (roll < 0.7)
    return { challenge: Challenge.againstAi({ id, host: HOST, hostTeam: [], ai: { id: 'ai:hard', level: 'hard', name: 'Rival' }, aiTeam: [], mode, lineup: SINGLES, at: CREATED_AT }), readyCheck: false };
  const [hostAi, guestAi] = pick(random, [
    [null, null],
    [null, 'easy'],
    ['mid', 'hard'],
  ]);
  const challenge = Challenge.tournamentMatch({
    id,
    host: { id: hostAi ? `ai:${hostAi}#1` : HOST.id, name: 'Local', team: [], ai: hostAi },
    guest: { id: guestAi ? `ai:${guestAi}#2` : 'beto', name: 'Visita', team: [], ai: guestAi },
    mode,
    tournamentId: 'T1',
    round: 0,
    match: 0,
    at: CREATED_AT,
  });
  return { challenge, readyCheck: false };
}

const waiting = (challenge: Challenge, readyCheck: boolean) => challenge.status === 'open' || (challenge.status === 'active' && readyCheck);
const claimedReadyCheck = ({ readyCheck }: Room, random: Random, unguarded: boolean) => readyCheck || (unguarded && random() < 0.5);

const commands: readonly Command<Room>[] = [
  {
    name: 'join',
    weight: 3,
    issue: (room, random) => {
      const guest = pick(random, TRAINERS);
      const { challenge } = room;
      return {
        label: `join(${guest.id})`,
        legal: challenge.status === 'open' && guest.id !== challenge.hostId,
        apply: () => {
          challenge.join(guest, { guestTeam: [], ...(challenge.mode === 'random' ? { hostTeam: [] } : {}) });
          room.readyCheck = true;
          return true;
        },
      };
    },
  },
  {
    name: 'leaveReadyCheck',
    weight: 2,
    issue: (room) =>
      room.challenge.status === 'active' && !room.readyCheck
        ? null
        : {
            label: 'leaveReadyCheck',
            legal: room.challenge.status === 'active',
            apply: () => {
              room.challenge.reopen();
              room.readyCheck = false;
              return true;
            },
          },
  },
  {
    name: 'countdown',
    weight: 2,
    issue: (room) =>
      room.readyCheck && room.challenge.status === 'active'
        ? {
            label: 'countdown',
            legal: true,
            apply: () => {
              room.readyCheck = false;
              return true;
            },
          }
        : null,
  },
  {
    name: 'cancel',
    weight: 2,
    issue: (room, random) => {
      const by = pick(random, [...TRAINERS.map((trainer) => trainer.id), undefined]);
      const readyCheck = claimedReadyCheck(room, random, !!room.challenge.tournamentId);
      const { challenge } = room;
      return {
        label: `cancel(${by}, readyCheck ${readyCheck})`,
        legal: by === challenge.hostId && !challenge.tournamentId && waiting(challenge, readyCheck),
        apply: () => {
          challenge.cancel(by, { readyCheck });
          room.readyCheck = false;
          return true;
        },
      };
    },
  },
  {
    name: 'expire',
    weight: 3,
    issue: (room, random) => {
      const age = pick(random, [0, ROOM_MAX_AGE_MS - 1, ROOM_MAX_AGE_MS, 2 * ROOM_MAX_AGE_MS]);
      const readyCheck = claimedReadyCheck(room, random, !!(room.challenge.ai || room.challenge.tournamentId));
      const { challenge } = room;
      return {
        label: `expire(+${age}, readyCheck ${readyCheck})`,
        legal: waiting(challenge, readyCheck) && !challenge.tournamentId && !challenge.ai && age >= ROOM_MAX_AGE_MS,
        apply: () => {
          if (!challenge.expire(challenge.createdAt + age, { readyCheck })) return false;
          room.readyCheck = false;
          return true;
        },
      };
    },
  },
  {
    name: 'finish',
    weight: 3,
    issue: (room, random) => {
      const { challenge } = room;
      if (challenge.status === 'active' && room.readyCheck) return null;
      const winnerId = pick(random, [challenge.hostId, challenge.guestId ?? null, null]);
      const turns = Math.floor(random() * 40);
      return {
        label: `finish(${winnerId})`,
        legal: challenge.status === 'active',
        apply: () => {
          challenge.finish({ winnerId, turns, final: { winner: null, sides: [] }, at: challenge.createdAt + turns * 1_000 });
          room.readyCheck = false;
          return true;
        },
      };
    },
  },
  {
    name: 'restart',
    weight: 1,
    issue: (room) => ({
      label: 'restart',
      legal: room.challenge.status === 'active',
      apply: () => {
        if (!room.challenge.recoverAfterRestart()) return false;
        room.readyCheck = false;
        return true;
      },
    }),
  },
];

const machine: Machine<Room, ChallengeStatus> = {
  seeds: 200,
  steps: 30,
  start,
  aggregate: (room) => room.challenge,
  commands,
  edges: {
    join: ['open>active'],
    leaveReadyCheck: ['active>open'],
    countdown: ['active>active'],
    cancel: ['open>cancelled', 'active>cancelled'],
    expire: ['open>expired', 'active>expired'],
    finish: ['active>finished'],
    restart: ['active>abandoned'],
  },
  terminal: TERMINAL,
  assertInvariants: (room) => assertChallengeInvariants(room.challenge),
};

test('a challenge walks only the edges of its graph, keeps its invariants after every command and never leaves a terminal status', () => {
  const coverage = explore(machine);
  assert.deepEqual([...coverage.refused].sort(), ['cancel', 'expire', 'finish', 'join', 'leaveReadyCheck', 'restart']);
});
