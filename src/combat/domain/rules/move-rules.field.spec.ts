import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let nextFighterId = 0;
const mon = (finalID: number, moves: string[], extra: Record<string, unknown> = {}): any => ({ id: `m${nextFighterId++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const battle = (first: any, second: any) =>
  createBattle({ id: 'x', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [first].flat() }, { trainerId: 'b', name: 'B', entries: [second].flat() }] });
const active = (battleState: any, side: number) => battleState.sides[side].team[battleState.sides[side].slots[0].fighter];
const slotOf = (battleState: any, side: number, move: string) => active(battleState, side).moves.findIndex((known: any) => known.key === move);
const turn = (battleState: any, mine: string, theirs: string): any[] => {
  submit(battleState, 0, { type: 'move', move: slotOf(battleState, 0, mine) });
  return submit(battleState, 1, { type: 'move', move: slotOf(battleState, 1, theirs) }) ?? [];
};
const failed = (events: any[], side: number) => events.some((event) => event.type === 'nothing' && event.side === side);
const flatBoosts = { atk: 0, def: 0, satk: 0, sdef: 0, spd: 0, acc: 0, eva: 0 };
const snorlax = (moves = ['splash']) => mon(143, moves, { abilityChoice: 'thick-fat' });
const jolteon = (moves: string[]) => mon(135, moves, { abilityChoice: 'volt-absorb' });
const charizard = (moves: string[]) => mon(6, moves, { abilityChoice: 'blaze' });

test('Endure leaves the user at 1 HP against a hit that would knock it out', () => {
  const battleState = battle(snorlax(['endure']), charizard(['dragon-claw']));
  active(battleState, 0).hp = 5;
  const events = turn(battleState, 'endure', 'dragon-claw');
  assert.ok(events.some((event) => event.type === 'damage' && event.side === 0));
  assert.equal(active(battleState, 0).hp, 1);
});

test('Crafty Shield keeps the foe status moves off the user side', () => {
  const battleState = battle(snorlax(['crafty-shield']), snorlax(['growl']));
  const events = turn(battleState, 'crafty-shield', 'growl');
  assert.ok(events.some((event) => event.type === 'sideStart' && event.side === 0 && event.kind === 'craftyshield'));
  assert.equal(active(battleState, 0).boosts.atk, 0);
});

test('Substitute costs a quarter of max HP and puts up a doll with that much HP', () => {
  const battleState = battle(snorlax(['substitute']), snorlax());
  const user = active(battleState, 0);
  const quarter = Math.floor(user.stats.hp / 4);
  const events = turn(battleState, 'substitute', 'splash');
  assert.equal(user.hp, user.stats.hp - quarter);
  assert.equal(user.volatiles.substitute, quarter);
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 0 && event.kind === 'substitute'));
  assert.equal(failed(events, 0), false);
});

test('Substitute fails while a doll stands, without costing HP', () => {
  const battleState = battle(snorlax(['substitute']), snorlax());
  turn(battleState, 'substitute', 'splash');
  const user = active(battleState, 0);
  const hpBefore = user.hp;
  const events = turn(battleState, 'substitute', 'splash');
  assert.ok(failed(events, 0));
  assert.equal(user.hp, hpBefore);
});

test('Substitute fails for low HP when the user has a quarter of max HP left', () => {
  const battleState = battle(snorlax(['substitute']), snorlax());
  const user = active(battleState, 0);
  user.hp = Math.floor(user.stats.hp / 4);
  const events = turn(battleState, 'substitute', 'splash');
  assert.ok(events.some((event) => event.type === 'nothing' && event.side === 0 && event.reason === 'lowHp'));
  assert.equal(user.hp, Math.floor(user.stats.hp / 4));
  assert.equal(user.volatiles.substitute, undefined);
});

test('Toxic Spikes and Sticky Web land on the foe side', () => {
  const battleState = battle(snorlax(['toxic-spikes', 'sticky-web']), snorlax());
  turn(battleState, 'toxic-spikes', 'splash');
  turn(battleState, 'sticky-web', 'splash');
  assert.deepEqual(battleState.sides.map((side: any) => side.toxicSpikes), [0, 1]);
  assert.deepEqual(battleState.sides.map((side: any) => side.hazards.stickyweb), [false, true]);
});

test('Safeguard, Mist and Lucky Chant guard the user side for five turns', () => {
  for (const [move, condition] of [['safeguard', 'safeguard'], ['mist', 'mist'], ['lucky-chant', 'luckychant']]) {
    const battleState = battle(snorlax([move]), snorlax());
    const events = turn(battleState, move, 'splash');
    assert.ok(events.some((event) => event.type === 'sideStart' && event.side === 0 && event.kind === condition), move);
    assert.deepEqual(battleState.sides.map((side: any) => side.conds[condition]), [4, undefined], move);
  }
});

test('Wonder Room, Mud Sport and Water Sport last five turns and Fairy Lock two', () => {
  for (const [move, room, turns] of [['wonder-room', 'wonderroom', 5], ['mud-sport', 'mudsport', 5], ['water-sport', 'watersport', 5], ['fairy-lock', 'fairylock', 2]] as const) {
    const battleState = battle(snorlax([move]), snorlax());
    const events = turn(battleState, move, 'splash');
    assert.ok(events.some((event) => event.type === 'fieldStart' && event.kind === room), move);
    assert.equal(battleState.field.rooms[room], turns - 1, move);
  }
});

test('Court Change swaps the hazards and side conditions of both sides', () => {
  const battleState = battle(snorlax(['stealth-rock', 'court-change']), snorlax(['tailwind', 'splash']));
  turn(battleState, 'stealth-rock', 'tailwind');
  turn(battleState, 'court-change', 'splash');
  assert.deepEqual(battleState.sides.map((side: any) => side.hazards.stealthrock), [true, false]);
  assert.deepEqual(battleState.sides.map((side: any) => side.conds.tailwind), [2, undefined]);
});

test('Tidy Up breaks no substitute when none stands', () => {
  const battleState = battle(snorlax(['tidy-up']), snorlax());
  const events = turn(battleState, 'tidy-up', 'splash');
  assert.equal(events.some((event) => event.type === 'volatileEnd' && event.kind === 'substitute'), false);
  assert.deepEqual(active(battleState, 0).boosts, { ...flatBoosts, atk: 1, spd: 1 });
});

test('Haze resets the stat stages of every fighter on the field', () => {
  const battleState = battle(snorlax(['swords-dance', 'haze']), snorlax(['agility', 'splash']));
  turn(battleState, 'swords-dance', 'agility');
  turn(battleState, 'haze', 'splash');
  assert.deepEqual(active(battleState, 0).boosts, flatBoosts);
  assert.deepEqual(active(battleState, 1).boosts, flatBoosts);
});

test('Psych Up gives no Focus Energy when the foe has none', () => {
  const battleState = battle(jolteon(['psych-up', 'splash']), snorlax(['swords-dance', 'splash']));
  turn(battleState, 'splash', 'swords-dance');
  turn(battleState, 'psych-up', 'splash');
  assert.deepEqual(active(battleState, 0).boosts, { ...flatBoosts, atk: 2 });
  assert.equal(active(battleState, 0).volatiles.focusEnergy, undefined);
});

test('Topsy-Turvy fails when the foe has no stat changes', () => {
  const battleState = battle(jolteon(['topsy-turvy']), snorlax());
  assert.ok(failed(turn(battleState, 'topsy-turvy', 'splash'), 0));
});

test('Guard Swap trades only the Defense stages and Power Swap only the attacking ones', () => {
  const swapped = (move: string) => {
    const battleState = battle(jolteon([move]), snorlax());
    active(battleState, 0).boosts = { atk: 1, def: 2, satk: 3, sdef: 4, spd: 5, acc: 0, eva: 0 };
    active(battleState, 1).boosts = { atk: -1, def: -2, satk: -3, sdef: -4, spd: -5, acc: 0, eva: 0 };
    turn(battleState, move, 'splash');
    return [active(battleState, 0).boosts, active(battleState, 1).boosts];
  };
  assert.deepEqual(swapped('guard-swap'), [
    { atk: 1, def: -2, satk: 3, sdef: -4, spd: 5, acc: 0, eva: 0 },
    { atk: -1, def: 2, satk: -3, sdef: 4, spd: -5, acc: 0, eva: 0 },
  ]);
  assert.deepEqual(swapped('power-swap'), [
    { atk: -1, def: 2, satk: -3, sdef: 4, spd: 5, acc: 0, eva: 0 },
    { atk: 1, def: -2, satk: 3, sdef: -4, spd: -5, acc: 0, eva: 0 },
  ]);
});

test('Tidy Up fails when it has nothing to clear and Attack and Speed are maxed', () => {
  const battleState = battle(snorlax(['tidy-up']), snorlax());
  active(battleState, 0).boosts = { ...flatBoosts, atk: 6, spd: 6 };
  assert.ok(failed(turn(battleState, 'tidy-up', 'splash'), 0));
});
