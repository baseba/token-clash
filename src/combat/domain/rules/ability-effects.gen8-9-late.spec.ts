import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, STRUGGLE_MOVE, submit, validActions } from '../battle.js';
import type { BattleFighter } from '../battle-types.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, ability: string | null, moves: string[] = ['splash']): any => ({
  id: `gen8-9-late-${entryCount++}`,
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
  return createBattle({ id: 'gen8-9-late', random: () => 0.5, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
}

function doublesOf(ours: any[], theirs: any[]): BattleState {
  return createBattle({ id: 'gen8-9-late-doubles', slots: 2, random: () => 0.5, sides: [{ trainerId: 'a', name: 'Ana', entries: ours }, { trainerId: 'b', name: 'Beto', entries: theirs }] });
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
const notesOn = (events: BattleEvent[], side: number) => eventsOn(events, 'ability', side).map((event) => event.note);
const damageTo = (events: BattleEvent[], side: number) => eventsOn(events, 'damage', side).reduce((sum, event) => sum + event.amount, 0);
const moveChoices = (battle: BattleState, side: number) =>
  validActions(battle, side).flatMap((action) => (action.type === 'move' ? [activeOn(battle, side).moves[action.move].key] : []));

function damageDealt(move: string, attackerAbility: string): number {
  const battle = battleOf(pokemon(143, 'thick-fat', [move]), pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), attackerAbility);
  grant(activeOn(battle, 1), 'run-away');
  return damageTo(play(battle, move), 1);
}

function assertPowered(move: string, ability: string, multiplier: number): void {
  const plain = damageDealt(move, 'run-away');
  const powered = damageDealt(move, ability);
  assert.ok(powered > plain * (multiplier - 0.1) && powered < plain * (multiplier + 0.1), `${ability} ${move}: ${powered} vs ${plain}`);
}

function hitBy(move: string, ability: string, attackerAbility: string | null = 'thick-fat'): { battle: BattleState; events: BattleEvent[] } {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', [move]));
  grant(activeOn(battle, 0), ability);
  activeOn(battle, 1).ability = attackerAbility;
  return { battle, events: play(battle, 'splash', move) };
}

const FIRST: Action = { type: 'move', move: 0 };

function swipedNextToRoughSkin(ability: string): { battle: BattleState; events: BattleEvent[] } {
  const battle = doublesOf(
    [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')],
    [pokemon(143, 'thick-fat', ['breaking-swipe']), pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')],
  );
  grant(fighterAt(battle, { side: 0, slot: 0 }), 'rough-skin');
  grant(fighterAt(battle, { side: 0, slot: 1 }), ability);
  fighterAt(battle, { side: 1, slot: 0 }).hp = 1;
  submit(battle, 0, FIRST, FIRST);
  return { battle, events: submit(battle, 1, FIRST, FIRST) ?? [] };
}

function knockOut(ability: string): BattleFighter {
  const battle = battleOf(pokemon(143, 'thick-fat', ['tackle']), [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')]);
  grant(activeOn(battle, 0), ability);
  activeOn(battle, 1).hp = 1;
  play(battle, 'tackle');
  return activeOn(battle, 0);
}

function entryNotes(ability: string): (string | undefined)[] {
  const battle = battleOf([pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  grant(battle.sides[0].team[1], ability);
  return notesOn(play(battle, { type: 'switch', to: 1 }), 0);
}

test('Steely Spirit, Transistor and Dragon\'s Maw power up moves of their type', () => {
  assertPowered('iron-head', 'steely-spirit', 1.5);
  assertPowered('thunder-shock', 'transistor', 1.3);
  assertPowered('dragon-breath', 'dragons-maw', 1.5);
});

test('Perish Body gives a perish count to the attacker that touches it and to itself', () => {
  const { battle, events } = hitBy('tackle', 'perish-body');
  assert.ok(activeOn(battle, 0).volatiles.perish);
  assert.ok(activeOn(battle, 1).volatiles.perish);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Perish Body ignores attacks without contact', () => {
  const { battle, events } = hitBy('water-gun', 'perish-body');
  assert.ok(!activeOn(battle, 0).volatiles.perish);
  assert.ok(!activeOn(battle, 1).volatiles.perish);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Perish Body does nothing to an attacker that already counts down', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(battle, 0), 'perish-body');
  activeOn(battle, 1).volatiles.perish = 3;
  const events = play(battle, 'splash', 'tackle');
  assert.ok(!activeOn(battle, 0).volatiles.perish);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Perish Body does nothing when the attacker already fainted to the ally beside it', () => {
  const { battle, events } = swipedNextToRoughSkin('perish-body');
  assert.equal(fighterAt(battle, { side: 1, slot: 0 }).hp, 0);
  assert.ok(!fighterAt(battle, { side: 0, slot: 1 }).volatiles.perish);
  assert.deepEqual(events.filter((event: any) => event.type === 'ability' && event.side === 0 && event.slot === 1), []);
});

test('Wandering Spirit swaps abilities with an attacker that touches it', () => {
  const { battle, events } = hitBy('tackle', 'wandering-spirit');
  assert.deepEqual([activeOn(battle, 0).ability, activeOn(battle, 1).ability], ['thick-fat', 'wandering-spirit']);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Wandering Spirit also swaps an ability that has no effect in battle', () => {
  const { battle } = hitBy('tackle', 'wandering-spirit', 'run-away');
  assert.deepEqual([activeOn(battle, 0).ability, activeOn(battle, 1).ability], ['run-away', 'wandering-spirit']);
});

test('Wandering Spirit swaps nothing without contact, with an ability that cannot be copied, or with no ability at all', () => {
  for (const [move, attackerAbility] of [['water-gun', 'thick-fat'], ['tackle', 'hunger-switch'], ['tackle', 'comatose'], ['tackle', null]] as const) {
    const { battle, events } = hitBy(move, 'wandering-spirit', attackerAbility);
    assert.deepEqual([activeOn(battle, 0).ability, activeOn(battle, 1).ability], ['wandering-spirit', attackerAbility], `${move} ${attackerAbility}`);
    assert.deepEqual(eventsOn(events, 'ability', 0), [], `${move} ${attackerAbility}`);
  }
});

test('Wandering Spirit does not take Neutralizing Gas from an attacker that fainted to the Rocky Helmet beside it', () => {
  const battle = doublesOf(
    [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')],
    [pokemon(143, 'thick-fat', ['breaking-swipe']), pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')],
  );
  fighterAt(battle, { side: 0, slot: 0 }).item = 'rocky-helmet';
  const wanderer = fighterAt(battle, { side: 0, slot: 1 });
  grant(wanderer, 'wandering-spirit');
  const gasHolder = fighterAt(battle, { side: 1, slot: 0 });
  grant(gasHolder, 'neutralizing-gas');
  gasHolder.hp = 1;
  submit(battle, 0, FIRST, FIRST);
  submit(battle, 1, FIRST, FIRST);
  assert.equal(gasHolder.hp, 0);
  assert.deepEqual([wanderer.ability, gasHolder.ability], ['wandering-spirit', 'neutralizing-gas']);
});

test('Gorilla Tactics powers up physical moves only', () => {
  assertPowered('tackle', 'gorilla-tactics', 1.5);
  assertPowered('flamethrower', 'gorilla-tactics', 1);
});

test('Gorilla Tactics lets its holder Struggle and keeps its lock through that turn', () => {
  const battle = battleOf(pokemon(143, 'thick-fat', ['tackle', 'quick-attack']), pokemon(143, 'thick-fat'));
  const locked = activeOn(battle, 0);
  grant(locked, 'gorilla-tactics');
  play(battle, 'quick-attack');
  locked.pp['quick-attack'] = 0;
  assert.ok(damageTo(play(battle, { type: 'move', move: STRUGGLE_MOVE }), 1) > 0);
  locked.pp['quick-attack'] = 5;
  assert.deepEqual(moveChoices(battle, 0), ['quick-attack']);
});

test('Neutralizing Gas announces itself when it comes in', () => {
  assert.deepEqual(entryNotes('neutralizing-gas'), ['neutralizingGas']);
});

test('Gastro Acid cannot suppress Neutralizing Gas or As One', () => {
  for (const ability of ['neutralizing-gas', 'as-one-glastrier', 'as-one-spectrier']) {
    const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['gastro-acid']));
    grant(activeOn(battle, 0), ability);
    play(battle, 'splash', 'gastro-acid');
    assert.ok(!activeOn(battle, 0).volatiles.gastroAcid, ability);
  }
});

test('Pastel Veil comes in quietly with no ally beside it', () => {
  assert.deepEqual(entryNotes('pastel-veil'), []);
});

test('Pastel Veil comes in quietly next to a healthy ally', () => {
  const battle = doublesOf(
    [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')],
    [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')],
  );
  grant(battle.sides[0].team[2], 'pastel-veil');
  submit(battle, 0, { type: 'switch', to: 2 }, FIRST);
  const events = submit(battle, 1, FIRST, FIRST) ?? [];
  assert.deepEqual(events.filter((event: any) => event.type === 'ability' && event.side === 0), []);
});

test('Chilling Neigh and As One (Glastrier) raise the Attack after a knockout, Grim Neigh\'s twin raises the Special Attack', () => {
  for (const ability of ['chilling-neigh', 'as-one-glastrier']) {
    const winner = knockOut(ability);
    assert.deepEqual([winner.boosts.atk, winner.boosts.satk], [1, 0], ability);
  }
  const specialWinner = knockOut('as-one-spectrier');
  assert.deepEqual([specialWinner.boosts.atk, specialWinner.boosts.satk], [0, 1]);
});

test('As One announces itself when it comes in', () => {
  assert.deepEqual(entryNotes('as-one-glastrier'), ['asOne']);
  assert.deepEqual(entryNotes('as-one-spectrier'), ['asOne']);
});

test('Trace cannot copy As One', () => {
  for (const ability of ['as-one-glastrier', 'as-one-spectrier']) {
    const battle = battleOf(pokemon(143, 'thick-fat'), [pokemon(143, 'thick-fat'), pokemon(137, 'trace')]);
    grant(activeOn(battle, 0), ability);
    play(battle, 'splash', { type: 'switch', to: 1 });
    assert.equal(activeOn(battle, 1).ability, 'trace', ability);
  }
});

test('Lingering Aroma passes itself on to an attacker that touches it', () => {
  const { battle, events } = hitBy('tackle', 'lingering-aroma');
  assert.equal(activeOn(battle, 1).ability, 'lingering-aroma');
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Lingering Aroma also replaces an ability that has no effect in battle', () => {
  const { battle } = hitBy('tackle', 'lingering-aroma', 'run-away');
  assert.equal(activeOn(battle, 1).ability, 'lingering-aroma');
});

test('Lingering Aroma changes nothing without contact, on an attacker that has it, cannot lose its ability, or has none', () => {
  for (const [move, attackerAbility] of [['water-gun', 'thick-fat'], ['tackle', 'lingering-aroma'], ['tackle', 'comatose'], ['tackle', null]] as const) {
    const { battle, events } = hitBy(move, 'lingering-aroma', attackerAbility);
    assert.equal(activeOn(battle, 1).ability, attackerAbility, `${move} ${attackerAbility}`);
    assert.deepEqual(eventsOn(events, 'ability', 0), [], `${move} ${attackerAbility}`);
  }
});

test('Seed Sower turns the field into Grassy Terrain when an attack hits it', () => {
  const { battle, events } = hitBy('tackle', 'seed-sower');
  assert.equal(battle.field.terrain, 'grassy');
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Thermal Exchange keeps burns away but not other statuses', () => {
  const burned = hitBy('will-o-wisp', 'thermal-exchange');
  assert.equal(activeOn(burned.battle, 0).status, null);
  assert.equal(eventsOn(burned.events, 'ability', 0).length, 1);
  const paralyzed = hitBy('thunder-wave', 'thermal-exchange');
  assert.equal(activeOn(paralyzed.battle, 0).status?.kind, 'par');
});

test('Thermal Exchange raises the Attack when a Fire attack hits, and only a Fire attack', () => {
  assert.equal(activeOn(hitBy('ember', 'thermal-exchange').battle, 0).boosts.atk, 1);
  assert.equal(activeOn(hitBy('tackle', 'thermal-exchange').battle, 0).boosts.atk, 0);
});

test('Anger Shell trades defenses for offense when a hit drops the Pokémon below half its HP', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  const angered = activeOn(battle, 0);
  grant(angered, 'anger-shell');
  angered.hp = Math.floor(angered.stats.hp / 2) + 1;
  const events = play(battle, 'splash', 'tackle');
  assert.ok(angered.hp > 0 && angered.hp <= angered.stats.hp / 2);
  assert.deepEqual((['atk', 'satk', 'spd', 'def', 'sdef'] as const).map((stat) => angered.boosts[stat]), [1, 1, 1, -1, -1]);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Anger Shell stays put after a hit that leaves the Pokémon above half its HP', () => {
  const { battle, events } = hitBy('tackle', 'anger-shell');
  assert.ok(activeOn(battle, 0).hp > activeOn(battle, 0).stats.hp / 2);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
  assert.equal(activeOn(battle, 0).boosts.atk, 0);
});
