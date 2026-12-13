import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HistoryQueryDto } from './history-query.dto.js';
import { NewChallengeDto } from './new-challenge.dto.js';
import { NewPartyDto } from './new-party.dto.js';
import { NewTournamentDto } from './new-tournament.dto.js';
import { AddAisDto, SetReadyDto } from './tournament-actions.dto.js';

test('an empty "new battle" is a public team battle', () => {
  assert.deepEqual(NewChallengeDto.parse({}), { mode: 'team', visibility: 'public', format: 'singles' });
  assert.deepEqual(NewChallengeDto.parse({ mode: 'random', ai: 'hard' }), { mode: 'random', visibility: 'public', format: 'singles', ai: 'hard' });
});

test('a new battle names its format from the domain list', () => {
  assert.equal(NewChallengeDto.parse({ format: 'doubles', ai: 'easy' }).format, 'doubles');
  assert.equal(NewChallengeDto.parse({ format: 'duo' }).format, 'duo');
  assert.equal(NewChallengeDto.safeParse({ format: 'triples' }).success, false);
});

test('a party names the queue it waits in, from the domain list of queue formats', () => {
  assert.deepEqual(NewPartyDto.parse({ format: 'doubles' }), { format: 'doubles', mode: 'team', visibility: 'private' });
  assert.deepEqual(NewPartyDto.parse({ format: 'duo' }), { format: 'duo', mode: 'team', visibility: 'private' });
  assert.equal(NewPartyDto.safeParse({}).success, false);
  assert.equal(NewPartyDto.safeParse({ format: 'singles' }).success, false);
});

test('a party opened from the end of a battle names that battle, so the pair can find each other again', () => {
  assert.deepEqual(NewPartyDto.parse({ format: 'duo', rematchOf: 'room-1' }), { format: 'duo', mode: 'team', visibility: 'private', rematchOf: 'room-1' });
  assert.equal(NewPartyDto.safeParse({ format: 'duo', rematchOf: 7 }).success, false);
});

test('a 2 vs 2 party picks its battle mode and whether it shows in Salas abiertas, from the domain lists', () => {
  assert.deepEqual(NewPartyDto.parse({ format: 'duo', mode: 'random', visibility: 'private' }), { format: 'duo', mode: 'random', visibility: 'private' });
  assert.equal(NewPartyDto.safeParse({ format: 'duo', mode: 'chaos' }).success, false);
  assert.equal(NewPartyDto.safeParse({ format: 'duo', visibility: 'friends' }).success, false);
});

test('values outside the allowed ones are rejected instead of silently replaced', () => {
  assert.equal(NewChallengeDto.safeParse({ mode: 'chaos' }).success, false);
  assert.equal(NewChallengeDto.safeParse([]).success, false);
  assert.equal(NewTournamentDto.safeParse({ size: 5 }).success, false);
  assert.equal(NewTournamentDto.parse({}).size, 8);
  assert.equal(AddAisDto.safeParse({ level: 'hard', count: 0 }).success, false);
});

test('a tournament ready with no body means ready', () => {
  assert.deepEqual(SetReadyDto.parse({}), { ready: true });
  assert.deepEqual(SetReadyDto.parse({ ready: false }), { ready: false });
});

test('query values arrive as text and become numbers', () => {
  assert.deepEqual(HistoryQueryDto.parse({}), { offset: 0, limit: 30 });
  assert.deepEqual(HistoryQueryDto.parse({ offset: '30', limit: '10' }), { offset: 30, limit: 10 });
  assert.equal(HistoryQueryDto.safeParse({ limit: '500' }).success, false);
});
