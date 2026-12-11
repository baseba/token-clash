import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Party } from './party.js';
import { nextMerge, pairUp } from './queue.js';

const party = (id: string, leaderId: string, searchingSince: number | null, mode: 'team' | 'random' = 'team') => {
  const opened = Party.open({ id, format: 'doubles', mode, leader: { id: leaderId, name: leaderId } });
  if (searchingSince !== null) opened.search(leaderId, searchingSince);
  return opened;
};
const ids = (pair: [Party, Party] | null) => pair?.map((paired) => paired.id) ?? null;

test('nobody to pair with: an empty queue, a lone searcher, or parties that are not searching', () => {
  assert.equal(pairUp([], 'doubles'), null);
  assert.equal(pairUp([party('p1', 'ana', 5)], 'doubles'), null);
  assert.equal(pairUp([party('p1', 'ana', 5), party('p2', 'beto', null)], 'doubles'), null);
  const matched = party('p3', 'caro', 1);
  matched.matched('battle-1');
  const closed = party('p4', 'dani', 2);
  closed.leave('dani');
  assert.equal(pairUp([party('p1', 'ana', 5), matched, closed], 'doubles'), null);
});

test('the two parties searching longest meet first, whatever order the map holds them in', () => {
  const parties = [party('late', 'ana', 30), party('first', 'beto', 10), party('second', 'caro', 20)];
  assert.deepEqual(ids(pairUp(parties, 'doubles')), ['first', 'second']);
});

test('a queue pairs only parties of its own format', () => {
  assert.equal(pairUp([party('p1', 'ana', 5), party('p2', 'beto', 6)], 'duo'), null);
});

test('a trainer is never paired with a party that already has them', () => {
  const parties = [party('p1', 'ana', 5), party('p2', 'ana', 6), party('p3', 'beto', 7)];
  assert.deepEqual(ids(pairUp(parties, 'doubles')), ['p1', 'p3']);
  assert.equal(pairUp([party('p1', 'ana', 5), party('p2', 'ana', 6)], 'doubles'), null);
});

test('a queue pairs only parties of the same battle mode', () => {
  assert.equal(pairUp([party('p1', 'ana', 5), party('p2', 'beto', 6, 'random')], 'doubles'), null);
  assert.deepEqual(ids(pairUp([party('p1', 'ana', 5, 'random'), party('p2', 'beto', 6), party('p3', 'caro', 7, 'random')], 'doubles')), ['p1', 'p3']);
});

const room = (id: string, members: string[], since: number | null, options: { mode?: 'team' | 'random'; ais?: number[] } = {}) => {
  const [leader, ...rest] = members;
  const opened = Party.open({ id, format: 'duo', mode: options.mode ?? 'team', leader: { id: leader, name: leader } });
  for (const member of rest) opened.join({ id: member, name: member });
  for (const seat of options.ais ?? []) opened.addAi(leader, seat, 'easy');
  if (since !== null) opened.search(leader, since);
  return opened;
};
const mergeOf = (parties: Party[]) => {
  const merge = nextMerge(parties);
  return merge && { host: merge.host.id, guest: merge.guest.id, seats: merge.placements.map(({ member, seat }) => `${member.id}@${seat}`) };
};

test('a lone searcher joins the oldest searching 2 vs 2 room, first beside its leader', () => {
  assert.deepEqual(mergeOf([room('late', ['beto'], 20), room('old', ['ana'], 10)]), { host: 'old', guest: 'late', seats: ['beto@1'] });
  assert.deepEqual(mergeOf([room('old', ['ana', 'caro'], 10), room('late', ['beto'], 20)]), { host: 'old', guest: 'late', seats: ['beto@2'] });
});

test('an invited pair stays together on one side, across from the room that has room for them', () => {
  assert.deepEqual(mergeOf([room('old', ['ana'], 10), room('pair', ['beto', 'caro'], 20)]), { host: 'old', guest: 'pair', seats: ['beto@2', 'caro@3'] });
  assert.equal(mergeOf([room('old', ['ana'], 10, { ais: [2] }), room('pair', ['beto', 'caro'], 20)]), null, 'no side has two free seats');
});

test('rooms meet only when searching, in the same mode, with free seats and nobody in common', () => {
  assert.equal(mergeOf([room('old', ['ana'], 10), room('idle', ['beto'], null)]), null);
  assert.equal(mergeOf([room('old', ['ana'], 10), room('dice', ['beto'], 20, { mode: 'random' })]), null);
  assert.equal(mergeOf([room('old', ['ana'], 10), room('again', ['ana'], 20)]), null);
  assert.deepEqual(mergeOf([room('dice', ['ana'], 10, { mode: 'random' }), room('team', ['beto'], 15), room('dice2', ['caro'], 20, { mode: 'random' })])?.guest, 'dice2');
});

test('a full room is not searching for anyone', () => {
  const full = room('full', ['ana', 'beto', 'caro', 'dani'], null);
  assert.equal(mergeOf([full, room('late', ['eva'], 20)]), null);
});
