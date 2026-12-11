import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAiTeam } from '../../combat/domain/ai.js';
import { choices, createBattle, type SlotCount } from '../../combat/domain/battle.js';
import { rng } from '../../shared/domain/random.js';
import { Challenge, SINGLES } from '../domain/challenge.js';
import type { ClientConnection } from './connection.js';
import type { BattlePhase, Room } from './presence.js';
import { frameFor } from './room-frames.js';

const nowhere = () => false;

const connection = (trainerId: string | null): ClientConnection => ({
  trainerId,
  roomId: null,
  tourId: null,
  partyId: null,
  open: true,
  send: () => {},
  signIn: () => {},
  enterRoom: nowhere,
  follow: nowhere,
  enterParty: nowhere,
});

function roomWith(slots: SlotCount): Room & { phase: BattlePhase } {
  const entries = buildAiTeam({ difficulty: 'easy', random: rng('frames') }).slice(0, 4);
  const challenge = Challenge.againstAi({ id: `room-${slots}`, host: { id: 'ana', name: 'Ana' }, hostTeam: entries, ai: { id: 'ai:easy', level: 'easy' }, aiTeam: entries, mode: 'team', lineup: slots === 2 ? { format: 'doubles' } : SINGLES, at: 1 });
  const battle = createBattle({ id: challenge.id, slots, sides: [{ trainerId: 'ana', name: 'Ana', entries }, { trainerId: 'ai:easy', name: 'IA', entries }], random: rng('battle') });
  return { challenge, sockets: new Set(), phase: { kind: 'battle', battle, startedAt: 1, deadline: null, jevAsked: new Set(), away: new Map(), autopilot: new Set(), surrenders: new Set() }, timer: null };
}

test('a one-slot battle frame keeps exactly the keys it always had', () => {
  const frame = frameFor(roomWith(1), connection('ana'), { type: 'start' });
  assert.deepEqual(Object.keys(frame), ['type', 'state', 'you', 'actions', 'forced', 'deadline', 'watchers']);
});

test('a two-slot battle frame tells the seat what it owes for each slot and where each move may aim', () => {
  const room = roomWith(2);
  const frame = frameFor(room, connection('ana'), { type: 'start' });
  assert.deepEqual(Object.keys(frame), ['type', 'state', 'you', 'actions', 'forced', 'deadline', 'watchers', 'seat', 'choices']);
  assert.equal(frame.seat, 0);
  assert.deepEqual(frame.choices, choices(room.phase.battle, 0));
  assert.deepEqual((frame.choices as { at: unknown }[]).map((choice) => choice.at), [{ side: 0, slot: 0 }, { side: 0, slot: 1 }]);
});

test('a watcher of a two-slot battle has no seat and nothing to choose', () => {
  const frame = frameFor(roomWith(2), connection(null), { type: 'start' });
  assert.equal(frame.seat, null);
  assert.deepEqual(frame.choices, []);
});

test('in a duo countdown each partner counts as a player of their side, and only an outsider watches', () => {
  const team = buildAiTeam({ difficulty: 'easy', random: rng('duo-countdown') });
  const challenge = Challenge.queued({
    id: 'duo-countdown',
    home: { id: 'ana', name: 'Ana', team },
    away: { id: 'beto', name: 'Beto', team },
    lineup: { format: 'duo', hostPartner: { id: 'caro', name: 'Caro', team }, guestPartner: { id: 'dani', name: 'Dani', team } },
    at: 1,
  });
  const player = (id: string, name: string) => ({ id, name, avatar: 'avatar', frame: null, ai: null, wins: 0, losses: 0, rosterSize: 6, shinies: 0 });
  const players = [{ ...player('ana', 'Ana'), partner: player('caro', 'Caro') }, { ...player('beto', 'Beto'), partner: player('dani', 'Dani') }];
  const room: Room = { challenge, sockets: new Set(), phase: { kind: 'countdown', startedAt: 1, endsAt: 1, players, tournament: null, waiting: null }, timer: null };
  const youOf = (trainerId: string | null) => frameFor(room, connection(trainerId), { type: 'countdown' }).you;
  assert.deepEqual(['ana', 'beto', 'caro', 'dani', 'eva', null].map(youOf), [0, 1, 0, 1, null, null]);
  const shown = frameFor(room, connection('caro'), { type: 'countdown' }).players as { name: string; partner?: { name: string } }[];
  assert.deepEqual(shown.map((one) => [one.name, one.partner?.name]), [['Ana', 'Caro'], ['Beto', 'Dani']], 'each side shows its pair');
});
