import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../shared/domain/random.js';
import { buildAiTeam } from '../../combat/domain/ai.js';
import { createBattle } from '../../combat/domain/battle.js';
import { Challenge } from '../domain/challenge.js';
import type { ClientConnection } from './connection.js';
import { Presence, someoneAbsent, tournamentWatchKey, watchKey, type BattlePhase, type Room } from './presence.js';

const challenge = (id: string) => Challenge.open({ id, host: { id: 'ana', name: 'Ana' }, hostTeam: [], mode: 'team', visibility: 'private', at: 1 });

const tournamentMatch = (id: string, tournamentId: string) =>
  Challenge.tournamentMatch({
    id,
    host: { id: 'ana', name: 'Ana', team: [], ai: null },
    guest: { id: 'beto', name: 'Beto', team: [], ai: null },
    mode: 'team',
    tournamentId,
    round: 1,
    match: 1,
    at: 1,
  });

const nowhere = () => false;

const connection = (trainerId: string): ClientConnection => ({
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

function inBattle(room: Room, startedAt: number): BattlePhase {
  const entries = buildAiTeam({ difficulty: 'easy', random: rng(room.challenge.id) }).slice(0, 3);
  const battle = createBattle({ id: room.challenge.id, sides: [{ trainerId: 'ana', name: 'Ana', entries }, { trainerId: 'beto', name: 'Beto', entries }], random: rng('battle') });
  const phase: BattlePhase = { kind: 'battle', battle, startedAt, deadline: null, jevAsked: new Set(), away: new Map(), autopilot: new Set(), surrenders: new Set() };
  room.phase = phase;
  return phase;
}

test('a room is found by its challenge and heard by everyone inside until it is dropped empty', () => {
  const presence = new Presence();
  const duel = challenge('c1');
  assert.equal(presence.findRoom('c1'), undefined);
  assert.deepEqual(presence.roomAudience('c1'), []);
  const room = presence.room(duel);
  const ana = connection('ana');
  room.sockets.add(ana);
  assert.equal(presence.findRoom('c1'), room);
  assert.deepEqual(presence.roomAudience('c1'), [ana]);
  presence.dropIfEmpty(room);
  assert.equal(presence.findRoom('c1'), room, 'a room with someone inside stays');
  room.sockets.delete(ana);
  presence.dropIfEmpty(room);
  assert.equal(presence.findRoom('c1'), undefined);
  assert.notEqual(presence.room(duel), room, 'the challenge gets a fresh room');
});

test('dropping a room that was already replaced leaves the new room of that challenge alone', () => {
  const presence = new Presence();
  const duel = challenge('c1');
  const stale = presence.room(duel);
  presence.dropIfEmpty(stale);
  const fresh = presence.room(duel);
  presence.dropIfEmpty(stale);
  assert.equal(presence.findRoom('c1'), fresh);
});

test('the battles open to watch are the active ones whose players allowed watchers, newest first', () => {
  const presence = new Presence();
  const rooms = Object.fromEntries(['older', 'newer', 'closed', 'finished', 'waiting'].map((id) => [id, presence.room(challenge(id))]));
  inBattle(rooms.older, 1);
  inBattle(rooms.newer, 2);
  inBattle(rooms.closed, 3);
  inBattle(rooms.finished, 4).battle.status = 'finished';
  for (const id of ['older', 'newer', 'finished', 'waiting']) presence.setWatchers(watchKey(rooms[id].challenge), true);
  assert.deepEqual(presence.battlesOpenToWatch().map((room) => room.challenge.id), ['newer', 'older']);
});

test('a tournament battle is open to watch once its tournament is, not by its own challenge', () => {
  const presence = new Presence();
  const match = presence.room(tournamentMatch('m1', 't1'));
  inBattle(match, 5);
  presence.setWatchers(`c:${match.challenge.id}`, true);
  assert.deepEqual(presence.battlesOpenToWatch(), []);
  presence.setWatchers(tournamentWatchKey('t1'), true);
  assert.deepEqual(presence.battlesOpenToWatch().map((room) => room.challenge.id), ['m1']);
});

test('a battle opened to watchers can be closed again, and leaves the live list', () => {
  const presence = new Presence();
  const room = presence.room(challenge('c1'));
  inBattle(room, 1);
  presence.setWatchers(watchKey(room.challenge), true);
  assert.equal(presence.watchable('c:c1'), true);
  presence.setWatchers(watchKey(room.challenge), false);
  assert.equal(presence.watchable('c:c1'), false);
  assert.deepEqual(presence.battlesOpenToWatch(), []);
});

test('a room left empty keeps its watchers choice while it still waits for a rival, forgets it once it played, and a tournament keeps it for its next match', () => {
  const presence = new Presence();
  const team = buildAiTeam({ difficulty: 'easy', random: rng('queue') }).slice(0, 2);
  const waiting = presence.room(challenge('c1'));
  const played = presence.room(Challenge.queued({ id: 'q1', home: { id: 'ana', name: 'Ana', team }, away: { id: 'beto', name: 'Beto', team }, lineup: { format: 'doubles' }, at: 1 }));
  const match = presence.room(tournamentMatch('m1', 't1'));
  for (const room of [waiting, played, match]) presence.setWatchers(watchKey(room.challenge), true);
  for (const room of [waiting, played, match]) presence.dropIfEmpty(room);
  assert.deepEqual([presence.watchable('c:c1'), presence.watchable('c:q1'), presence.watchable(tournamentWatchKey('t1'))], [true, false, true]);
});

test('a player counts as absent only in tournament and queue matches, where the clock runs short for them', () => {
  const presence = new Presence();
  const team = buildAiTeam({ difficulty: 'easy', random: rng('queue') }).slice(0, 2);
  const queued = presence.room(Challenge.queued({ id: 'q1', home: { id: 'ana', name: 'Ana', team }, away: { id: 'beto', name: 'Beto', team }, lineup: { format: 'doubles' }, at: 1 }));
  const tournament = presence.room(tournamentMatch('m1', 't1'));
  const room = presence.room(challenge('c1'));
  const sides = [{ trainerId: 'ana' }, { trainerId: 'beto' }];
  for (const shown of [queued, tournament, room]) shown.sockets.add(connection('ana'));
  assert.deepEqual([queued, tournament, room].map((shown) => someoneAbsent(shown, sides)), [true, true, false]);
  for (const shown of [queued, tournament, room]) shown.sockets.add(connection('beto'));
  assert.deepEqual([queued, tournament, room].map((shown) => someoneAbsent(shown, sides)), [false, false, false]);
});
