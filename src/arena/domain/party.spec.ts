import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DomainError } from '../../shared/domain/errors.js';
import { Party, sideOfSeat } from './party.js';

const ana = { id: 'ana', name: 'Ana' };
const solo = () => Party.open({ id: 'p1', format: 'doubles', leader: ana });
const refusal = (run: () => void) => {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return [error.kind, error.message];
    throw error;
  }
  return null;
};
const kindOf = (run: () => void) => refusal(run)?.[0] ?? null;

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
const duo = (input: { mode?: 'team' | 'random'; visibility?: 'public' | 'private' } = {}) => Party.open({ id: 'p2', format: 'duo', leader: ana, ...input });
const seated = (party: Party) => party.seats.map((seat) => seat?.id ?? null);

test('a 2 vs 2 room opens with four seats, its leader on the first one, private and in team mode', () => {
  const party = duo();
  assert.deepEqual([party.solo, party.full, party.mode, party.visibility, seated(party)], [false, false, 'team', 'private', ['ana', null, null, null]]);
  assert.deepEqual([sideOfSeat(0), sideOfSeat(1), sideOfSeat(2), sideOfSeat(3)], [0, 0, 1, 1]);
  const random = duo({ mode: 'random', visibility: 'public' });
  assert.deepEqual([random.mode, random.visibility], ['random', 'public']);
});

test('only a public 2 vs 2 room that still has a free seat is listed in Salas abiertas', () => {
  const open = duo({ visibility: 'public' });
  assert.equal(open.listed, true);
  assert.equal(duo().listed, false);
  assert.equal(Party.open({ id: 'p1', format: 'doubles', leader: ana, visibility: 'public' }).listed, false);
  open.join(beto);
  open.addAi('ana', 2, 'easy', () => 0);
  open.addAi('ana', 3, 'easy', () => 0);
  assert.equal(open.listed, false);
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

test('a 2 vs 2 room never searches for strangers: it fills by link, Salas abiertas or AIs', () => {
  const party = duo({ visibility: 'public' });
  assert.equal(kindOf(() => party.search('ana', 10)), 'conflict');
  assert.deepEqual(party.state, { kind: 'gathering' });
});

test('the AI of a 2 vs 2 room sits in a seat instead of starting a battle', () => {
  assert.equal(duo().aiBlocker('ana')?.kind, 'forbidden');
});

test('a member who leaves frees the seat and the room keeps gathering, and the leader leaving closes the room', () => {
  const party = duo();
  party.join(beto);
  party.leave('beto');
  assert.deepEqual([party.state, seated(party)], [{ kind: 'gathering' }, ['ana', null, null, null]]);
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

test('every refusal of a 2 vs 2 room tells the player what went wrong', () => {
  const party = duo();
  party.join(beto);
  assert.deepEqual(refusal(() => party.search('beto', 10)), ['forbidden', 'Solo quien armó la sala puede buscar jugadores.']);
  assert.deepEqual(refusal(() => party.search('ana', 10)), ['conflict', 'El 2 vs 2 no busca jugadores: comparte el link de la sala o siéntales IAs.']);
  assert.deepEqual(refusal(() => party.removeSeat('ana', 3)), ['invalid', 'Ese asiento no se puede liberar.']);
  party.addAi('ana', 2, 'easy', () => 0);
  party.addAi('ana', 3, 'easy', () => 0);
  party.matched('battle-1');
  assert.deepEqual(refusal(() => party.matched('battle-2')), ['conflict', 'Esta sala ya no está buscando.']);
  assert.deepEqual(refusal(() => party.search('ana', 20)), ['conflict', 'Esta cola ya no está buscando.']);
});

test('once a 2 vs 2 room is matched its seats stay as they are', () => {
  const party = duo();
  party.join(beto);
  party.addAi('ana', 2, 'easy', () => 0);
  party.matched('battle-1');
  assert.deepEqual(refusal(() => party.removeSeat('ana', 2)), ['conflict', 'Esta sala ya no está buscando jugadores.']);
  assert.deepEqual(refusal(() => party.addAi('ana', 3, 'easy')), ['conflict', 'Esta sala ya no está buscando jugadores.']);
  assert.deepEqual(seated(party), ['ana', 'beto', 'ai:easy#1', null]);
});

test('an AI only sits on a seat of the room: a whole number from the first to the fourth, and not a taken one', () => {
  const party = duo();
  for (const seat of [-1, 1.5, 4]) assert.deepEqual(refusal(() => party.addAi('ana', seat, 'easy')), ['invalid', 'Ese asiento no existe.'], `seat ${seat}`);
  assert.deepEqual(refusal(() => party.addAi('ana', 0, 'easy')), ['conflict', 'Ese asiento ya está ocupado.']);
  assert.deepEqual(seated(party), ['ana', null, null, null]);
  assert.deepEqual(refusal(() => solo().addAi('ana', 0, 'easy')), ['invalid', 'Ese asiento no existe.']);
});

test('a solo queue entry is refused to others and its AI waits for the leader to be connected', () => {
  const party = solo();
  assert.deepEqual(refusal(() => party.join(beto)), ['forbidden', 'Esta cola es de otro jugador.']);
  const blocked = party.aiBlocker('beto');
  assert.deepEqual([blocked?.kind, blocked?.message], ['forbidden', 'Solo quien armó la cola puede elegir la IA.']);
  const away = party.aiBlocker('ana', () => false);
  assert.deepEqual([away?.kind, away?.message], ['conflict', 'Ana no está conectado: espera a que vuelva para jugar contra la IA.']);
});

test('someone who is not in the room leaving changes nothing', () => {
  const party = duo();
  party.join(beto, 1);
  assert.equal(party.seatOf('eva'), -1);
  party.leave('eva');
  assert.deepEqual(party.seats, [{ ...ana, ai: null }, null, { ...beto, ai: null }, null]);
});
