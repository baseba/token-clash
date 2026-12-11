import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DomainError } from '../../shared/domain/errors.js';
import { Party, sideOfSeat } from './party.js';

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
const dani = { id: 'dani', name: 'Dani' };
const eva = { id: 'eva', name: 'Eva' };
const duo = (input: { mode?: 'team' | 'random'; matchmaking?: boolean } = {}) => Party.open({ id: 'p2', format: 'duo', leader: ana, ...input });
const seated = (party: Party) => party.seats.map((seat) => seat?.id ?? null);

test('a 2 vs 2 room opens with four seats, its leader on the first one, in team mode by friend invite', () => {
  const party = duo();
  assert.deepEqual([party.solo, party.full, party.mode, party.matchmaking, seated(party)], [false, false, 'team', false, ['ana', null, null, null]]);
  assert.deepEqual([sideOfSeat(0), sideOfSeat(1), sideOfSeat(2), sideOfSeat(3)], [0, 0, 1, 1]);
  const random = duo({ mode: 'random', matchmaking: true });
  assert.deepEqual([random.mode, random.matchmaking], ['random', true]);
});

test('a friend with the link sits beside the leader, the next ones sit across, and a fifth is refused', () => {
  const party = duo();
  party.join(beto);
  party.join(beto);
  party.join(caro);
  party.join(dani);
  assert.deepEqual([seated(party), party.full], [['ana', 'beto', 'caro', 'dani'], true]);
  assert.equal(party.joinBlocker('beto'), null, 'a member is already in');
  assert.equal(party.joinBlocker('eva')?.message, 'Esta sala ya está completa.');
  assert.equal(kindOf(() => party.join(eva)), 'conflict');
});

test('a player can ask for the other side, and sits on the leader side when it is full', () => {
  const party = duo();
  party.join(beto, 1);
  assert.deepEqual(seated(party), ['ana', null, 'beto', null]);
  party.join(caro, 1);
  party.join(dani, 1);
  assert.deepEqual(seated(party), ['ana', 'dani', 'beto', 'caro']);
});

test('nobody joins a solo party or a room that stopped waiting', () => {
  assert.equal(solo().joinBlocker('beto')?.kind, 'forbidden');
  const matched = duo();
  matched.join(beto);
  matched.matched('battle-1');
  assert.equal(matched.joinBlocker('caro')?.kind, 'conflict');
});

test('only the leader seats an AI, on a free seat, each with its own id and name, and frees seats but their own', () => {
  const party = duo();
  party.join(beto);
  assert.equal(kindOf(() => party.addAi('beto', 2, 'mid')), 'forbidden');
  assert.equal(kindOf(() => party.addAi('ana', 1, 'mid')), 'conflict');
  assert.equal(kindOf(() => party.addAi('ana', 7, 'mid')), 'invalid');
  party.addAi('ana', 2, 'mid', () => 0);
  party.addAi('ana', 3, 'mid', () => 0);
  const [, , first, second] = party.seats;
  assert.deepEqual([first?.id, second?.id, first?.ai, second?.ai], ['ai:mid#1', 'ai:mid#2', 'mid', 'mid']);
  assert.notEqual(first?.name, second?.name);
  assert.deepEqual([party.members.map((member) => member.id), party.full], [['ana', 'beto'], true]);
  assert.equal(kindOf(() => party.removeSeat('beto', 2)), 'forbidden');
  assert.equal(kindOf(() => party.removeSeat('ana', 0)), 'invalid');
  assert.equal(party.removeSeat('ana', 3).id, 'ai:mid#2');
  assert.equal(party.removeSeat('ana', 1).id, 'beto');
  assert.deepEqual(seated(party), ['ana', null, 'ai:mid#1', null]);
});

test('a 2 vs 2 room searches for players while it has free seats, and a full one does not need to', () => {
  const party = duo();
  party.search('ana', 10);
  assert.deepEqual(party.state, { kind: 'searching', since: 10 });
  const full = duo();
  for (const seat of [1, 2, 3]) full.addAi('ana', seat, 'easy');
  assert.equal(kindOf(() => full.search('ana', 10)), 'conflict');
});

test('a 2 vs 2 search needs every member connected, and names who is missing', () => {
  const party = duo();
  party.join(beto);
  assert.equal(kindOf(() => party.search('beto', 10)), 'forbidden');
  assert.equal(kindOf(() => party.search('ana', 10, (memberId) => memberId !== 'beto')), 'conflict');
  party.search('ana', 10, () => true);
  assert.equal(party.state.kind, 'searching');
});

test('the AI of a 2 vs 2 room sits in a seat instead of starting a battle', () => {
  assert.equal(duo().aiBlocker('ana')?.kind, 'forbidden');
});

test('a member who leaves frees the seat and the search goes on, and the leader leaving closes the room', () => {
  const party = duo();
  party.join(beto);
  party.search('ana', 10);
  party.leave('beto');
  assert.deepEqual([party.state, seated(party)], [{ kind: 'searching', since: 10 }, ['ana', null, null, null]]);
  party.leave('ana');
  assert.deepEqual(party.state, { kind: 'closed' });
});

test('a matched room keeps everyone seated', () => {
  const matched = duo();
  matched.join(beto);
  matched.matched('battle-1');
  matched.leave('beto');
  assert.deepEqual([matched.state, matched.members], [{ kind: 'matched', challengeId: 'battle-1' }, [ana, beto]]);
});

test('players from another room take the seats they were given, and a taken seat is refused', () => {
  const party = duo();
  party.seatAll([{ member: beto, seat: 2 }, { member: caro, seat: 3 }]);
  assert.deepEqual(seated(party), ['ana', null, 'beto', 'caro']);
  assert.equal(kindOf(() => party.seatAll([{ member: dani, seat: 2 }])), 'conflict');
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
