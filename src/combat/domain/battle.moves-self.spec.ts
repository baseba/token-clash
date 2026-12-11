import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from './battle.js';
import { rng } from '../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let nextFighterId = 0;
const mon = (finalID: number, moves: string[]): any => ({ id: `m${nextFighterId++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const battle = (first: any, second: any, random: () => number = rng(1)) =>
  createBattle({ id: 'x', random, sides: [{ trainerId: 'a', name: 'A', entries: [first].flat() }, { trainerId: 'b', name: 'B', entries: [second].flat() }] });
const active = (battleState: any, side: number) => battleState.sides[side].team[battleState.sides[side].slots[0].fighter];
const slotOf = (battleState: any, side: number, move: string) => active(battleState, side).moves.findIndex((known: any) => known.key === move);
const turn = (battleState: any, mine: string, theirs: string): any[] => {
  submit(battleState, 0, { type: 'move', move: slotOf(battleState, 0, mine) });
  return submit(battleState, 1, { type: 'move', move: slotOf(battleState, 1, theirs) }) ?? [];
};
const failed = (events: any[], side: number) => events.find((event) => event.type === 'nothing' && event.side === side);
const announced = (events: any[], side: number) => events.filter((event) => event.type === 'volatile' && event.side === side).map((event) => event.kind);
const flatBoosts = { atk: 0, def: 0, satk: 0, sdef: 0, spd: 0, acc: 0, eva: 0 };
const charizard = (moves: string[]) => mon(6, moves);
const snorlax = (moves: string[] = ['splash']) => mon(143, moves);

test('Heart Swap trades every stat stage with the foe', () => {
  const battleState = battle(charizard(['agility', 'heart-swap']), snorlax(['swords-dance', 'splash']));
  turn(battleState, 'agility', 'swords-dance');
  turn(battleState, 'heart-swap', 'splash');
  assert.deepEqual(active(battleState, 0).boosts, { ...flatBoosts, atk: 2 });
  assert.deepEqual(active(battleState, 1).boosts, { ...flatBoosts, spd: 2 });
});

test('Speed Swap trades the Speed stat with the foe', () => {
  const battleState = battle(charizard(['speed-swap']), snorlax());
  const [mine, theirs] = [active(battleState, 0).stats.spd, active(battleState, 1).stats.spd];
  assert.notEqual(mine, theirs);
  turn(battleState, 'speed-swap', 'splash');
  assert.deepEqual([active(battleState, 0).stats.spd, active(battleState, 1).stats.spd], [theirs, mine]);
});

test('Guard Split and Power Split share the average of their two stats and leave the others alone', () => {
  for (const [move, shared, kept] of [['guard-split', ['def', 'sdef'], ['atk', 'satk']], ['power-split', ['atk', 'satk'], ['def', 'sdef']]] as const) {
    const battleState = battle(charizard([move]), snorlax());
    const [user, foe] = [active(battleState, 0), active(battleState, 1)];
    const [before, foeBefore] = [{ ...user.stats }, { ...foe.stats }];
    turn(battleState, move, 'splash');
    for (const stat of shared) {
      const average = Math.floor((before[stat] + foeBefore[stat]) / 2);
      assert.deepEqual([user.stats[stat], foe.stats[stat]], [average, average], `${move} ${stat}`);
    }
    for (const stat of kept) assert.deepEqual([user.stats[stat], foe.stats[stat]], [before[stat], foeBefore[stat]], `${move} ${stat}`);
  }
});

test('Acupressure only raises a stat that is not maxed out, and fails when all of them are', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const battleState = battle(snorlax(['acupressure']), charizard(['splash']), rng(seed));
    const user = active(battleState, 0);
    user.boosts = { atk: 6, def: 0, satk: 6, sdef: 6, spd: 6, acc: 6, eva: 6 };
    turn(battleState, 'acupressure', 'splash');
    assert.equal(user.boosts.def, 2, `seed ${seed}`);
  }
  const maxed = battle(snorlax(['acupressure']), charizard(['splash']));
  active(maxed, 0).boosts = { atk: 6, def: 6, satk: 6, sdef: 6, spd: 6, acc: 6, eva: 6 };
  const events = turn(maxed, 'acupressure', 'splash');
  assert.ok(failed(events, 0));
  assert.ok(!events.some((event) => event.type === 'boost'));
});

test('Acupressure fails on a Contrary user whose only open stat is already at the bottom', () => {
  const battleState = battle(snorlax(['acupressure']), charizard(['splash']));
  const user = active(battleState, 0);
  user.ability = 'contrary';
  user.boosts = { atk: 6, def: -6, satk: 6, sdef: 6, spd: 6, acc: 6, eva: 6 };
  assert.ok(failed(turn(battleState, 'acupressure', 'splash'), 0));
  assert.equal(user.boosts.def, -6);
});

test('Belly Drum spends half the max HP to max out Attack', () => {
  const battleState = battle(snorlax(['belly-drum']), charizard(['splash']));
  const drummer = active(battleState, 0);
  turn(battleState, 'belly-drum', 'splash');
  assert.equal(drummer.hp, drummer.stats.hp - Math.floor(drummer.stats.hp / 2));
  assert.equal(drummer.boosts.atk, 6);
});

test('Belly Drum fails for lack of HP at half the max HP or less, and fails with no reason given when Attack is already maxed out', () => {
  const lowHp = battle(snorlax(['belly-drum']), charizard(['splash']));
  const tired = active(lowHp, 0);
  tired.hp = Math.floor(tired.stats.hp / 2);
  assert.equal(failed(turn(lowHp, 'belly-drum', 'splash'), 0)?.reason, 'lowHp');
  assert.deepEqual([tired.hp, tired.boosts.atk], [Math.floor(tired.stats.hp / 2), 0]);
  const maxedOut = battle(snorlax(['belly-drum']), charizard(['splash']));
  const strong = active(maxedOut, 0);
  strong.boosts.atk = 6;
  const nothing = failed(turn(maxedOut, 'belly-drum', 'splash'), 0);
  assert.ok(nothing);
  assert.equal(nothing.reason, undefined);
  assert.equal(strong.hp, strong.stats.hp);
});

test('Focus Energy, Laser Focus, Lock-On and Mind Reader announce what they set up', () => {
  for (const [move, kind] of [['focus-energy', 'focusenergy'], ['laser-focus', 'laserfocus'], ['lock-on', 'lockon'], ['mind-reader', 'lockon']]) {
    const battleState = battle(charizard([move]), snorlax());
    assert.deepEqual(announced(turn(battleState, move, 'splash'), 0), [kind], move);
  }
});

test('Focus Energy pumps the user up once, and fails while it lasts', () => {
  const battleState = battle(charizard(['focus-energy']), snorlax());
  turn(battleState, 'focus-energy', 'splash');
  assert.equal(active(battleState, 0).volatiles.focusEnergy, true);
  assert.ok(failed(turn(battleState, 'focus-energy', 'splash'), 0));
});

test('after Mind Reader the next move cannot miss', () => {
  const landed = (setUpMove: string) => {
    const roll = () => 0.9;
    const battleState = battle(charizard([setUpMove, 'dynamic-punch']), snorlax(), roll);
    turn(battleState, setUpMove, 'splash');
    return turn(battleState, 'dynamic-punch', 'splash').some((event) => event.type === 'damage' && event.side === 1);
  };
  assert.equal(landed('mind-reader'), true);
  assert.equal(landed('splash'), false);
});

test('Magnet Rise fails on a rooted user, and when a called one comes under Gravity', () => {
  const underGravity = battle([charizard(['splash', 'assist']), mon(81, ['magnet-rise'])], snorlax(['gravity']));
  turn(underGravity, 'splash', 'gravity');
  const called = turn(underGravity, 'assist', 'gravity');
  assert.ok(called.some((event) => event.type === 'move' && event.side === 0 && event.called));
  assert.ok(failed(called, 0));
  assert.equal(active(underGravity, 0).volatiles.magnetRise, undefined);
  const rooted = battle(mon(81, ['magnet-rise', 'ingrain']), snorlax());
  turn(rooted, 'ingrain', 'splash');
  assert.ok(failed(turn(rooted, 'magnet-rise', 'splash'), 0));
  assert.equal(active(rooted, 0).volatiles.magnetRise, undefined);
});

test('Magnet Rise announces that the user floats', () => {
  const battleState = battle(mon(81, ['magnet-rise']), snorlax());
  assert.deepEqual(announced(turn(battleState, 'magnet-rise', 'splash'), 0), ['magnetrise']);
});

test('Telekinesis fails on a rooted target, and when a called one comes under Gravity', () => {
  const underGravity = battle([charizard(['splash', 'assist']), mon(81, ['telekinesis'])], snorlax(['gravity']));
  turn(underGravity, 'splash', 'gravity');
  const called = turn(underGravity, 'assist', 'gravity');
  assert.ok(called.some((event) => event.type === 'move' && event.side === 0 && event.called));
  assert.ok(failed(called, 0));
  assert.equal(active(underGravity, 1).volatiles.telekinesis, undefined);
  const rooted = battle(charizard(['telekinesis', 'splash']), snorlax(['ingrain', 'splash']));
  turn(rooted, 'splash', 'ingrain');
  assert.ok(failed(turn(rooted, 'telekinesis', 'splash'), 0));
  assert.equal(active(rooted, 1).volatiles.telekinesis, undefined);
});

test('Roost heals half the max HP', () => {
  const battleState = battle(charizard(['roost']), snorlax());
  const rooster = active(battleState, 0);
  rooster.hp = 1;
  turn(battleState, 'roost', 'splash');
  assert.equal(rooster.hp, 1 + Math.floor(rooster.stats.hp / 2));
});

test('Aqua Ring heals a sixteenth of the max HP every turn, and fails while it lasts', () => {
  const battleState = battle(charizard(['aqua-ring']), snorlax());
  const ringed = active(battleState, 0);
  ringed.hp = 1;
  const events = turn(battleState, 'aqua-ring', 'splash');
  assert.deepEqual(announced(events, 0), ['aquaring']);
  assert.equal(ringed.hp, 1 + Math.floor(ringed.stats.hp / 16));
  assert.ok(failed(turn(battleState, 'aqua-ring', 'splash'), 0));
  assert.equal(ringed.hp, 1 + 2 * Math.floor(ringed.stats.hp / 16));
});

test('Stockpile stacks up to three times, announcing the count, and fails at the fourth', () => {
  const battleState = battle(snorlax(['stockpile']), charizard(['splash']));
  const counts = [1, 2, 3].map(() => turn(battleState, 'stockpile', 'splash').find((event) => event.type === 'volatile' && event.side === 0));
  assert.deepEqual(counts.map((event) => [event.kind, event.count]), [['stockpile', 1], ['stockpile', 2], ['stockpile', 3]]);
  assert.ok(failed(turn(battleState, 'stockpile', 'splash'), 0));
  assert.deepEqual(active(battleState, 0).boosts, { ...flatBoosts, def: 3, sdef: 3 });
});
