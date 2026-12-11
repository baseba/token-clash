import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, submit } from '../battle.js';
import type { BattleFighter } from '../battle-types.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, ability: string | null, moves: string[] = ['splash']): any => ({
  id: `gen7-8-${entryCount++}`,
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
  return createBattle({ id: 'gen7-8', random: () => 0.5, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
}

function doublesOf(ours: any[], theirs: any[]): BattleState {
  return createBattle({ id: 'gen7-8-doubles', slots: 2, random: () => 0.5, sides: [{ trainerId: 'a', name: 'Ana', entries: ours }, { trainerId: 'b', name: 'Beto', entries: theirs }] });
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

function damageDealt(move: string, attackerAbility: string, defenderAbility: string): number {
  const battle = battleOf(pokemon(143, 'thick-fat', [move]), pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), attackerAbility);
  grant(activeOn(battle, 1), defenderAbility);
  return damageTo(play(battle, move), 1);
}

const FIRST: Action = { type: 'move', move: 0 };

function spreadOnto(guard: string, tested: string | ((battle: BattleState) => void)): { battle: BattleState; events: BattleEvent[] } {
  const battle = doublesOf(
    [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')],
    [pokemon(143, 'thick-fat', ['breaking-swipe']), pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')],
  );
  grant(fighterAt(battle, { side: 0, slot: 0 }), guard);
  if (typeof tested === 'string') grant(fighterAt(battle, { side: 0, slot: 1 }), tested);
  else tested(battle);
  fighterAt(battle, { side: 1, slot: 0 }).hp = 1;
  submit(battle, 0, FIRST, FIRST);
  return { battle, events: submit(battle, 1, FIRST, FIRST) ?? [] };
}

test('Dancer announces itself when it copies a dance', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['swords-dance']));
  grant(activeOn(battle, 0), 'dancer');
  const events = play(battle, 'splash', 'swords-dance');
  assert.equal(activeOn(battle, 0).boosts.atk, 2);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Fluffy halves contact damage and doubles Fire damage, so a Fire punch hits as hard as usual', () => {
  const plainTackle = damageDealt('tackle', 'run-away', 'run-away');
  const fluffyTackle = damageDealt('tackle', 'run-away', 'fluffy');
  assert.ok(fluffyTackle > plainTackle * 0.4 && fluffyTackle < plainTackle * 0.6, `${fluffyTackle} vs ${plainTackle}`);

  const plainFlames = damageDealt('flamethrower', 'run-away', 'run-away');
  const fluffyFlames = damageDealt('flamethrower', 'run-away', 'fluffy');
  assert.ok(fluffyFlames > plainFlames * 1.8 && fluffyFlames < plainFlames * 2.2, `${fluffyFlames} vs ${plainFlames}`);

  const plainPunch = damageDealt('fire-punch', 'run-away', 'run-away');
  assert.ok(Math.abs(damageDealt('fire-punch', 'run-away', 'fluffy') - plainPunch) <= 1);
});

test('Mold Breaker ignores Fluffy', () => {
  assert.equal(damageDealt('tackle', 'mold-breaker', 'fluffy'), damageDealt('tackle', 'mold-breaker', 'run-away'));
});

test('Soul-Heart raises the Special Attack when a foe faints', () => {
  const battle = battleOf(pokemon(143, 'thick-fat', ['tackle']), [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')]);
  const hearted = activeOn(battle, 0);
  grant(hearted, 'soul-heart');
  activeOn(battle, 1).hp = 1;
  const events = play(battle, 'tackle');
  assert.equal(hearted.boosts.satk, 1);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Electric Surge sets Electric Terrain when the Pokémon comes in', () => {
  const battle = battleOf(pokemon(785, 'electric-surge'), pokemon(143, 'thick-fat'));
  assert.equal(battle.field.terrain, 'electric');
});

test('Full Metal Body keeps its stats from dropping even against Mold Breaker', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['snarl']));
  grant(activeOn(battle, 0), 'full-metal-body');
  grant(activeOn(battle, 1), 'mold-breaker');
  const events = play(battle, 'splash', 'snarl');
  assert.equal(activeOn(battle, 0).boosts.satk, 0);
  assert.deepEqual(notesOn(events, 0), ['noDrop']);
});

test('Prism Armor softens only super effective hits', () => {
  const plainSuper = damageDealt('brick-break', 'run-away', 'run-away');
  const armoredSuper = damageDealt('brick-break', 'run-away', 'prism-armor');
  assert.ok(armoredSuper > plainSuper * 0.7 && armoredSuper < plainSuper * 0.8, `${armoredSuper} vs ${plainSuper}`);
  assert.equal(damageDealt('tackle', 'run-away', 'prism-armor'), damageDealt('tackle', 'run-away', 'run-away'));
});

test('Dauntless Shield raises the Defense the first time the Pokémon comes in, and only then', () => {
  const battle = battleOf([pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  const shielded = battle.sides[0].team[1];
  grant(shielded, 'dauntless-shield');
  play(battle, { type: 'switch', to: 1 });
  assert.equal(shielded.boosts.def, 1);
  play(battle, { type: 'switch', to: 0 });
  play(battle, { type: 'switch', to: 1 });
  assert.equal(shielded.boosts.def, 0);
});

test('Cotton Down lowers the Speed of any attacker that hits it, with contact or without', () => {
  for (const move of ['tackle', 'water-gun']) {
    const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', [move]));
    grant(activeOn(battle, 0), 'cotton-down');
    const events = play(battle, 'splash', move);
    assert.equal(activeOn(battle, 1).boosts.spd, -1, move);
    assert.equal(eventsOn(events, 'ability', 0).length, 1, move);
  }
});

test('Cotton Down stays quiet when the attacker already fainted to the ally beside it', () => {
  const { battle, events } = spreadOnto('rough-skin', 'cotton-down');
  assert.equal(fighterAt(battle, { side: 1, slot: 0 }).hp, 0);
  assert.deepEqual(events.filter((event: any) => event.type === 'ability' && event.side === 0 && event.slot === 1), []);
});

test('Mirror Armor announces itself as it sends a stat drop back', () => {
  const battle = battleOf(pokemon(823, 'mirror-armor'), pokemon(143, 'thick-fat', ['leer']));
  const events = play(battle, 'splash', 'leer');
  assert.deepEqual([activeOn(battle, 0).boosts.def, activeOn(battle, 1).boosts.def], [0, -1]);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Mirror Armor keeps a raise from a foe and says nothing', () => {
  const battle = battleOf(pokemon(823, 'mirror-armor'), pokemon(143, 'thick-fat', ['swagger']));
  const events = play(battle, 'splash', 'swagger');
  assert.deepEqual([activeOn(battle, 0).boosts.atk, activeOn(battle, 1).boosts.atk], [2, 0]);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Mirror Armor lets the Pokémon lower its own stats', () => {
  const battle = battleOf(pokemon(823, 'mirror-armor', ['superpower']), pokemon(143, 'thick-fat'));
  const events = play(battle, 'superpower');
  assert.deepEqual([activeOn(battle, 0).boosts.atk, activeOn(battle, 0).boosts.def], [-1, -1]);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Mirror Armor takes a drop that has no one to send it back to', () => {
  const battle = battleOf([pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat', ['sticky-web', 'splash']));
  const armored = battle.sides[0].team[1];
  grant(armored, 'mirror-armor');
  play(battle, 'splash', 'sticky-web');
  play(battle, { type: 'switch', to: 1 });
  assert.equal(armored.boosts.spd, -1);
});

test('Mold Breaker gets a drop past Mirror Armor', () => {
  const battle = battleOf(pokemon(823, 'mirror-armor'), pokemon(143, 'thick-fat', ['snarl']));
  grant(activeOn(battle, 1), 'mold-breaker');
  play(battle, 'splash', 'snarl');
  assert.deepEqual([activeOn(battle, 0).boosts.satk, activeOn(battle, 1).boosts.satk], [-1, 0]);
});

test('Gulp Missile also catches its prey with Dive', () => {
  const battle = battleOf(pokemon(845, 'gulp-missile', ['dive']), pokemon(143, 'thick-fat'));
  play(battle, 'dive');
  play(battle, 'dive');
  assert.equal(activeOn(battle, 0).form, 'cramorant-gulping');
});

test('Gulp Missile spits nothing when Cramorant holds no prey', () => {
  const battle = battleOf(pokemon(845, 'gulp-missile'), pokemon(143, 'thick-fat', ['tackle']));
  const snorlax = activeOn(battle, 1);
  const events = play(battle, 'splash', 'tackle');
  assert.equal(snorlax.hp, snorlax.stats.hp);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Gulp Missile keeps the prey when the attacker already fainted to the ally beside it', () => {
  const { battle, events } = spreadOnto('rough-skin', (doubles) => {
    const cramorant = fighterAt(doubles, { side: 0, slot: 1 });
    grant(cramorant, 'gulp-missile');
    cramorant.volatiles.gulp = 'arrokuda';
  });
  assert.equal(fighterAt(battle, { side: 1, slot: 0 }).hp, 0);
  assert.equal(fighterAt(battle, { side: 0, slot: 1 }).volatiles.gulp, 'arrokuda');
  assert.deepEqual(events.filter((event: any) => event.type === 'ability' && event.side === 0 && event.slot === 1), []);
});

test('Gastro Acid cannot suppress Gulp Missile', () => {
  const battle = battleOf(pokemon(845, 'gulp-missile', ['surf', 'splash']), pokemon(143, 'thick-fat', ['gastro-acid', 'splash']));
  play(battle, 'splash', 'gastro-acid');
  play(battle, 'surf');
  assert.ok(!activeOn(battle, 0).volatiles.gastroAcid);
  assert.equal(activeOn(battle, 0).form, 'cramorant-gulping');
});

test('Trace copies neither Gulp Missile, Hunger Switch nor Ice Face', () => {
  for (const [species, ability] of [[845, 'gulp-missile'], [877, 'hunger-switch'], [875, 'ice-face']] as const) {
    const battle = battleOf(pokemon(species, ability), pokemon(137, 'trace'));
    assert.equal(activeOn(battle, 1).ability, 'trace', ability);
  }
});

test('Hunger Switch flips Morpeko between Full Belly and Hangry Mode at the end of each turn', () => {
  const battle = battleOf(pokemon(877, 'hunger-switch'), pokemon(143, 'thick-fat'));
  const morpeko = activeOn(battle, 0);
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), ['formHangry']);
  assert.equal(morpeko.form, 'morpeko-hangry');
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), ['formFullBelly']);
  assert.equal(morpeko.form, null);
});

test('Hunger Switch does nothing for a Pokémon other than Morpeko', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), 'hunger-switch');
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});

test('Hunger Switch does nothing once Morpeko fainted earlier in the same end of turn', () => {
  const battle = battleOf(pokemon(877, 'hunger-switch'), pokemon(143, 'thick-fat'));
  const morpeko = activeOn(battle, 0);
  morpeko.hp = 1;
  morpeko.status = { kind: 'slp', turns: 3 };
  const dreamer = activeOn(battle, 1);
  grant(dreamer, 'bad-dreams');
  dreamer.boosts.spd = 6;
  const events = play(battle, 'splash');
  assert.equal(morpeko.hp, 0);
  assert.deepEqual(notesOn(events, 0), []);
  assert.equal(morpeko.form, null);
});

test('Steam Engine maxes out the Speed when a Water attack hits', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['water-gun']));
  grant(activeOn(battle, 0), 'steam-engine');
  play(battle, 'splash', 'water-gun');
  assert.equal(activeOn(battle, 0).boosts.spd, 6);
});

test('Punk Rock powers up the sound moves it uses and halves the ones that hit it, unless the attacker has Mold Breaker', () => {
  const plain = damageDealt('hyper-voice', 'run-away', 'run-away');
  const loud = damageDealt('hyper-voice', 'punk-rock', 'run-away');
  assert.ok(loud > plain * 1.2 && loud < plain * 1.4, `${loud} vs ${plain}`);
  const muffled = damageDealt('hyper-voice', 'run-away', 'punk-rock');
  assert.ok(muffled > plain * 0.4 && muffled < plain * 0.6, `${muffled} vs ${plain}`);
  assert.equal(damageDealt('hyper-voice', 'mold-breaker', 'punk-rock'), damageDealt('hyper-voice', 'mold-breaker', 'run-away'));
  assert.equal(damageDealt('tackle', 'punk-rock', 'punk-rock'), damageDealt('tackle', 'run-away', 'run-away'));
});

test('Sand Spit whips up a sandstorm when an attack hits it', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(battle, 0), 'sand-spit');
  const events = play(battle, 'splash', 'tackle');
  assert.equal(battle.field.weather, 'sand');
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Ice Scales halves special damage only, unless the attacker has Mold Breaker', () => {
  const plain = damageDealt('flamethrower', 'run-away', 'run-away');
  const scaled = damageDealt('flamethrower', 'run-away', 'ice-scales');
  assert.ok(scaled > plain * 0.4 && scaled < plain * 0.6, `${scaled} vs ${plain}`);
  assert.equal(damageDealt('tackle', 'run-away', 'ice-scales'), damageDealt('tackle', 'run-away', 'run-away'));
  assert.equal(damageDealt('flamethrower', 'mold-breaker', 'ice-scales'), damageDealt('flamethrower', 'mold-breaker', 'run-away'));
});

function eiscue(foeMoves: string[]): BattleState {
  return battleOf([pokemon(875, 'ice-face'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat', foeMoves));
}

test('Ice Face takes the first physical hit for Eiscue, and only the first', () => {
  const battle = eiscue(['tackle']);
  const penguin = activeOn(battle, 0);
  const events = play(battle, 'splash', 'tackle');
  assert.equal(penguin.hp, penguin.stats.hp);
  assert.deepEqual(notesOn(events, 0), ['iceFaceBroken']);
  assert.equal(penguin.form, 'eiscue-noice');
  play(battle, 'splash', 'tackle');
  assert.ok(penguin.hp < penguin.stats.hp);
});

test('Ice Face lets special hits through', () => {
  const battle = eiscue(['water-gun']);
  const penguin = activeOn(battle, 0);
  play(battle, 'splash', 'water-gun');
  assert.ok(penguin.hp < penguin.stats.hp);
  assert.equal(penguin.form, null);
});

test('Ice Face protects only Eiscue', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  const snorlax = activeOn(battle, 0);
  grant(snorlax, 'ice-face');
  play(battle, 'splash', 'tackle');
  assert.ok(snorlax.hp < snorlax.stats.hp);
});

test('Mold Breaker hits through Ice Face', () => {
  const battle = eiscue(['tackle']);
  grant(activeOn(battle, 1), 'mold-breaker');
  play(battle, 'splash', 'tackle');
  assert.ok(activeOn(battle, 0).hp < activeOn(battle, 0).stats.hp);
});

test('Gastro Acid cannot suppress Ice Face', () => {
  const battle = eiscue(['gastro-acid', 'tackle']);
  play(battle, 'splash', 'gastro-acid');
  assert.ok(!activeOn(battle, 0).volatiles.gastroAcid);
  play(battle, 'splash', 'tackle');
  assert.equal(activeOn(battle, 0).hp, activeOn(battle, 0).stats.hp);
});

test('a broken Ice Face stays broken after Eiscue switches out', () => {
  const battle = eiscue(['tackle', 'splash']);
  const penguin = activeOn(battle, 0);
  play(battle, 'splash', 'tackle');
  play(battle, { type: 'switch', to: 1 });
  play(battle, { type: 'switch', to: 0 });
  assert.equal(penguin.form, 'eiscue-noice');
});

test('hail says nothing about an Ice Face that is still whole', () => {
  const battle = eiscue(['hail']);
  const events = play(battle, 'splash', 'hail');
  assert.deepEqual(notesOn(events, 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});
