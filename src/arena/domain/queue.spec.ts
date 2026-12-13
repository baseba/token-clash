import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Party } from './party.js';
import { pairUp } from './queue.js';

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
