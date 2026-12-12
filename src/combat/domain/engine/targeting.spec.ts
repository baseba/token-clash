import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../battle.js';
import { aimedTarget, moveData } from '../moves.js';
import { rng } from '../../../shared/domain/random.js';
import { fighterAt } from './state.js';
import { reachOf, resolveTargets, ruleTarget, sharedWithAllies, spreadTargets, targetOptions } from './targeting.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const entry = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

function counted() {
  const seeded = rng(1);
  const draws = { count: 0 };
  const random = () => {
    draws.count += 1;
    return seeded();
  };
  return { draws, random };
}

function singles() {
  const { draws, random } = counted();
  const battle = createBattle({
    id: 'targeting',
    random,
    sides: [
      { trainerId: 'a', name: 'A', entries: [entry('user', 36, ['tackle', 'heal-pulse', 'swords-dance'])] },
      { trainerId: 'b', name: 'B', entries: [entry('rival', 143, ['splash'])] },
    ],
  });
  const fighterOn = (sideIndex: number) => battle.sides[sideIndex].team[battle.sides[sideIndex].slots[0].fighter];
  return { battle, draws, user: fighterOn(0), rival: fighterOn(1) };
}

function doubles() {
  const { draws, random } = counted();
  const battle = createBattle({
    id: 'targeting-doubles',
    slots: 2,
    random,
    sides: [
      { trainerId: 'a', name: 'A', entries: [entry('user', 36, ['tackle']), entry('ally', 25, ['tackle']), entry('bench-a', 1, ['tackle']), entry('bench-b', 4, ['tackle'])] },
      { trainerId: 'b', name: 'B', entries: [entry('left', 143, ['splash']), entry('right', 130, ['splash']), entry('bench-c', 7, ['tackle']), entry('bench-d', 10, ['tackle'])] },
    ],
  });
  return {
    battle,
    draws,
    user: fighterAt(battle, { side: 0, slot: 0 }),
    ally: fighterAt(battle, { side: 0, slot: 1 }),
    left: fighterAt(battle, { side: 1, slot: 0 }),
    right: fighterAt(battle, { side: 1, slot: 1 }),
  };
}

const inUse = (id: string, aim: 'self' | 'foe' | null = null): any => {
  const base = moveData(id);
  return { ...base, flags: [...base.flags], effectivePriority: base.priority, slot: 0, lock: { move: 0 }, target: aimedTarget(base, aim) };
};

const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };
const ALLY = { side: 0, slot: 1 };
const SELF = { side: 0, slot: 0 };

test('an attack resolves to the one rival on the field', () => {
  const { battle, user, rival } = singles();
  assert.deepEqual(resolveTargets(battle, user, inUse('tackle'), null), { targets: [rival], drawnBy: null });
});

test('a support move aimed at its user resolves to the user, and aimed at the rival to the rival', () => {
  const { battle, user, rival } = singles();
  assert.deepEqual(resolveTargets(battle, user, inUse('heal-pulse', 'self'), null).targets, [user]);
  assert.deepEqual(resolveTargets(battle, user, inUse('heal-pulse', 'foe'), null).targets, [rival]);
  assert.deepEqual(resolveTargets(battle, user, inUse('heal-pulse'), null).targets, [user]);
});

test('a move that hits nobody resolves to no target, and in singles its rules still get the rival', () => {
  const { battle, user, rival } = singles();
  const { targets } = resolveTargets(battle, user, inUse('swords-dance'), null);
  assert.deepEqual(targets, []);
  assert.equal(ruleTarget(battle, user, targets), rival);
});

test('in doubles the rules of a move that hits nobody get no target', () => {
  const { battle, user } = doubles();
  const { targets } = resolveTargets(battle, user, inUse('swords-dance'), null);
  assert.deepEqual(targets, []);
  assert.equal(ruleTarget(battle, user, targets), null);
});

test('with the rival fainted, a move resolves to nobody', () => {
  const { battle, user, rival } = singles();
  rival.hp = 0;
  assert.deepEqual(resolveTargets(battle, user, inUse('tackle'), null).targets, []);
  assert.deepEqual(resolveTargets(battle, user, inUse('heal-pulse', 'self'), null).targets, [user]);
});

test('a singles battle offers no aim for any move', () => {
  const { battle, user } = singles();
  for (const id of ['tackle', 'heal-pulse', 'swords-dance']) assert.deepEqual(targetOptions(battle, user, moveData(id)), []);
});

test('in doubles a single-target move offers both foes and the ally, and a spread or self move offers nothing', () => {
  const { battle, user } = doubles();
  assert.deepEqual(targetOptions(battle, user, moveData('tackle')), [LEFT, RIGHT, ALLY]);
  assert.deepEqual(targetOptions(battle, user, moveData('acupressure')), [ALLY, SELF]);
  assert.deepEqual(targetOptions(battle, user, moveData('earthquake')), []);
  assert.deepEqual(targetOptions(battle, user, moveData('rock-slide')), []);
  assert.deepEqual(targetOptions(battle, user, moveData('swords-dance')), []);
});

test('a fainted fighter is not an aim option', () => {
  const { battle, user, right, ally } = doubles();
  right.hp = 0;
  ally.hp = 0;
  assert.deepEqual(targetOptions(battle, user, moveData('tackle')), [LEFT]);
});

test('an aimed move hits the aimed fighter, on either side', () => {
  const { battle, user, ally, right } = doubles();
  assert.deepEqual(resolveTargets(battle, user, inUse('tackle'), RIGHT).targets, [right]);
  assert.deepEqual(resolveTargets(battle, user, inUse('tackle'), ALLY).targets, [ally]);
});

test('a spread move hits every adjacent foe, and Earthquake hits the ally before them', () => {
  const { battle, user, ally, left, right } = doubles();
  assert.deepEqual(resolveTargets(battle, user, inUse('rock-slide'), null).targets, [left, right]);
  assert.deepEqual(resolveTargets(battle, user, inUse('earthquake'), null).targets, [ally, left, right]);
  right.hp = 0;
  assert.deepEqual(resolveTargets(battle, user, inUse('rock-slide'), null).targets, [left]);
});

test('a move aimed at a foe that fainted retargets the other foe', () => {
  const { battle, user, left, right } = doubles();
  right.hp = 0;
  assert.deepEqual(resolveTargets(battle, user, inUse('tackle'), RIGHT).targets, [left]);
});

test('a move aimed at an ally that fainted resolves to nobody', () => {
  const { battle, user, ally } = doubles();
  ally.hp = 0;
  assert.deepEqual(resolveTargets(battle, user, inUse('tackle'), ALLY).targets, []);
});

test('a move with no aim and two foes picks one of them at random', () => {
  const { battle, draws, user, left, right } = doubles();
  const before = draws.count;
  const [target] = resolveTargets(battle, user, inUse('outrage'), null).targets;
  assert.ok(target === left || target === right);
  assert.equal(draws.count, before + 1);
});

test('Lightning Rod draws a single-target Electric move away from the aimed foe', () => {
  const { battle, user, right } = doubles();
  right.ability = 'lightning-rod';
  assert.deepEqual(resolveTargets(battle, user, inUse('thunderbolt'), LEFT), { targets: [right], drawnBy: right });
  assert.deepEqual(resolveTargets(battle, user, inUse('thunderbolt'), RIGHT), { targets: [right], drawnBy: null });
});

test('an ally with Storm Drain draws a Water move aimed at a foe', () => {
  const { battle, user, ally } = doubles();
  ally.ability = 'storm-drain';
  assert.ok(resolveTargets(battle, user, inUse('surf'), null).targets.includes(ally));
  assert.deepEqual(resolveTargets(battle, user, inUse('water-gun'), LEFT), { targets: [ally], drawnBy: ally });
});

test('spread moves, Snipe Shot and Mold Breaker ignore redirection', () => {
  const { battle, user, left, right } = doubles();
  right.ability = 'lightning-rod';
  assert.deepEqual(resolveTargets(battle, user, inUse('discharge'), null).drawnBy, null);
  left.ability = 'storm-drain';
  assert.deepEqual(resolveTargets(battle, user, inUse('snipe-shot'), RIGHT), { targets: [right], drawnBy: null });
  user.ability = 'mold-breaker';
  assert.deepEqual(resolveTargets(battle, user, inUse('thunderbolt'), LEFT), { targets: [left], drawnBy: null });
});

test('Counter answers the foe that last hit the user, and nobody when the ally did', () => {
  const { battle, user, ally, right } = doubles();
  user.turnHit = { by: right, amount: 30, physical: true, special: false };
  assert.deepEqual(resolveTargets(battle, user, inUse('counter'), null).targets, [right]);
  user.turnHit = { by: ally, amount: 30, physical: true, special: false };
  assert.deepEqual(resolveTargets(battle, user, inUse('counter'), null).targets, []);
});

test('resolving targets with one candidate never draws a random number', () => {
  const { battle, draws, user, rival } = singles();
  const before = draws.count;
  for (const move of [inUse('tackle'), inUse('heal-pulse', 'self'), inUse('heal-pulse', 'foe'), inUse('swords-dance')]) resolveTargets(battle, user, move, null);
  rival.hp = 0;
  resolveTargets(battle, user, inUse('tackle'), null);
  assert.equal(draws.count, before);
  battle.random();
  assert.equal(draws.count, before + 1);
});

test('in doubles, aiming, spreading or facing one foe never draws a random number', () => {
  const { battle, draws, user, right } = doubles();
  const before = draws.count;
  resolveTargets(battle, user, inUse('tackle'), LEFT);
  resolveTargets(battle, user, inUse('tackle'), ALLY);
  resolveTargets(battle, user, inUse('rock-slide'), null);
  resolveTargets(battle, user, inUse('earthquake'), null);
  resolveTargets(battle, user, inUse('swords-dance'), null);
  right.hp = 0;
  resolveTargets(battle, user, inUse('tackle'), RIGHT);
  resolveTargets(battle, user, inUse('tackle'), null);
  resolveTargets(battle, user, inUse('outrage'), null);
  assert.equal(draws.count, before);
});

test('a move with no known reach hits one adjacent fighter if it attacks or aims at a foe, and nobody otherwise', () => {
  const unknown = (id: string, kind: 'attack' | 'status', target: string): any => ({ ...moveData(id), id: 'not-in-the-reach-table', kind, target });
  assert.equal(reachOf(unknown('tackle', 'attack', 'self')), 'one');
  assert.equal(reachOf(unknown('growl', 'status', 'foe')), 'one');
  assert.equal(reachOf(unknown('swords-dance', 'status', 'self')), 'nobody');
});

test('a single-target move spreads to nobody', () => {
  const { battle, user } = doubles();
  assert.deepEqual(spreadTargets(battle, user, moveData('tackle')), []);
});

test('Acupressure with no living ally falls back on its user, while a move only for the ally resolves to nobody', () => {
  const { battle, user, ally } = doubles();
  ally.hp = 0;
  assert.deepEqual(resolveTargets(battle, user, inUse('acupressure'), null).targets, [user]);
  assert.deepEqual(resolveTargets(battle, user, inUse('helping-hand'), null).targets, []);
});

test('in doubles a move only for foes offers both foes, and a move only for the ally offers the ally', () => {
  const { battle, user } = doubles();
  assert.deepEqual(targetOptions(battle, user, moveData('me-first')), [LEFT, RIGHT]);
  assert.deepEqual(targetOptions(battle, user, moveData('helping-hand')), [ALLY]);
});

test('a move for the whole team hits the user and the ally but no foe', () => {
  const { battle, user, ally } = doubles();
  assert.deepEqual(resolveTargets(battle, user, inUse('life-dew'), null).targets, [user, ally]);
});

test('a move for the whole team is shared with allies, while Acupressure on one fighter and Earthquake are not', () => {
  assert.equal(sharedWithAllies(moveData('life-dew')), true);
  assert.equal(sharedWithAllies(moveData('acupressure')), false);
  assert.equal(sharedWithAllies(moveData('earthquake')), false);
});

test('a move for the ally with no aim hits the living ally', () => {
  const { battle, user, ally } = doubles();
  assert.deepEqual(resolveTargets(battle, user, inUse('helping-hand'), null).targets, [ally]);
});

test('an Electric move aimed at a Lightning Rod goes to the faster Lightning Rod on the field, and under Trick Room to the slower one', () => {
  const { battle, user, left, right } = doubles();
  left.ability = 'lightning-rod';
  right.ability = 'lightning-rod';
  left.stats.spd = 50;
  right.stats.spd = 100;
  const aimedAt = (aim: typeof LEFT) => resolveTargets(battle, user, inUse('thunderbolt'), aim);
  assert.deepEqual(aimedAt(LEFT), { targets: [right], drawnBy: right });
  assert.deepEqual(aimedAt(RIGHT), { targets: [right], drawnBy: null });
  battle.field.rooms.trickroom = 5;
  assert.deepEqual(aimedAt(LEFT), { targets: [left], drawnBy: null });
  assert.deepEqual(aimedAt(RIGHT), { targets: [left], drawnBy: left });
});

test('the user never draws its own Electric move with Lightning Rod', () => {
  const { battle, user, left } = doubles();
  user.ability = 'lightning-rod';
  assert.deepEqual(resolveTargets(battle, user, inUse('thunderbolt'), LEFT), { targets: [left], drawnBy: null });
});

test('with two fighters drawing a move, the faster one draws it, and under Trick Room the slower one', () => {
  const { battle, user, ally, right } = doubles();
  ally.ability = 'lightning-rod';
  right.ability = 'lightning-rod';
  const drawer = () => resolveTargets(battle, user, inUse('thunderbolt'), LEFT).drawnBy;
  ally.stats.spd = 100;
  right.stats.spd = 50;
  assert.equal(drawer(), ally);
  battle.field.rooms.trickroom = 5;
  assert.equal(drawer(), right);
  ally.stats.spd = 50;
  right.stats.spd = 100;
  assert.equal(drawer(), ally);
  delete battle.field.rooms.trickroom;
  assert.equal(drawer(), right);
});

test('with two fighters as fast as each other drawing a move, the one on the user side draws it, with or without Trick Room', () => {
  const { battle, user, ally, right } = doubles();
  ally.ability = 'lightning-rod';
  right.ability = 'lightning-rod';
  ally.stats.spd = 80;
  right.stats.spd = 80;
  assert.equal(resolveTargets(battle, user, inUse('thunderbolt'), LEFT).drawnBy, ally);
  battle.field.rooms.trickroom = 5;
  assert.equal(resolveTargets(battle, user, inUse('thunderbolt'), LEFT).drawnBy, ally);
});

test('Counter hits nobody when nothing hit the user, or when the foe that did already left the field', () => {
  const { battle, user } = doubles();
  assert.deepEqual(resolveTargets(battle, user, inUse('counter'), null).targets, []);
  const benched = battle.sides[1].team[2];
  user.turnHit = { by: benched, amount: 30, physical: true, special: false };
  assert.deepEqual(resolveTargets(battle, user, inUse('counter'), null).targets, []);
});
