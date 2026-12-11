import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleFighter, BattleState } from '../battle-types.js';
import { createBattle } from '../battle.js';
import { useMove } from '../engine/use-move.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const entry = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, abilityChoice: 'thick-fat' });
const duel = (myMoves: string[], foeMoves: string[] = ['splash'], random: () => number = () => 0.5): BattleState =>
  createBattle({ id: 'move-rules', slots: 1, random, sides: [{ trainerId: 'a', name: 'A', entries: [entry('user', 143, myMoves)] }, { trainerId: 'b', name: 'B', entries: [entry('foe', 143, foeMoves)] }] });
const fightersOf = (battle: BattleState): [BattleFighter, BattleFighter] => [battle.sides[0].team[0], battle.sides[1].team[0]];
const use = (battle: BattleState, fighter: BattleFighter, key: string): BattleEvent[] => {
  const moveSlot = fighter.moves.findIndex((move) => move.key === key);
  assert.notEqual(moveSlot, -1, key);
  const before = battle.events.length;
  useMove(battle, fighter, { type: 'move', move: moveSlot }, fighter.moves[moveSlot].priority);
  return battle.events.slice(before);
};
const failed = (events: BattleEvent[], sideIndex: number) => events.some((event) => event.type === 'nothing' && event.side === sideIndex);
const changedAbility = (events: BattleEvent[]) => events.some((event) => event.type === 'abilityChange');

test('Magic Coat sends a reflectable status move back at the foe that used it this turn', () => {
  const battle = duel(['magic-coat'], ['toxic']);
  const [user, foe] = fightersOf(battle);
  const coated = use(battle, user, 'magic-coat');
  assert.ok(coated.some((event) => event.type === 'volatile' && event.side === 0 && event.kind === 'magiccoat'));
  assert.ok(!failed(coated, 0));
  const events = use(battle, foe, 'toxic');
  assert.ok(events.some((event) => event.type === 'bounced' && event.side === 0));
  assert.equal(user.status, null);
  assert.equal(foe.status?.kind, 'tox');
});

test('Role Play and Doodle copy the foe ability, and fail when the user already has it', () => {
  for (const move of ['role-play', 'doodle']) {
    const battle = duel([move]);
    const [user, foe] = fightersOf(battle);
    user.ability = 'blaze';
    foe.ability = 'insomnia';
    const events = use(battle, user, move);
    assert.equal(user.ability, 'insomnia', move);
    assert.ok(!failed(events, 0), move);
    const again = use(battle, user, move);
    assert.ok(failed(again, 0), move);
    assert.ok(!changedAbility(again), move);
  }
});

test('Entrainment gives the user ability to the foe, and fails against an ability that cannot change', () => {
  const battle = duel(['entrainment']);
  const [user, foe] = fightersOf(battle);
  user.ability = 'insomnia';
  foe.ability = 'blaze';
  const events = use(battle, user, 'entrainment');
  assert.equal(foe.ability, 'insomnia');
  assert.ok(!failed(events, 0));

  const locked = duel(['entrainment']);
  const [entrainer, aegislash] = fightersOf(locked);
  entrainer.ability = 'insomnia';
  aegislash.ability = 'stance-change';
  const blocked = use(locked, entrainer, 'entrainment');
  assert.equal(aegislash.ability, 'stance-change');
  assert.ok(failed(blocked, 0));
});

test('Simple Beam and Worry Seed replace the foe ability, also one with no battle effect', () => {
  for (const [move, ability] of [['simple-beam', 'simple'], ['worry-seed', 'insomnia']]) {
    const battle = duel([move]);
    const [user, foe] = fightersOf(battle);
    foe.ability = 'run-away';
    const events = use(battle, user, move);
    assert.equal(foe.ability, ability, move);
    assert.ok(!failed(events, 0), move);
  }
});

test('Simple Beam and Worry Seed fail when the foe already has that ability or cannot lose its own', () => {
  for (const [move, ability] of [['simple-beam', 'simple'], ['worry-seed', 'insomnia']]) {
    for (const held of [ability, 'stance-change']) {
      const battle = duel([move]);
      const [user, foe] = fightersOf(battle);
      foe.ability = held;
      const events = use(battle, user, move);
      assert.equal(foe.ability, held, `${move} on ${held}`);
      assert.ok(failed(events, 0), `${move} on ${held}`);
      assert.ok(!changedAbility(events), `${move} on ${held}`);
    }
  }
});

test('Worry Seed wakes a sleeping foe at once, in time to act this turn, and leaves other statuses alone', () => {
  const battle = duel(['worry-seed']);
  const [user, sleeper] = fightersOf(battle);
  sleeper.status = { kind: 'slp', turns: 3 };
  const events = use(battle, user, 'worry-seed');
  assert.equal(sleeper.status, null);
  assert.ok(events.some((event) => event.type === 'cure' && event.side === 1));

  const paralyzed = duel(['worry-seed']);
  const [seeder, foe] = fightersOf(paralyzed);
  foe.status = { kind: 'par', turns: 0 };
  const untouched = use(paralyzed, seeder, 'worry-seed');
  assert.equal(foe.ability, 'insomnia');
  assert.equal(foe.status?.kind, 'par');
  assert.ok(!untouched.some((event) => event.type === 'cure'));
});

test('Skill Swap trades abilities, unless either side has none or one that cannot be copied', () => {
  const battle = duel(['skill-swap']);
  const [user, foe] = fightersOf(battle);
  user.ability = 'blaze';
  foe.ability = 'levitate';
  const events = use(battle, user, 'skill-swap');
  assert.deepEqual([user.ability, foe.ability], ['levitate', 'blaze']);
  assert.ok(!failed(events, 0));

  for (const [mine, theirs] of [[null, 'levitate'], ['blaze', null], ['wonder-guard', 'levitate'], ['blaze', 'wonder-guard']]) {
    const refused = duel(['skill-swap']);
    const [swapper, target] = fightersOf(refused);
    swapper.ability = mine;
    target.ability = theirs;
    const attempt = use(refused, swapper, 'skill-swap');
    assert.deepEqual([swapper.ability, target.ability], [mine, theirs], `${mine} with ${theirs}`);
    assert.ok(failed(attempt, 0), `${mine} with ${theirs}`);
  }
});

test('Soak and Magic Powder make the foe a single type, and fail when it already is only that type', () => {
  for (const [move, type] of [['soak', 'water'], ['magic-powder', 'psychic']]) {
    for (const before of [['fire', 'flying'], ['fire'], [type, 'ground']]) {
      const battle = duel([move]);
      const [user, foe] = fightersOf(battle);
      foe.types = before;
      const events = use(battle, user, move);
      assert.deepEqual(foe.types, [type], `${move} on ${before}`);
      assert.ok(!failed(events, 0), `${move} on ${before}`);
    }
    const battle = duel([move]);
    const [user, foe] = fightersOf(battle);
    foe.types = [type];
    const events = use(battle, user, move);
    assert.ok(failed(events, 0), move);
    assert.ok(!events.some((event) => event.type === 'types'), move);
  }
});

test('Forest\'s Curse and Trick-or-Treat add a type to the foe, and fail when it already has it', () => {
  for (const [move, type] of [['forests-curse', 'grass'], ['trick-or-treat', 'ghost']]) {
    const battle = duel([move]);
    const [user, foe] = fightersOf(battle);
    foe.types = ['fire', 'flying'];
    const events = use(battle, user, move);
    assert.deepEqual(foe.types, ['fire', 'flying', type], move);
    assert.ok(!failed(events, 0), move);
    const again = use(battle, user, move);
    assert.ok(failed(again, 0), move);
    assert.deepEqual(foe.types, ['fire', 'flying', type], move);
  }
});

test('Reflect Type gives the user the foe types', () => {
  const battle = duel(['reflect-type']);
  const [user, foe] = fightersOf(battle);
  foe.types = ['fire', 'flying'];
  use(battle, user, 'reflect-type');
  assert.deepEqual(user.types, ['fire', 'flying']);
});

test('Conversion takes the type of the first move, and fails when the user is already only that type', () => {
  for (const before of [['normal'], ['fire', 'flying']]) {
    const battle = duel(['ember', 'conversion']);
    const [user] = fightersOf(battle);
    user.types = before;
    const events = use(battle, user, 'conversion');
    assert.deepEqual(user.types, ['fire'], `${before}`);
    assert.ok(!failed(events, 0), `${before}`);
  }
  const battle = duel(['ember', 'conversion']);
  const [user] = fightersOf(battle);
  user.types = ['fire'];
  const events = use(battle, user, 'conversion');
  assert.ok(failed(events, 0));
  assert.deepEqual(user.types, ['fire']);
});

const conversionTwoTypes = (userTypes: string[]): Set<string> => {
  const picked = new Set<string>();
  for (let step = 0; step < 20; step++) {
    const battle = duel(['conversion-2'], ['splash'], () => step / 20);
    const [user, foe] = fightersOf(battle);
    foe.volatiles.lastMove = 'ember';
    user.types = userTypes;
    const events = use(battle, user, 'conversion-2');
    assert.ok(!failed(events, 0));
    assert.equal(user.types.length, 1);
    picked.add(user.types[0]);
  }
  return picked;
};

test('Conversion 2 turns the user into a type that resists the foe last move, other than the single type it has', () => {
  assert.deepEqual(conversionTwoTypes(['water']), new Set(['fire', 'rock', 'dragon']));
  assert.deepEqual(conversionTwoTypes(['water', 'ground']), new Set(['fire', 'water', 'rock', 'dragon']));
});

test('Conversion 2 fails when the foe has not moved yet', () => {
  const battle = duel(['conversion-2']);
  const [user] = fightersOf(battle);
  const events = use(battle, user, 'conversion-2');
  assert.ok(failed(events, 0));
  assert.deepEqual(user.types, ['normal']);
});

test('Camouflage takes the terrain type, Normal with no terrain, and fails when the user is already only that type', () => {
  for (const before of [['fire', 'flying'], ['normal', 'flying']]) {
    const battle = duel(['camouflage']);
    const [user] = fightersOf(battle);
    user.types = before;
    const events = use(battle, user, 'camouflage');
    assert.deepEqual(user.types, ['normal'], `${before}`);
    assert.ok(!failed(events, 0), `${before}`);
  }
  const plain = duel(['camouflage']);
  const [normal] = fightersOf(plain);
  const events = use(plain, normal, 'camouflage');
  assert.ok(failed(events, 0));
  assert.deepEqual(normal.types, ['normal']);

  const grassy = duel(['grassy-terrain', 'camouflage']);
  const [hider] = fightersOf(grassy);
  use(grassy, hider, 'grassy-terrain');
  const onGrass = use(grassy, hider, 'camouflage');
  assert.deepEqual(hider.types, ['grass']);
  assert.ok(!failed(onGrass, 0));
});

test('Transform fails on a transformed foe and for a user that already transformed', () => {
  const battle = duel(['transform'], ['transform', 'splash']);
  const [user, foe] = fightersOf(battle);
  use(battle, user, 'transform');
  assert.ok(user.volatiles.transformed);
  const onCopy = use(battle, foe, 'transform');
  assert.ok(failed(onCopy, 1));
  assert.equal(foe.volatiles.transformed, undefined);
  const again = use(battle, user, 'transform');
  assert.ok(failed(again, 0));
  assert.ok(!again.some((event) => event.type === 'transform'));
});
