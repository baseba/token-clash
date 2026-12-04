import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DomainError } from '../../shared/domain/errors.js';
import { Party } from './party.js';

const ana = { id: 'ana', name: 'Ana' };
const solo = () => Party.open({ id: 'p1', format: 'doubles', leader: ana });
const kindOf = (run: () => void) => {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return error.kind;
    throw error;
  }
  return null;
};

test('a solo queue entry is a party of one, full at birth and gathering until it searches', () => {
  const party = solo();
  assert.deepEqual([party.id, party.format, party.leaderId, party.members, party.full, party.waiting], ['p1', 'doubles', 'ana', [ana], true, true]);
  assert.deepEqual(party.state, { kind: 'gathering' });
  assert.equal(party.isMember('ana'), true);
  assert.equal(party.isMember('beto'), false);
  assert.equal(party.isMember(null), false);
});

test('the duo queue is not open yet', () => {
  assert.equal(kindOf(() => Party.open({ id: 'p2', format: 'duo', leader: ana })), 'invalid');
});

test('only the leader starts and stops the search, and searching twice keeps the first time', () => {
  const party = solo();
  assert.equal(kindOf(() => party.search('beto', 10)), 'forbidden');
  assert.equal(kindOf(() => party.search(null, 10)), 'forbidden');
  party.search('ana', 10);
  party.search('ana', 20);
  assert.deepEqual(party.state, { kind: 'searching', since: 10 });
  assert.equal(kindOf(() => party.stop('beto')), 'forbidden');
  party.stop('ana');
  assert.deepEqual(party.state, { kind: 'gathering' });
  party.stop('ana');
  assert.deepEqual(party.state, { kind: 'gathering' });
});

test('a matched party holds its battle and stops waiting: no more search, no AI, no second match', () => {
  const party = solo();
  party.search('ana', 10);
  party.matched('battle-1');
  assert.deepEqual(party.state, { kind: 'matched', challengeId: 'battle-1' });
  assert.equal(party.waiting, false);
  assert.equal(kindOf(() => party.search('ana', 30)), 'conflict');
  assert.equal(kindOf(() => party.matched('battle-2')), 'conflict');
  assert.equal(party.aiBlocker('ana')?.kind, 'conflict');
  party.stop('ana');
  party.leave('ana');
  assert.deepEqual(party.state, { kind: 'matched', challengeId: 'battle-1' });
});

test('the AI is the leader\'s choice, while gathering or searching', () => {
  const party = solo();
  assert.equal(party.aiBlocker('beto')?.kind, 'forbidden');
  assert.equal(party.aiBlocker(null)?.kind, 'forbidden');
  assert.equal(party.aiBlocker('ana'), null);
  party.search('ana', 10);
  assert.equal(party.aiBlocker('ana'), null);
  party.matched('ai-battle');
  assert.deepEqual(party.state, { kind: 'matched', challengeId: 'ai-battle' });
});

test('the leader leaving closes the party, and a closed party never searches or matches again', () => {
  const party = solo();
  party.search('ana', 10);
  party.leave('beto');
  assert.deepEqual(party.state, { kind: 'searching', since: 10 });
  party.leave('ana');
  assert.deepEqual(party.state, { kind: 'closed' });
  assert.equal(party.waiting, false);
  assert.equal(kindOf(() => party.search('ana', 20)), 'conflict');
  assert.equal(kindOf(() => party.matched('battle-1')), 'conflict');
  assert.equal(party.aiBlocker('ana')?.kind, 'conflict');
});
