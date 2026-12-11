import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choices, createBattle, type MoveEvent, needsAction, publicState, submit } from './battle.js';
import type { BattleEvent, BattleState } from './battle-types.js';
import { DomainError } from '../../shared/domain/errors.js';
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

test('a duo side gives slot 0 to the captain and slot 1 to the partner, up to three fighters each', () => {
  const battle = duo();
  assert.deepEqual(battle.seats.map((seat) => [seat.trainerId, seat.side]), [['a', 0], ['b', 1], ['c', 0], ['d', 1]]);
  assert.deepEqual(battle.sides[0].team.map((fighter) => [fighter.speciesId, fighter.seat]), [[25, 0], [4, 0], [7, 0], [1, 2], [10, 2], [16, 2]]);
  assert.deepEqual(battle.sides[1].team.map((fighter) => [fighter.speciesId, fighter.seat]), [[143, 1], [132, 1], [133, 3], [52, 3]]);
  assert.deepEqual(battle.sides[0].slots.map((slot) => [slot.seat, slot.fighter]), [[0, 0], [2, 3]]);
  assert.deepEqual(battle.sides[1].slots.map((slot) => [slot.seat, slot.fighter]), [[1, 0], [3, 2]]);
});

test('each slot draws only from the bench of the seat that commands it', () => {
  const battle = duo();
  assert.deepEqual(benchFor(battle, { side: 0, slot: 0 }), [1, 2]);
  assert.deepEqual(benchFor(battle, { side: 0, slot: 1 }), [4, 5]);
  battle.sides[0].team[1].hp = 0;
  battle.sides[0].team[2].hp = 0;
  assert.deepEqual(benchFor(battle, { side: 0, slot: 0 }), []);
  assert.deepEqual(benchFor(battle, { side: 0, slot: 1 }), [4, 5]);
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

const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };
const ALLY = { side: 0, slot: 1 };

function aiming() {
  return createBattle({
    id: 'aim',
    slots: 2,
    random: rng(3),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(25, ['thunderbolt', 'swords-dance']), mon(4, ['tackle']), mon(1), mon(7)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['splash']), mon(130, ['splash']), mon(10), mon(16)] },
    ],
  });
}

const movesIn = (events: BattleEvent[]): MoveEvent[] => events.filter((event): event is MoveEvent => event.type === 'move');

test('choices list every owed slot with the aims of its single-target moves', () => {
  const battle = aiming();
  const [first, second] = choices(battle, 0);
  assert.deepEqual(first.at, { side: 0, slot: 0 });
  assert.deepEqual(first.aims, [{ move: 0, options: [LEFT, RIGHT, ALLY] }]);
  assert.deepEqual(second.aims, [{ move: 0, options: [LEFT, RIGHT, { side: 0, slot: 0 }] }]);
  assert.deepEqual(choices(battle, 1).map((choice) => choice.aims), [[], []]);
});

test('an aim outside the options refuses the whole order, and a missing aim takes the first option', () => {
  const battle = aiming();
  assert.throws(() => submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0, aim: { side: 0, slot: 1 } }));
  assert.deepEqual(battle.sides[0].slots.map((slot) => slot.action), [null, null]);
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0, aim: RIGHT });
  assert.deepEqual(battle.sides[0].slots.map((slot) => slot.action), [{ type: 'move', move: 0, aim: LEFT }, { type: 'move', move: 0, aim: RIGHT }]);
  assert.ok(!needsAction(battle, 0));
});

test('an aim on a move that has nowhere to aim refuses the whole order in a two-slot battle, unless the move is locked in', () => {
  const battle = aiming();
  assert.throws(() => submit(battle, 0, { type: 'move', move: 1, aim: LEFT }, { type: 'move', move: 0 }), DomainError);
  assert.throws(() => submit(battle, 1, { type: 'move', move: 0, aim: { side: 0, slot: 0 } }, { type: 'move', move: 0 }), DomainError);
  assert.deepEqual([...battle.sides[0].slots, ...battle.sides[1].slots].map((slot) => slot.action), [null, null, null, null]);
});

test('a one-slot battle still ignores an aim it has no use for', () => {
  const battle = createBattle({ id: 'single-aim', random: rng(3), sides: [{ trainerId: 'a', name: 'Ana', entries: [mon(25, ['swords-dance'])] }, { trainerId: 'b', name: 'Beto', entries: [mon(143, ['splash'])] }] });
  submit(battle, 0, { type: 'move', move: 0, aim: { side: 1, slot: 0 } });
  assert.deepEqual(battle.sides[0].slots[0].action, { type: 'move', move: 0 });
});

test('Lightning Rod draws a Thunderbolt aimed at the other foe, and the events name the slot it went to', () => {
  const battle = aiming();
  fighterAt(battle, RIGHT).ability = 'lightning-rod';
  submit(battle, 0, { type: 'move', move: 0, aim: LEFT }, { type: 'move', move: 0, aim: LEFT });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  const bolt = movesIn(events).find((event) => event.key === 'thunderbolt');
  assert.deepEqual(bolt?.targets, [RIGHT]);
  const after = events.slice(events.indexOf(bolt as BattleEvent));
  assert.ok(after.some((event) => event.type === 'redirected' && event.side === 1 && event.slot === 1));
  assert.ok(after.some((event) => event.type === 'boost' && event.side === 1 && event.slot === 1));
});

test('an attack aimed at the ally hits the ally', () => {
  const battle = aiming();
  const pikachu = fighterAt(battle, { side: 0, slot: 0 });
  submit(battle, 0, { type: 'move', move: 1 }, { type: 'move', move: 0, aim: { side: 0, slot: 0 } });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.deepEqual(movesIn(events).find((event) => event.key === 'tackle')?.targets, [{ side: 0, slot: 0 }]);
  assert.ok(pikachu.hp < pikachu.stats.hp);
});

const damageTo = (events: BattleEvent[], side: number): number[] => events.flatMap((event) => (event.type === 'damage' && event.side === side ? [event.amount] : []));

test('a spread move works out its power for each target without carrying it over to the next', () => {
  const battle = createBattle({
    id: 'misty',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(35, ['misty-explosion']), mon(143, ['protect']), mon(1), mon(7)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['splash']), mon(143, ['splash']), mon(10), mon(16)] },
    ],
  });
  battle.field.terrain = 'misty';
  battle.field.terrainTurns = 5;
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  const hits = damageTo(submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [], 1);
  assert.equal(hits.length, 2);
  assert.equal(hits[0], hits[1]);
});

function swipeIntoPunisher(punish: (battle: BattleState) => void): { battle: BattleState; events: BattleEvent[] } {
  const battle = createBattle({
    id: 'punisher',
    slots: 2,
    random: rng(4),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(148, ['breaking-swipe']), mon(143, ['splash']), mon(1), mon(7)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['splash']), mon(143, ['splash']), mon(10), mon(16)] },
    ],
  });
  fighterAt(battle, { side: 0, slot: 0 }).hp = 1;
  punish(battle);
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  return { battle, events: submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [] };
}

test('a spread move hits every target before Rough Skin or Rocky Helmet answers, so a user that faints to them still hits the second foe', () => {
  const punishers = [(battle: BattleState) => (fighterAt(battle, LEFT).ability = 'rough-skin'), (battle: BattleState) => (fighterAt(battle, LEFT).item = 'rocky-helmet')];
  for (const punish of punishers) {
    const { battle, events } = swipeIntoPunisher(punish);
    assert.equal(fighterAt(battle, { side: 0, slot: 0 }).hp, 0);
    assert.equal(damageTo(events, 1).length, 2);
    assert.deepEqual([fighterAt(battle, LEFT).boosts.atk, fighterAt(battle, RIGHT).boosts.atk], [-1, -1]);
    const hits = events.flatMap((event, index) => (event.type === 'damage' && event.side === 1 ? [index] : []));
    const answer = events.findIndex((event) => event.type === 'hurt' && event.side === 0);
    assert.ok(hits.every((index) => index < answer), JSON.stringify(events));
  }
});

test('a spread move whose user faints to the first foe’s Spiky Shield still lands on the second foe before its secondary effect', () => {
  const { battle, events } = swipeIntoPunisher((field) => (fighterAt(field, LEFT).volatiles.protect = { turn: field.turn, kind: 'spiky-shield' }));
  assert.equal(fighterAt(battle, { side: 0, slot: 0 }).hp, 0);
  assert.equal(damageTo(events, 1).length, 1);
  assert.ok(damageTo(events, 1)[0] > 0);
  assert.deepEqual([fighterAt(battle, LEFT).boosts.atk, fighterAt(battle, RIGHT).boosts.atk], [0, -1]);
  const firstOnRight = (type: BattleEvent['type']) => events.findIndex((event) => event.type === type && 'slot' in event && event.side === RIGHT.side && event.slot === RIGHT.slot);
  assert.ok(firstOnRight('damage') >= 0 && firstOnRight('damage') < firstOnRight('boost'), JSON.stringify(events));
});

function rockSlide(rightFainted: boolean): number {
  const battle = createBattle({
    id: 'spread',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(76, ['rock-slide']), mon(143, ['splash']), mon(1), mon(7)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['splash']), mon(143, ['splash']), mon(10), mon(16)] },
    ],
  });
  if (rightFainted) fighterAt(battle, RIGHT).hp = 0;
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  const orders = rightFainted ? [{ type: 'move', move: 0 } as const] : [{ type: 'move', move: 0 } as const, { type: 'move', move: 0 } as const];
  const hits = damageTo(submit(battle, 1, ...orders) ?? [], 1);
  assert.equal(hits.length, rightFainted ? 1 : 2);
  return hits[0];
}

test('a spread move does three quarters of the damage while it has two targets, and full damage on one', () => {
  const alone = rockSlide(true);
  const shared = rockSlide(false);
  assert.ok(shared < alone);
  assert.ok(Math.abs(shared - alone * 0.75) <= 2);
});
