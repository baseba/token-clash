import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit, validActions } from './battle.js';
import { rng } from '../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let nextFighterId = 0;
const mon = (finalID: number, moves: string[], extra: Record<string, unknown> = {}): any => ({ id: `m${nextFighterId++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const battle = (first: any, second: any, seed = 1) => createBattle({ id: 'x', random: rng(seed), sides: [{ trainerId: 'a', name: 'A', entries: [first].flat() }, { trainerId: 'b', name: 'B', entries: [second].flat() }] });
const active = (battleState: any, side: number) => battleState.sides[side].team[battleState.sides[side].slots[0].fighter];
const slotOf = (battleState: any, side: number, move: string) => active(battleState, side).moves.findIndex((known: any) => known.key === move);
const turn = (battleState: any, mine: string, theirs: string): any[] => {
  submit(battleState, 0, { type: 'move', move: slotOf(battleState, 0, mine) });
  return submit(battleState, 1, { type: 'move', move: slotOf(battleState, 1, theirs) }) ?? [];
};
const dealt = (events: any[], side: number) => events.filter((event) => event.type === 'damage' && event.side === side).reduce((sum, event) => sum + event.amount, 0);
const failedWith = (events: any[], side: number, reason: string) => events.some((event) => event.type === 'nothing' && event.side === side && event.reason === reason);
const flatBoosts = { atk: 0, def: 0, satk: 0, sdef: 0, spd: 0, acc: 0, eva: 0 };
const snorlax = (moves = ['splash']) => mon(143, moves, { abilityChoice: 'thick-fat' });
const charizard = (moves: string[]) => mon(6, moves, { abilityChoice: 'blaze' });

test('Tidy Up breaks the foe substitute, clears the hazards on both sides and raises Attack and Speed', () => {
  const battleState = battle(charizard(['tidy-up', 'splash', 'stealth-rock']), snorlax(['substitute', 'splash', 'spikes']));
  turn(battleState, 'stealth-rock', 'spikes');
  turn(battleState, 'splash', 'substitute');
  assert.equal(battleState.sides[0].hazards.spikes, 1);
  assert.equal(battleState.sides[1].hazards.stealthrock, true);
  const events = turn(battleState, 'tidy-up', 'splash');
  assert.equal(battleState.sides[0].hazards.spikes, 0);
  assert.equal(battleState.sides[1].hazards.stealthrock, false);
  assert.ok(events.some((event) => event.type === 'volatileEnd' && event.side === 1 && event.kind === 'substitute'));
  assert.equal(active(battleState, 1).volatiles.substitute, undefined);
  assert.deepEqual(active(battleState, 0).boosts, { ...flatBoosts, atk: 1, spd: 1 });
});

test('Psych Up copies the foe boosts and its Focus Energy', () => {
  const battleState = battle(charizard(['psych-up', 'splash']), snorlax(['swords-dance', 'focus-energy']));
  turn(battleState, 'splash', 'swords-dance');
  turn(battleState, 'splash', 'focus-energy');
  turn(battleState, 'psych-up', 'swords-dance');
  assert.deepEqual(active(battleState, 0).boosts, { ...flatBoosts, atk: 2 });
  assert.equal(active(battleState, 0).volatiles.focusEnergy, true);
});

test('Topsy-Turvy turns the foe boosts upside down', () => {
  const battleState = battle(charizard(['topsy-turvy', 'splash']), snorlax(['swords-dance', 'splash']));
  turn(battleState, 'splash', 'swords-dance');
  turn(battleState, 'topsy-turvy', 'splash');
  assert.deepEqual(active(battleState, 1).boosts, { ...flatBoosts, atk: -2 });
});

const assistedInto = (move: string) => turn(battle([charizard(['assist']), snorlax([move])], snorlax()), 'assist', 'splash');

test('Swallow and Spit Up fail with nothing stored', () => {
  assert.ok(failedWith(assistedInto('swallow'), 0, 'noStockpile'));
  assert.ok(failedWith(assistedInto('spit-up'), 0, 'noStockpile'));
});

test('Swallow heals a quarter of max HP per stockpile and spends it', () => {
  const battleState = battle(snorlax(['stockpile', 'swallow']), charizard(['splash']));
  turn(battleState, 'stockpile', 'splash');
  assert.equal(active(battleState, 0).boosts.def, 1);
  const swallower = active(battleState, 0);
  swallower.hp = 1;
  turn(battleState, 'swallow', 'splash');
  assert.equal(swallower.hp, 1 + Math.floor(swallower.stats.hp / 4));
  assert.deepEqual(swallower.boosts, flatBoosts);
  assert.equal(swallower.volatiles.stockpile, undefined);
});

test('Spit Up gets 100 power per stockpile and spends it', () => {
  const spitAfter = (stockpiles: number) => {
    const battleState = battle(snorlax(['stockpile', 'spit-up']), charizard(['splash']), 2);
    for (let round = 0; round < stockpiles; round++) turn(battleState, 'stockpile', 'splash');
    return { spitter: active(battleState, 0), events: turn(battleState, 'spit-up', 'splash') };
  };
  const once = spitAfter(1);
  assert.ok(dealt(once.events, 1) > 0);
  assert.ok(dealt(spitAfter(2).events, 1) > dealt(once.events, 1) * 1.5);
  assert.equal(once.spitter.volatiles.stockpile, undefined);
  assert.deepEqual(once.spitter.boosts, flatBoosts);
});

test('Imprison bars the foe from moves the user also knows', () => {
  const battleState = battle(charizard(['imprison', 'tackle']), snorlax(['tackle', 'splash']));
  assert.ok(validActions(battleState, 1).some((action: any) => action.type === 'move' && action.move === slotOf(battleState, 1, 'tackle')));
  const events = turn(battleState, 'imprison', 'splash');
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 0 && event.kind === 'imprison'));
  const moves = validActions(battleState, 1).filter((action: any) => action.type === 'move').map((action: any) => action.move);
  assert.deepEqual(moves, [slotOf(battleState, 1, 'splash')]);
});

test('Nightmare hurts a sleeping foe a quarter of its HP each turn', () => {
  const battleState = battle(charizard(['nightmare', 'splash']), snorlax());
  const sleeper = active(battleState, 1);
  sleeper.status = { kind: 'slp', turns: 3 };
  const events = turn(battleState, 'nightmare', 'splash');
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 1 && event.kind === 'nightmare'));
  assert.ok(events.some((event) => event.type === 'hurt' && event.side === 1 && event.cause === 'nightmare' && event.amount === Math.floor(sleeper.stats.hp / 4)));
});

test('Quash marks a foe that has not moved yet', () => {
  const events = turn(battle(charizard(['quash']), snorlax()), 'quash', 'splash');
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 1 && event.kind === 'quash'));
});

test('Worry Seed gives Insomnia and wakes a sleeping foe', () => {
  const battleState = battle(charizard(['worry-seed']), snorlax());
  const sleeper = active(battleState, 1);
  sleeper.status = { kind: 'slp', turns: 3 };
  const events = turn(battleState, 'worry-seed', 'splash');
  assert.equal(sleeper.ability, 'insomnia');
  assert.equal(sleeper.status, null);
  assert.ok(events.some((event) => event.type === 'cure' && event.side === 1 && event.status === 'slp'));
});

test('Conversion turns the user into the type of its first move', () => {
  const battleState = battle(charizard(['water-gun', 'conversion']), snorlax());
  turn(battleState, 'conversion', 'splash');
  assert.deepEqual(active(battleState, 0).types, ['water']);
});

test('Venom Drench lowers Attack, Special Attack and Speed of a poisoned foe only', () => {
  const battleState = battle(charizard(['venom-drench']), snorlax());
  turn(battleState, 'venom-drench', 'splash');
  assert.deepEqual(active(battleState, 1).boosts, flatBoosts);
  active(battleState, 1).status = { kind: 'psn', turns: 0 };
  turn(battleState, 'venom-drench', 'splash');
  assert.deepEqual(active(battleState, 1).boosts, { ...flatBoosts, atk: -1, satk: -1, spd: -1 });
  const badlyPoisoned = battle(charizard(['venom-drench']), snorlax());
  active(badlyPoisoned, 1).status = { kind: 'tox', turns: 0 };
  turn(badlyPoisoned, 'venom-drench', 'splash');
  assert.deepEqual(active(badlyPoisoned, 1).boosts, { ...flatBoosts, atk: -1, satk: -1, spd: -1 });
});

test('Psycho Shift passes the user status to the foe, unless the foe cannot take it', () => {
  const battleState = battle(mon(68, ['psycho-shift']), snorlax());
  active(battleState, 0).status = { kind: 'brn', turns: 0 };
  turn(battleState, 'psycho-shift', 'splash');
  assert.equal(active(battleState, 1).status?.kind, 'brn');
  assert.equal(active(battleState, 0).status, null);
  const immune = battle(mon(68, ['psycho-shift']), charizard(['splash']));
  active(immune, 0).status = { kind: 'brn', turns: 0 };
  const events = turn(immune, 'psycho-shift', 'splash');
  assert.ok(events.some((event) => event.type === 'nothing' && event.side === 0));
  assert.equal(active(immune, 0).status?.kind, 'brn');
  assert.equal(active(immune, 1).status, null);
});

test('Floral Healing heals half of max HP, and two thirds on Grassy Terrain', () => {
  const plain = battle(charizard(['floral-healing']), snorlax());
  const plainHealer = active(plain, 0);
  plainHealer.hp = 1;
  const plainEvents = turn(plain, 'floral-healing', 'splash');
  assert.ok(plainEvents.some((event) => event.type === 'heal' && event.side === 0 && event.amount === Math.floor(plainHealer.stats.hp / 2)));
  const battleState = battle(charizard(['grassy-terrain', 'floral-healing']), snorlax());
  turn(battleState, 'grassy-terrain', 'splash');
  const healer = active(battleState, 0);
  healer.hp = 1;
  const events = turn(battleState, 'floral-healing', 'splash');
  assert.ok(events.some((event) => event.type === 'heal' && event.side === 0 && event.amount === Math.floor((healer.stats.hp * 2) / 3)));
});

test('Refresh cures a burn', () => {
  const battleState = battle(charizard(['refresh']), snorlax());
  active(battleState, 0).status = { kind: 'brn', turns: 0 };
  const events = turn(battleState, 'refresh', 'splash');
  assert.equal(active(battleState, 0).status, null);
  assert.ok(events.some((event) => event.type === 'cure' && event.side === 0 && event.status === 'brn'));
});
