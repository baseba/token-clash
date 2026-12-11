import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, STRUGGLE_MOVE, submit } from '../battle.js';
import type { BattleFighter } from '../battle-types.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, ability: string | null, moves: string[] = ['splash']): any => ({
  id: `shared-${entryCount++}`,
  finalID,
  baseID: finalID,
  rarity: 'rare',
  level: 50,
  ivs: PERFECT_IVS,
  abilityChoice: ability,
  learned: moves,
  moveset: moves,
});

function battleOf(ours: any, theirs: any): BattleState {
  return createBattle({ id: 'shared', random: () => 0.5, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
}

const activeOn = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });

function grant(fighter: BattleFighter, ability: string): void {
  fighter.ability = ability;
  fighter.baseAbility = ability;
}

function use(battle: BattleState, side: number, key: string): Action {
  const moveIndex = activeOn(battle, side).moves.findIndex((known) => known.key === key);
  assert.ok(moveIndex >= 0, `side ${side} does not know ${key}`);
  return { type: 'move', move: moveIndex };
}

function play(battle: BattleState, ours: Action | string, theirs: Action | string = 'splash'): BattleEvent[] {
  submit(battle, 0, typeof ours === 'string' ? use(battle, 0, ours) : ours);
  return submit(battle, 1, typeof theirs === 'string' ? use(battle, 1, theirs) : theirs) ?? [];
}

const eventsOn = (events: BattleEvent[], type: BattleEvent['type'], side: number): any[] => events.filter((event: any) => event.type === type && event.side === side);
const introOn = (battle: BattleState, type: BattleEvent['type'], side: number): any[] => eventsOn(battle.intro, type, side);

function untilWeatherEnds(battle: BattleState): BattleEvent[] {
  let ending: BattleEvent[] = [];
  for (let turn = 0; turn < 8 && battle.field.weather; turn++) ending = play(battle, 'splash');
  assert.equal(battle.field.weather, null);
  return ending;
}

test('Forecast turns Castform into its rainy form in the rain, and says so', () => {
  const battle = battleOf(pokemon(351, 'forecast'), pokemon(382, 'drizzle'));
  const castform = activeOn(battle, 0);
  assert.deepEqual([castform.form, castform.types], ['castform-rainy', ['water']]);
  assert.equal(introOn(battle, 'ability', 0).length, 1);
});

test('Forecast says nothing when Castform comes in without weather', () => {
  const battle = battleOf(pokemon(351, 'forecast'), pokemon(143, 'thick-fat'));
  assert.deepEqual(introOn(battle, 'ability', 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});

test('Forecast turns Castform back to normal when the sun ends', () => {
  const battle = battleOf(pokemon(351, 'forecast'), pokemon(324, 'drought'));
  const castform = activeOn(battle, 0);
  assert.equal(castform.form, 'castform-sunny');
  untilWeatherEnds(battle);
  assert.deepEqual([castform.form, castform.types], [null, ['normal']]);
});

test('Forecast changes no Pokémon other than Castform', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['sunny-day']));
  grant(activeOn(battle, 0), 'forecast');
  play(battle, 'splash', 'sunny-day');
  assert.deepEqual([activeOn(battle, 0).form, activeOn(battle, 0).types], [null, ['normal']]);
});

test('Flower Gift leaves Cherrim alone when it comes in without sun', () => {
  const battle = battleOf(pokemon(421, 'flower-gift'), pokemon(143, 'thick-fat'));
  assert.deepEqual(introOn(battle, 'form', 0), []);
});

test('Flower Gift turns Cherrim back to normal when the sun ends', () => {
  const battle = battleOf(pokemon(421, 'flower-gift'), pokemon(324, 'drought'));
  const cherrim = activeOn(battle, 0);
  assert.equal(cherrim.form, 'cherrim-sunshine');
  untilWeatherEnds(battle);
  assert.equal(cherrim.form, null);
});

test('Flower Gift changes no Pokémon other than Cherrim', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['sunny-day']));
  grant(activeOn(battle, 0), 'flower-gift');
  play(battle, 'splash', 'sunny-day');
  assert.equal(activeOn(battle, 0).form, null);
});

function protean(finalID: number, moves: string[]): BattleState {
  const battle = battleOf(pokemon(finalID, null, moves), pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), 'protean');
  return battle;
}

test('Protean turns the Pokémon into the type of its first attack, once per entry', () => {
  const battle = protean(143, ['tackle', 'ember', 'water-gun']);
  const user = activeOn(battle, 0);
  assert.deepEqual(eventsOn(play(battle, 'tackle'), 'ability', 0), []);
  const changed = play(battle, 'ember');
  assert.deepEqual(user.types, ['fire']);
  assert.equal(eventsOn(changed, 'ability', 0).length, 1);
  play(battle, 'water-gun');
  assert.deepEqual(user.types, ['fire']);
});

test('Protean turns a dual-type Pokémon into the single type of its attack', () => {
  const battle = protean(94, ['shadow-ball']);
  play(battle, 'shadow-ball');
  assert.deepEqual(activeOn(battle, 0).types, ['ghost']);
});

test('Protean ignores status moves', () => {
  const battle = protean(143, ['thunder-wave']);
  const events = play(battle, 'thunder-wave');
  assert.deepEqual(activeOn(battle, 0).types, ['normal']);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Protean ignores Struggle, which has no type', () => {
  const battle = protean(94, ['shadow-ball']);
  const user = activeOn(battle, 0);
  for (const move of user.moves) user.pp[move.key] = 0;
  play(battle, { type: 'move', move: STRUGGLE_MOVE });
  assert.deepEqual(user.types, ['ghost', 'poison']);
});

function dazzling(attackerAbility: string, move: string): { events: BattleEvent[]; holder: BattleFighter } {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', [move]));
  const holder = activeOn(battle, 0);
  grant(holder, 'dazzling');
  grant(activeOn(battle, 1), attackerAbility);
  return { events: play(battle, 'splash', move), holder };
}

test('Dazzling blocks a foe\'s priority move and says so', () => {
  const { events, holder } = dazzling('pickup', 'quick-attack');
  assert.equal(holder.hp, holder.stats.hp);
  assert.equal(eventsOn(events, 'immune', 0).length, 1);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Dazzling lets moves without priority through', () => {
  const { events, holder } = dazzling('pickup', 'tackle');
  assert.ok(holder.hp < holder.stats.hp);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Dazzling is ignored by a Mold Breaker attacker', () => {
  const { holder } = dazzling('mold-breaker', 'quick-attack');
  assert.ok(holder.hp < holder.stats.hp);
});

test('Intrepid Sword raises Attack only the first time Zacian comes in', () => {
  const battle = battleOf([pokemon(888, 'intrepid-sword'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  const zacian = activeOn(battle, 0);
  assert.equal(zacian.boosts.atk, 1);
  play(battle, { type: 'switch', to: 1 });
  const back = play(battle, { type: 'switch', to: 0 });
  assert.equal(zacian.boosts.atk, 0);
  assert.deepEqual(eventsOn(back, 'ability', 0), []);
});
