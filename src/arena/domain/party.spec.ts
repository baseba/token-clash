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

const beto = { id: 'beto', name: 'Beto' };
const caro = { id: 'caro', name: 'Caro' };
const duo = () => Party.open({ id: 'p2', format: 'duo', leader: ana });

test('a duo party opens with its leader alone and fills with one friend', () => {
  const party = duo();
  assert.deepEqual([party.solo, party.full, party.members], [false, false, [ana]]);
  assert.equal(party.joinBlocker('beto'), null);
  party.join(beto);
  party.join(beto);
  assert.deepEqual([party.full, party.members, party.leaderId], [true, [ana, beto], 'ana']);
  assert.equal(party.joinBlocker('beto'), null, 'a member is already in');
  assert.equal(party.joinBlocker('caro')?.message, 'Esta pareja ya está completa.');
  assert.equal(kindOf(() => party.join(caro)), 'conflict');
});

test('nobody joins a solo party or a duo party that stopped waiting', () => {
  assert.equal(solo().joinBlocker('beto')?.kind, 'forbidden');
  const matched = duo();
  matched.join(beto);
  matched.search('ana', 1);
  matched.matched('battle-1');
  assert.equal(matched.joinBlocker('caro')?.kind, 'conflict');
});

test('only a full duo party searches or plays the AI', () => {
  const party = duo();
  assert.equal(kindOf(() => party.search('ana', 10)), 'conflict');
  assert.equal(party.aiBlocker('ana')?.message, 'Falta tu compañero para jugar contra la IA.');
  party.join(beto);
  assert.equal(party.aiBlocker('beto')?.kind, 'forbidden', 'the friend does not choose the AI');
  assert.equal(party.aiBlocker('ana'), null);
  assert.equal(kindOf(() => party.search('beto', 10)), 'forbidden', 'the friend does not start the search');
  party.search('ana', 10);
  assert.deepEqual(party.state, { kind: 'searching', since: 10 });
});

test('a friend who leaves during a search frees the seat and sends the party back to gathering', () => {
  const party = duo();
  party.join(beto);
  party.search('ana', 10);
  party.leave('beto');
  assert.deepEqual([party.state, party.members, party.full], [{ kind: 'gathering' }, [ana], false]);
  party.join(caro);
  assert.deepEqual(party.members, [ana, caro]);
});

test('a friend leaving a matched party changes nothing, and the leader leaving a duo party closes it', () => {
  const matched = duo();
  matched.join(beto);
  matched.search('ana', 10);
  matched.matched('battle-1');
  matched.leave('beto');
  assert.deepEqual([matched.state, matched.members], [{ kind: 'matched', challengeId: 'battle-1' }, [ana, beto]]);
  const gathering = duo();
  gathering.join(beto);
  gathering.leave('ana');
  assert.deepEqual(gathering.state, { kind: 'closed' });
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

test('a duo search needs every member connected', () => {
  const party = duo();
  party.join({ id: 'beto', name: 'Beto' });
  assert.equal(kindOf(() => party.search('ana', 10, (memberId) => memberId !== 'beto')), 'conflict');
  assert.equal(party.state.kind, 'gathering');
  party.search('ana', 10, () => true);
  assert.equal(party.state.kind, 'searching');
});

test('a duo plays the AI only with every member connected, and names who is missing', () => {
  const party = duo();
  party.join(beto);
  const blocked = party.aiBlocker('ana', (memberId) => memberId !== 'beto');
  assert.equal(blocked?.kind, 'conflict');
  assert.equal(blocked?.message, 'Beto no está conectado: espera a que vuelva para jugar contra la IA.');
  assert.equal(party.aiBlocker('ana', () => true), null);
});

test('a party knows since when it searches, and nothing while it gathers', () => {
  const party = solo();
  assert.equal(party.searchingSince, null);
  party.search('ana', 10);
  assert.equal(party.searchingSince, 10);
});
