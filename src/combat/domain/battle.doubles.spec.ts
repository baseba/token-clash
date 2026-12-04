import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, publicState } from './battle.js';
import { rng } from '../../shared/domain/random.js';
import { benchFor, fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[] = ['tackle']): any => ({ id: `m${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const party = (...ids: number[]) => ids.map((id) => mon(id));

function solo() {
  return createBattle({
    id: 'solo',
    slots: 2,
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: party(25, 4, 7, 1, 10) },
      { trainerId: 'b', name: 'Beto', entries: party(143, 132, 133, 52) },
    ],
  });
}

function duo() {
  return createBattle({
    id: 'duo',
    slots: 2,
    random: rng(2),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: party(25, 4, 7), partner: { trainerId: 'c', name: 'Caro', entries: party(1, 10, 16) } },
      { trainerId: 'b', name: 'Beto', entries: party(143, 132), partner: { trainerId: 'd', name: 'Dani', entries: party(133, 52) } },
    ],
  });
}

test('a two-slot side brings four fighters and leads with the first two', () => {
  const battle = solo();
  assert.deepEqual(battle.sides.map((side) => side.team.length), [4, 4]);
  assert.deepEqual(battle.sides.map((side) => side.slots.map((slot) => [slot.seat, slot.fighter])), [[[0, 0], [0, 1]], [[1, 0], [1, 1]]]);
  assert.equal(fighterAt(battle, { side: 0, slot: 1 }).speciesId, 4);
  assert.deepEqual(battle.seats.map((seat) => [seat.trainerId, seat.side]), [['a', 0], ['b', 1]]);
});

test('a duo side gives slot 0 to the captain and slot 1 to the partner, two fighters each', () => {
  const battle = duo();
  assert.deepEqual(battle.seats.map((seat) => [seat.trainerId, seat.side]), [['a', 0], ['b', 1], ['c', 0], ['d', 1]]);
  assert.deepEqual(battle.sides[0].team.map((fighter) => [fighter.speciesId, fighter.seat]), [[25, 0], [4, 0], [1, 2], [10, 2]]);
  assert.deepEqual(battle.sides[1].team.map((fighter) => [fighter.speciesId, fighter.seat]), [[143, 1], [132, 1], [133, 3], [52, 3]]);
  assert.deepEqual(battle.sides[0].slots.map((slot) => [slot.seat, slot.fighter]), [[0, 0], [2, 2]]);
  assert.deepEqual(battle.sides[1].slots.map((slot) => [slot.seat, slot.fighter]), [[1, 0], [3, 2]]);
});

test('each slot draws only from the bench of the seat that commands it', () => {
  const battle = duo();
  assert.deepEqual(benchFor(battle, { side: 0, slot: 0 }), [1]);
  assert.deepEqual(benchFor(battle, { side: 0, slot: 1 }), [3]);
  battle.sides[0].team[1].hp = 0;
  assert.deepEqual(benchFor(battle, { side: 0, slot: 0 }), []);
  assert.deepEqual(benchFor(battle, { side: 0, slot: 1 }), [3]);
  const shared = solo();
  assert.deepEqual(benchFor(shared, { side: 0, slot: 0 }), [2, 3]);
  assert.deepEqual(benchFor(shared, { side: 0, slot: 1 }), [2, 3]);
});

test('events in a two-slot battle name the slot, and a one-slot battle keeps its shape', () => {
  const intimidating = () => ({ ...mon(59), abilityChoice: 'intimidate' });
  const doubles = createBattle({
    id: 'intro',
    slots: 2,
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(25), intimidating()] },
      { trainerId: 'b', name: 'Beto', entries: party(143, 132) },
    ],
  });
  const drops = doubles.intro.filter((event) => event.type === 'boost');
  assert.deepEqual(drops.map((event) => [event.side, event.slot]), [[1, 0], [1, 1]]);
  assert.ok(doubles.intro.some((event) => event.type === 'ability' && event.side === 0 && event.slot === 1));
  const singles = createBattle({ id: 'one', random: rng(1), sides: [{ trainerId: 'a', name: 'Ana', entries: [intimidating()] }, { trainerId: 'b', name: 'Beto', entries: party(143) }] });
  assert.ok(singles.intro.length > 0);
  assert.ok(singles.intro.every((event) => !('slot' in event)));
});

test('the state of a two-slot battle lists its slots and seats, and a one-slot state does not', () => {
  const state = publicState(solo(), 0);
  assert.equal(state.slots, 2);
  assert.deepEqual(state.seats?.map((seat) => seat.trainerId), ['a', 'b']);
  assert.deepEqual(state.sides[0].slots, [
    { fighter: 0, seat: 0, mustSwitch: false, wish: false, future: null },
    { fighter: 1, seat: 0, mustSwitch: false, wish: false, future: null },
  ]);
  const singles = publicState(createBattle({ id: 'one', random: rng(1), sides: [{ trainerId: 'a', name: 'Ana', entries: party(25) }, { trainerId: 'b', name: 'Beto', entries: party(143) }] }), 0);
  assert.ok(!('slots' in singles) && !('seats' in singles));
  assert.ok(singles.sides.every((side) => !('slots' in side)));
});
