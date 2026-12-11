import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, submit } from '../battle.js';
import type { BattleFighter } from '../battle-types.js';
import { fighterAt } from '../engine/state.js';

const EVEN_HP = { hp: 4, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 };
let entryCount = 0;
const pokemon = (finalID: number, ability: string | null, moves: string[] = ['splash']): any => ({
  id: `gen8-9-${entryCount++}`,
  finalID,
  baseID: finalID,
  rarity: 'rare',
  level: 50,
  ivs: PERFECT_IVS,
  abilityChoice: ability,
  learned: moves,
  moveset: moves,
});

function battleOf(ours: any, theirs: any, random: () => number = () => 0.5): BattleState {
  return createBattle({ id: 'gen8-9', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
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
const firstMover = (events: BattleEvent[]) => events.find((event) => event.type === 'move')?.side;
const shareOf = (maximum: number, share: number) => Math.max(1, Math.floor(maximum * share));

function cramorant(foeMoves: string[] = ['splash', 'tackle']): BattleState {
  return battleOf({ ...pokemon(845, 'gulp-missile', ['surf', 'splash']), evs: EVEN_HP }, pokemon(143, 'thick-fat', foeMoves));
}

test('Gulp Missile catches an Arrokuda with Surf above half HP and spits it to hurt and lower the Defense of the next attacker', () => {
  const battle = cramorant();
  const bird = activeOn(battle, 0);
  const snorlax = activeOn(battle, 1);
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), []);
  assert.equal(bird.form, null);
  assert.deepEqual(notesOn(play(battle, 'surf'), 0), ['gulpArrokuda']);
  assert.equal(bird.form, 'cramorant-gulping');
  const before = snorlax.hp;
  const events = play(battle, 'splash', 'tackle');
  assert.deepEqual(notesOn(events, 0), ['gulpSpit']);
  assert.equal(bird.form, null);
  assert.deepEqual(
    eventsOn(events, 'hurt', 1).map((event) => [event.cause, event.amount]),
    [['ability', shareOf(snorlax.stats.hp, 1 / 4)]],
  );
  assert.equal(snorlax.hp, before - shareOf(snorlax.stats.hp, 1 / 4));
  assert.equal(snorlax.boosts.def, -1);
  assert.equal(snorlax.status, null);
});

test('Gulp Missile catches a Pikachu with Surf at half HP or less and spits it to paralyze the next attacker', () => {
  const battle = cramorant();
  const bird = activeOn(battle, 0);
  bird.hp = bird.stats.hp / 2;
  assert.ok(Number.isInteger(bird.hp));
  assert.deepEqual(notesOn(play(battle, 'surf'), 0), ['gulpPikachu']);
  assert.equal(bird.form, 'cramorant-gorging');
  play(battle, 'splash', 'tackle');
  assert.equal(activeOn(battle, 1).status?.kind, 'par');
  assert.equal(activeOn(battle, 1).boosts.def, 0);
});

test('Gulp Missile catches nothing for a Pokémon other than Cramorant', () => {
  const battle = battleOf(pokemon(143, 'thick-fat', ['surf']), pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), 'gulp-missile');
  assert.deepEqual(notesOn(play(battle, 'surf'), 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});

test('Gulp Missile\'s spit knocks out an attacker at low HP', () => {
  const battle = battleOf({ ...pokemon(845, 'gulp-missile', ['surf', 'splash']), evs: EVEN_HP }, [pokemon(143, 'thick-fat', ['splash', 'tackle']), pokemon(143, 'thick-fat')]);
  play(battle, 'surf');
  const snorlax = activeOn(battle, 1);
  snorlax.hp = 1;
  play(battle, 'splash', 'tackle');
  assert.equal(snorlax.hp, 0);
});

test('Ice Face comes back for good when hail starts', () => {
  const battle = battleOf([pokemon(875, 'ice-face'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat', ['tackle', 'rain-dance', 'hail', 'splash']));
  const eiscue = activeOn(battle, 0);
  play(battle, 'splash', 'tackle');
  assert.equal(eiscue.form, 'eiscue-noice');
  assert.deepEqual(notesOn(play(battle, 'splash', 'rain-dance'), 0), []);
  assert.equal(eiscue.form, 'eiscue-noice');
  assert.deepEqual(notesOn(play(battle, 'splash', 'hail'), 0), ['iceFaceRestored']);
  assert.equal(eiscue.form, null);
  play(battle, { type: 'switch', to: 1 });
  play(battle, { type: 'switch', to: 0 });
  assert.equal(eiscue.form, null);
});

test('Quick Draw sometimes lets an attack go first within its priority', () => {
  const race = (roll: number, move: string) => {
    const battle = battleOf(pokemon(143, 'thick-fat', ['tackle', 'splash']), pokemon(291, 'speed-boost', ['tackle']), () => roll);
    grant(activeOn(battle, 0), 'quick-draw');
    const events = play(battle, move, 'tackle');
    return [firstMover(events), eventsOn(events, 'ability', 0).length];
  };
  assert.deepEqual(race(0.1, 'tackle'), [0, 1]);
  assert.deepEqual(race(0.3, 'tackle'), [1, 0]);
  assert.deepEqual(race(0.1, 'splash'), [1, 0]);
});

test('Wind Rider takes no damage from wind attacks and raises its Attack instead', () => {
  const battle = battleOf(pokemon(946, 'wind-rider'), pokemon(143, 'thick-fat', ['gust']));
  const bramblin = activeOn(battle, 0);
  const events = play(battle, 'splash', 'gust');
  assert.equal(bramblin.hp, bramblin.stats.hp);
  assert.equal(bramblin.boosts.atk, 1);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Guard Dog turns Intimidate, and only Intimidate, into an Attack boost', () => {
  const battle = battleOf(pokemon(130, 'intimidate'), pokemon(943, 'guard-dog'));
  assert.equal(activeOn(battle, 1).boosts.atk, 1);
  assert.ok(battle.intro.some((event: any) => event.type === 'ability' && event.side === 1));

  const growled = battleOf(pokemon(143, 'thick-fat', ['growl']), pokemon(943, 'guard-dog'));
  play(growled, 'growl');
  assert.equal(activeOn(growled, 1).boosts.atk, -1);
});

test('Wind Power charges the Pokémon when a wind move hits it, and only a wind move', () => {
  const tackled = battleOf(pokemon(940, 'wind-power'), pokemon(143, 'thick-fat', ['tackle']));
  play(tackled, 'splash', 'tackle');
  assert.ok(!activeOn(tackled, 0).volatiles.charge);

  const battle = battleOf(pokemon(940, 'wind-power'), pokemon(143, 'thick-fat', ['gust']));
  const events = play(battle, 'splash', 'gust');
  assert.ok(activeOn(battle, 0).volatiles.charge);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Zero to Hero turns Palafin into its Hero form for good once it comes back from the bench', () => {
  const battle = battleOf([pokemon(964, 'zero-to-hero'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  const palafin = activeOn(battle, 0);
  play(battle, { type: 'switch', to: 1 });
  assert.equal(palafin.form, null);
  assert.deepEqual(notesOn(play(battle, { type: 'switch', to: 0 }), 0), ['formHero']);
  assert.equal(palafin.form, 'palafin-hero');
  play(battle, { type: 'switch', to: 1 });
  assert.deepEqual(notesOn(play(battle, { type: 'switch', to: 0 }), 0), []);
  assert.equal(palafin.form, 'palafin-hero');
});

test('Tera Shell makes every hit not very effective while at full HP, but keeps immunities', () => {
  const full = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(full, 0), 'tera-shell');
  const shelled = play(full, 'splash', 'tackle');
  assert.deepEqual(eventsOn(shelled, 'damage', 0).map((event) => event.eff), [0.5]);
  assert.equal(eventsOn(shelled, 'ability', 0).length, 1);

  const hurt = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(hurt, 0), 'tera-shell');
  activeOn(hurt, 0).hp -= 1;
  assert.deepEqual(eventsOn(play(hurt, 'splash', 'tackle'), 'damage', 0).map((event) => event.eff), [1]);

  const ghost = battleOf(pokemon(94, 'cursed-body'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(ghost, 0), 'tera-shell');
  play(ghost, 'splash', 'tackle');
  assert.equal(activeOn(ghost, 0).hp, activeOn(ghost, 0).stats.hp);
});

test('Spicy Spray burns any Pokémon that hits it', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(battle, 0), 'spicy-spray');
  const events = play(battle, 'splash', 'tackle');
  assert.equal(activeOn(battle, 1).status?.kind, 'brn');
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Eelevate makes the Pokémon immune to Ground attacks, but not to other attacks or Ground status moves', () => {
  const grounded = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['earthquake', 'tackle', 'sand-attack']));
  const floating = activeOn(grounded, 0);
  grant(floating, 'eelevate');
  const immune = play(grounded, 'splash', 'earthquake');
  assert.equal(floating.hp, floating.stats.hp);
  assert.equal(eventsOn(immune, 'immune', 0).length, 1);
  assert.equal(eventsOn(immune, 'ability', 0).length, 1);
  play(grounded, 'splash', 'sand-attack');
  assert.equal(floating.boosts.acc, -1);
  play(grounded, 'splash', 'tackle');
  assert.ok(floating.hp < floating.stats.hp);
});

test('Levitate and Eelevate let Ground attacks hit once Smack Down or Gravity brings the Pokémon down', () => {
  for (const ability of ['levitate', 'eelevate']) {
    for (const grounding of ['smack-down', 'gravity']) {
      const battle = battleOf(pokemon(143, 'thick-fat', ['growl']), pokemon(143, 'thick-fat', [grounding, 'earthquake']));
      const floating = activeOn(battle, 0);
      grant(floating, ability);
      play(battle, 'growl', grounding);
      const hpBeforeEarthquake = floating.hp;
      const events = play(battle, 'growl', 'earthquake');
      assert.ok(floating.hp < hpBeforeEarthquake, `${ability} after ${grounding}`);
      assert.deepEqual(eventsOn(events, 'immune', 0), [], `${ability} after ${grounding}`);
    }
  }
});

test('Thousand Arrows hits a floating Levitate or Eelevate holder and brings it down', () => {
  for (const ability of ['levitate', 'eelevate']) {
    const battle = battleOf(pokemon(143, 'thick-fat', ['growl']), pokemon(143, 'thick-fat', ['thousand-arrows', 'earthquake']));
    const floating = activeOn(battle, 0);
    grant(floating, ability);
    const arrows = play(battle, 'growl', 'thousand-arrows');
    assert.ok(floating.hp < floating.stats.hp, ability);
    assert.deepEqual(eventsOn(arrows, 'immune', 0), [], ability);
    const hpBeforeEarthquake = floating.hp;
    play(battle, 'growl', 'earthquake');
    assert.ok(floating.hp < hpBeforeEarthquake, `${ability} after Thousand Arrows`);
  }
});

test('Eelevate raises the highest stat after a knockout', () => {
  const battle = battleOf(pokemon(291, 'speed-boost', ['tackle']), [pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')]);
  const attacker = activeOn(battle, 0);
  grant(attacker, 'eelevate');
  activeOn(battle, 1).hp = 1;
  play(battle, 'tackle');
  assert.deepEqual([attacker.boosts.spd, attacker.boosts.atk], [1, 0]);
});

test('Mimicry takes the type of each terrain, and only says so when the type changes', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['electric-terrain', 'grassy-terrain', 'misty-terrain', 'psychic-terrain']));
  const shifter = activeOn(battle, 0);
  grant(shifter, 'mimicry');
  for (const [terrain, type] of [['electric-terrain', 'electric'], ['grassy-terrain', 'grass'], ['misty-terrain', 'fairy'], ['psychic-terrain', 'psychic']]) {
    const events = play(battle, 'splash', terrain);
    assert.deepEqual(shifter.types, [type], terrain);
    assert.equal(eventsOn(events, 'ability', 0).length, 1, terrain);
  }

  const electric = battleOf(pokemon(26, 'static'), pokemon(143, 'thick-fat', ['electric-terrain']));
  grant(activeOn(electric, 0), 'mimicry');
  const unchanged = play(electric, 'splash', 'electric-terrain');
  assert.deepEqual(activeOn(electric, 0).types, ['electric']);
  assert.deepEqual(eventsOn(unchanged, 'ability', 0), []);
});

test('Mimicry goes back to the original type when the terrain ends', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['electric-terrain', 'splash']));
  const shifter = activeOn(battle, 0);
  grant(shifter, 'mimicry');
  play(battle, 'splash', 'electric-terrain');
  assert.deepEqual(shifter.types, ['electric']);
  let ending: BattleEvent[] = [];
  for (let turn = 0; turn < 8 && battle.field.terrain; turn++) ending = play(battle, 'splash');
  assert.equal(battle.field.terrain, null);
  assert.deepEqual(shifter.types, ['normal']);
  assert.equal(eventsOn(ending, 'ability', 0).length, 1);
});

test('Mimicry takes the terrain type when the Pokémon comes in', () => {
  const battle = battleOf([pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat', ['electric-terrain', 'splash']));
  grant(battle.sides[0].team[1], 'mimicry');
  play(battle, 'splash', 'electric-terrain');
  play(battle, { type: 'switch', to: 1 });
  assert.deepEqual(activeOn(battle, 0).types, ['electric']);
});
