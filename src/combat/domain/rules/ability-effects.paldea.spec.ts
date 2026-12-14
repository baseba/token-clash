import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, submit } from '../battle.js';
import type { BattleFighter } from '../battle-types.js';
import { fighterAt } from '../engine/state.js';

const INERT = 'pickup';
let entryCount = 0;
const pokemon = (finalID: number, ability: string | null, moves: string[] = ['splash']): any => ({
  id: `paldea-${entryCount++}`,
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
  return createBattle({ id: 'paldea', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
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
const damageTo = (events: BattleEvent[], side: number) => eventsOn(events, 'damage', side).reduce((total, event) => total + event.amount, 0);

interface Holder {
  finalID: number;
  ability: string;
}

const snorlaxWith = (ability: string): Holder => ({ finalID: 143, ability });

function strike(attacker: Holder, defender: Holder, move: string): number {
  const battle = battleOf(pokemon(attacker.finalID, null, [move]), pokemon(defender.finalID, null));
  grant(activeOn(battle, 0), attacker.ability);
  grant(activeOn(battle, 1), defender.ability);
  return damageTo(play(battle, move), 1);
}

function assertRatio(boosted: number, plain: number, ratio: number): void {
  assert.ok(Math.abs(boosted / plain - ratio) < 0.08, `${boosted} / ${plain} is not about ${ratio}`);
}

test('Anger Shell raises Attack, Sp. Atk and Speed and lowers both defenses when a hit drops it below half HP', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  const klawf = activeOn(battle, 0);
  grant(klawf, 'anger-shell');
  klawf.hp = Math.floor(klawf.stats.hp / 2) + 1;
  play(battle, 'splash', 'tackle');
  assert.ok(klawf.hp > 0);
  const { atk, satk, spd, def, sdef } = klawf.boosts;
  assert.deepEqual({ atk, satk, spd, def, sdef }, { atk: 1, satk: 1, spd: 1, def: -1, sdef: -1 });
});

test('Purifying Salt halves the damage of Ghost moves, and only of Ghost moves', () => {
  const salted = { finalID: 934, ability: 'purifying-salt' };
  const plain = { finalID: 934, ability: INERT };
  assertRatio(strike(snorlaxWith(INERT), salted, 'shadow-claw'), strike(snorlaxWith(INERT), plain, 'shadow-claw'), 0.5);
  assert.equal(strike(snorlaxWith(INERT), salted, 'tackle'), strike(snorlaxWith(INERT), plain, 'tackle'));
});

test('Well-Baked Body takes no damage from Fire moves and sharply raises its Defense instead', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['ember']));
  const dachsbun = activeOn(battle, 0);
  grant(dachsbun, 'well-baked-body');
  const events = play(battle, 'splash', 'ember');
  assert.equal(dachsbun.hp, dachsbun.stats.hp);
  assert.equal(dachsbun.boosts.def, 2);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Wind Rider is ignored by a Mold Breaker attacker', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['gust']));
  const bramblin = activeOn(battle, 0);
  grant(bramblin, 'wind-rider');
  grant(activeOn(battle, 1), 'mold-breaker');
  play(battle, 'splash', 'gust');
  assert.ok(bramblin.hp < bramblin.stats.hp);
  assert.equal(bramblin.boosts.atk, 0);
});

test('Guard Dog gets no Attack boost when Mist already stopped the Intimidate', () => {
  const battle = battleOf([pokemon(943, 'guard-dog', ['mist', 'splash'])], [pokemon(143, 'thick-fat'), pokemon(130, 'intimidate')]);
  const mabosstiff = activeOn(battle, 0);
  play(battle, 'mist');
  play(battle, 'splash', { type: 'switch', to: 1 });
  assert.equal(activeOn(battle, 1).speciesId, 130);
  assert.equal(mabosstiff.boosts.atk, 0);
});

test('Rocky Payload powers up Rock moves by half, and only Rock moves', () => {
  assertRatio(strike(snorlaxWith('rocky-payload'), snorlaxWith(INERT), 'rock-slide'), strike(snorlaxWith(INERT), snorlaxWith(INERT), 'rock-slide'), 1.5);
  assert.equal(strike(snorlaxWith('rocky-payload'), snorlaxWith(INERT), 'tackle'), strike(snorlaxWith(INERT), snorlaxWith(INERT), 'tackle'));
});

test('Wind Power does not charge a Pokémon the wind move knocked out', () => {
  const battle = battleOf([pokemon(940, 'wind-power'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat', ['gust']));
  const wattrel = activeOn(battle, 0);
  wattrel.hp = 1;
  const events = play(battle, 'splash', 'gust');
  assert.equal(wattrel.hp, 0);
  assert.ok(!wattrel.volatiles.charge);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Zero to Hero turns no Pokémon other than Palafin into the Hero form', () => {
  const battle = battleOf([pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  const snorlax = activeOn(battle, 0);
  grant(snorlax, 'zero-to-hero');
  play(battle, { type: 'switch', to: 1 });
  assert.deepEqual(notesOn(play(battle, { type: 'switch', to: 0 }), 0), []);
  assert.equal(snorlax.form, null);
});

test('Zero to Hero can be neither suppressed by Gastro Acid nor copied by Trace', () => {
  const battle = battleOf([pokemon(964, 'zero-to-hero'), pokemon(143, 'thick-fat')], [pokemon(143, 'thick-fat', ['gastro-acid'])]);
  const palafin = activeOn(battle, 0);
  play(battle, 'splash', 'gastro-acid');
  assert.ok(!palafin.volatiles.gastroAcid);

  const traced = battleOf(pokemon(964, 'zero-to-hero'), pokemon(282, 'trace'));
  assert.equal(activeOn(traced, 1).ability, 'trace');
});

test('Electromorphosis charges the Pokémon when an attack hits it, unless the hit knocked it out', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  const bellibolt = activeOn(battle, 0);
  grant(bellibolt, 'electromorphosis');
  const events = play(battle, 'splash', 'tackle');
  assert.ok(bellibolt.volatiles.charge);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);

  const fainted = battleOf([pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat', ['tackle']));
  const fallen = activeOn(fainted, 0);
  grant(fallen, 'electromorphosis');
  fallen.hp = 1;
  const knockedOut = play(fainted, 'splash', 'tackle');
  assert.equal(fallen.hp, 0);
  assert.ok(!fallen.volatiles.charge);
  assert.deepEqual(eventsOn(knockedOut, 'ability', 0), []);
});

test('Orichalcum Pulse powers up physical moves in the sun, and Hadron Engine special moves on Electric Terrain', () => {
  const sunny = battleOf(pokemon(1007, 'orichalcum-pulse', ['tackle', 'swift']), pokemon(143, 'thick-fat'));
  const koraidon = activeOn(sunny, 0);
  const physicalInSun = damageTo(play(sunny, 'tackle'), 1);
  const specialInSun = damageTo(play(sunny, 'swift'), 1);
  grant(koraidon, INERT);
  assertRatio(physicalInSun, damageTo(play(sunny, 'tackle'), 1), 4 / 3);
  assert.equal(specialInSun, damageTo(play(sunny, 'swift'), 1));

  const charged = battleOf(pokemon(1008, 'hadron-engine', ['tackle', 'swift']), pokemon(143, 'thick-fat'));
  const miraidon = activeOn(charged, 0);
  const specialOnTerrain = damageTo(play(charged, 'swift'), 1);
  const physicalOnTerrain = damageTo(play(charged, 'tackle'), 1);
  grant(miraidon, INERT);
  assertRatio(specialOnTerrain, damageTo(play(charged, 'swift'), 1), 4 / 3);
  assert.equal(physicalOnTerrain, damageTo(play(charged, 'tackle'), 1));
});

test('Orichalcum Pulse does not power up physical moves without the sun, nor Hadron Engine special moves without Electric Terrain', () => {
  const cloudy = battleOf(pokemon(1007, 'orichalcum-pulse', ['tackle', 'rain-dance']), pokemon(143, 'thick-fat'));
  const koraidon = activeOn(cloudy, 0);
  play(cloudy, 'rain-dance');
  const physicalInRain = damageTo(play(cloudy, 'tackle'), 1);
  grant(koraidon, INERT);
  assert.equal(physicalInRain, damageTo(play(cloudy, 'tackle'), 1));

  const grassy = battleOf(pokemon(1008, 'hadron-engine', ['swift', 'grassy-terrain']), pokemon(143, 'thick-fat'));
  const miraidon = activeOn(grassy, 0);
  play(grassy, 'grassy-terrain');
  const specialOnGrass = damageTo(play(grassy, 'swift'), 1);
  grant(miraidon, INERT);
  assert.equal(specialOnGrass, damageTo(play(grassy, 'swift'), 1));
});

test('Opportunist copies only the stat raises of a foe, and says so', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['shell-smash']));
  const espathra = activeOn(battle, 0);
  grant(espathra, 'opportunist');
  const events = play(battle, 'splash', 'shell-smash');
  const { atk, satk, spd, def, sdef } = espathra.boosts;
  assert.deepEqual({ atk, satk, spd, def, sdef }, { atk: 2, satk: 2, spd: 2, def: 0, sdef: 0 });
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
});

test('Opportunist copies nothing when the foe only lowered its stats', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['close-combat']));
  const espathra = activeOn(battle, 0);
  grant(espathra, 'opportunist');
  const events = play(battle, 'splash', 'close-combat');
  assert.equal(activeOn(battle, 1).boosts.def, -1);
  assert.equal(espathra.boosts.def, 0);
  assert.deepEqual(eventsOn(events, 'ability', 0), []);
});

test('Opportunist does not copy a raise from a Pokémon that copied it with Opportunist', () => {
  const battle = battleOf(pokemon(143, 'thick-fat', ['swords-dance', 'splash']), pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), 'opportunist');
  grant(activeOn(battle, 1), 'opportunist');
  play(battle, 'swords-dance');
  assert.equal(activeOn(battle, 0).boosts.atk, 2);
  assert.equal(activeOn(battle, 1).boosts.atk, 2);
});

test('Sharpness powers up slicing moves by half, and only slicing moves', () => {
  assertRatio(strike(snorlaxWith('sharpness'), snorlaxWith(INERT), 'slash'), strike(snorlaxWith(INERT), snorlaxWith(INERT), 'slash'), 1.5);
  assert.equal(strike(snorlaxWith('sharpness'), snorlaxWith(INERT), 'tackle'), strike(snorlaxWith(INERT), snorlaxWith(INERT), 'tackle'));
});

function overlordEntry(faintedAllies: number): BattleEvent[] {
  const bench = Array.from({ length: faintedAllies }, () => pokemon(143, 'thick-fat'));
  const battle = battleOf([pokemon(143, 'thick-fat'), ...bench, pokemon(983, 'supreme-overlord')], pokemon(143, 'thick-fat'));
  for (const ally of bench.map((_, index) => battle.sides[0].team[index + 1])) ally.hp = 0;
  return play(battle, { type: 'switch', to: faintedAllies + 1 });
}

test('Supreme Overlord announces itself on entry only when an ally has fainted', () => {
  assert.deepEqual(eventsOn(overlordEntry(0), 'ability', 0), []);
  assert.equal(eventsOn(overlordEntry(1), 'ability', 0).length, 1);
});

test('Supreme Overlord powers up moves by a tenth per fainted ally', () => {
  const damageWith = (faintedAllies: number, ability = 'supreme-overlord') => {
    const bench = Array.from({ length: faintedAllies }, () => pokemon(143, 'thick-fat'));
    const battle = battleOf([pokemon(983, 'defiant', ['tackle']), ...bench], pokemon(143, 'thick-fat'));
    for (const ally of battle.sides[0].team.slice(1)) ally.hp = 0;
    grant(activeOn(battle, 0), ability);
    return damageTo(play(battle, 'tackle'), 1);
  };
  const plain = damageWith(0, INERT);
  assert.equal(damageWith(0), plain);
  assertRatio(damageWith(2), plain, 1.2);
});

test('Toxic Debris scatters Toxic Spikes when a physical move hits it, and only a physical move', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle', 'swift']));
  grant(activeOn(battle, 0), 'toxic-debris');
  assert.deepEqual(eventsOn(play(battle, 'splash', 'swift'), 'ability', 0), []);
  assert.equal(battle.sides[1].toxicSpikes, 0);
  assert.equal(eventsOn(play(battle, 'splash', 'tackle'), 'ability', 0).length, 1);
  assert.equal(battle.sides[1].toxicSpikes, 1);
});

test('Toxic Debris says nothing once the attacker side already has two layers', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(battle, 0), 'toxic-debris');
  play(battle, 'splash', 'tackle');
  play(battle, 'splash', 'tackle');
  assert.equal(battle.sides[1].toxicSpikes, 2);
  assert.deepEqual(eventsOn(play(battle, 'splash', 'tackle'), 'ability', 0), []);
});

test('Earth Eater heals a quarter of its HP from Ground moves instead of taking damage', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['earthquake']));
  const orthworm = activeOn(battle, 0);
  grant(orthworm, 'earth-eater');
  orthworm.hp = 1;
  play(battle, 'splash', 'earthquake');
  assert.equal(orthworm.hp, 1 + Math.floor(orthworm.stats.hp / 4));
});

test('Mycelium Might makes status moves go last within their priority, and leaves attacks alone', () => {
  const race = (ability: string, move: string) => {
    const battle = battleOf(pokemon(135, 'volt-absorb', ['growl', 'tackle']), pokemon(143, 'thick-fat', ['growl']));
    grant(activeOn(battle, 0), ability);
    return play(battle, move, 'growl').find((event) => event.type === 'move')?.side;
  };
  assert.equal(race(INERT, 'growl'), 0);
  assert.equal(race('mycelium-might', 'growl'), 1);
  assert.equal(race('mycelium-might', 'tackle'), 0);
});

test('Mycelium Might does not make a slower Pokémon move first', () => {
  const battle = battleOf(pokemon(143, 'thick-fat', ['growl']), pokemon(135, 'volt-absorb', ['growl']));
  grant(activeOn(battle, 0), 'mycelium-might');
  assert.equal(play(battle, 'growl', 'growl').find((event) => event.type === 'move')?.side, 1);
});

test('Mind\'s Eye keeps its accuracy, hits Ghosts with Normal moves and ignores evasion', () => {
  const battle = battleOf(pokemon(143, 'thick-fat', ['tackle']), pokemon(94, 'cursed-body', ['sand-attack', 'splash']));
  const ursaluna = activeOn(battle, 0);
  grant(ursaluna, 'minds-eye');
  const gengar = activeOn(battle, 1);
  play(battle, 'tackle', 'sand-attack');
  assert.equal(ursaluna.boosts.acc, 0);
  assert.ok(gengar.hp < gengar.stats.hp);

  const evasive = battleOf(pokemon(143, 'thick-fat', ['tackle']), pokemon(143, 'thick-fat'));
  grant(activeOn(evasive, 0), 'minds-eye');
  activeOn(evasive, 1).boosts.eva = 6;
  assert.ok(damageTo(play(evasive, 'tackle'), 1) > 0);
});

test('Toxic Chain badly poisons the target three times in ten', () => {
  const chained = (roll: number) => {
    const battle = battleOf(pokemon(143, 'thick-fat', ['tackle']), pokemon(143, 'thick-fat'), () => roll);
    grant(activeOn(battle, 0), 'toxic-chain');
    play(battle, 'tackle');
    return activeOn(battle, 1).status?.kind ?? null;
  };
  assert.equal(chained(0.29), 'tox');
  assert.equal(chained(0.3), null);
});

test('Tera Shift turns Terapagos into its Terastal form for good on entry', () => {
  const battle = battleOf([pokemon(1024, 'tera-shift'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  const terapagos = activeOn(battle, 0);
  assert.deepEqual(battle.intro.filter((event: any) => event.type === 'ability' && event.side === 0).map((event: any) => event.note), ['formTerastal']);
  assert.equal(terapagos.form, 'terapagos-terastal');
  play(battle, { type: 'switch', to: 1 });
  assert.equal(terapagos.form, 'terapagos-terastal');
  assert.deepEqual(notesOn(play(battle, { type: 'switch', to: 0 }), 0), []);
  assert.equal(terapagos.form, 'terapagos-terastal');
});

test('Tera Shift terastallizes Terapagos into the type its nature gives Hidden Power, for good, keeping its Normal STAB', () => {
  const battle = battleOf([{ ...pokemon(1024, 'tera-shift', ['tackle']), nature: 'brave' }, pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  const terapagos = activeOn(battle, 0);
  assert.deepEqual(battle.intro.filter((event: any) => event.type === 'types' && event.side === 0).map((event: any) => event.types), [['fire']]);
  assert.deepEqual([terapagos.types, terapagos.teraType], [['fire'], 'fire']);
  play(battle, { type: 'switch', to: 1 });
  play(battle, { type: 'switch', to: 0 });
  assert.deepEqual(terapagos.types, ['fire']);
});

test('a Terastallized Pokémon keeps the STAB of the types it had, on top of its Tera type', () => {
  const damageOf = (nature: string, move: string) => {
    const battle = battleOf({ ...pokemon(1024, 'tera-shift', [move]), nature }, pokemon(143, 'thick-fat'));
    return damageTo(play(battle, move), 1);
  };
  assert.equal(damageOf('brave', 'tackle'), damageOf('lonely', 'tackle'), 'Normal STAB stays whatever the Tera type');
  assert.ok(damageOf('brave', 'ember') > damageOf('lonely', 'ember'), 'a Fire Tera type adds STAB to Fire moves');
});

test('Tera Shift changes no Pokémon other than Terapagos', () => {
  const battle = battleOf([pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  grant(battle.sides[0].team[1], 'tera-shift');
  assert.deepEqual(notesOn(play(battle, { type: 'switch', to: 1 }), 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});

test('Tera Shift can be neither suppressed by Gastro Acid nor copied by Trace', () => {
  const battle = battleOf(pokemon(1024, 'tera-shift'), pokemon(143, 'thick-fat', ['gastro-acid']));
  play(battle, 'splash', 'gastro-acid');
  assert.ok(!activeOn(battle, 0).volatiles.gastroAcid);

  const traced = battleOf(pokemon(1024, 'tera-shift'), pokemon(282, 'trace'));
  assert.equal(activeOn(traced, 1).ability, 'trace');
});

test('Tera Shell is ignored by a Mold Breaker attacker', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['tackle']));
  grant(activeOn(battle, 0), 'tera-shell');
  grant(activeOn(battle, 1), 'mold-breaker');
  assert.deepEqual(eventsOn(play(battle, 'splash', 'tackle'), 'damage', 0).map((event) => event.eff), [1]);
});

test('Poison Puppeteer confuses the target it poisons, but not one it paralyzes', () => {
  const battle = battleOf(pokemon(143, 'thick-fat', ['toxic', 'thunder-wave']), pokemon(143, 'thick-fat'));
  grant(activeOn(battle, 0), 'poison-puppeteer');
  play(battle, 'toxic');
  assert.ok(activeOn(battle, 1).volatiles.confusion);

  const paralyzed = battleOf(pokemon(143, 'thick-fat', ['thunder-wave']), pokemon(143, 'thick-fat'));
  grant(activeOn(paralyzed, 0), 'poison-puppeteer');
  play(paralyzed, 'thunder-wave');
  assert.equal(activeOn(paralyzed, 1).status?.kind, 'par');
  assert.ok(!activeOn(paralyzed, 1).volatiles.confusion);
});

test('Poison Puppeteer cannot be copied by Trace', () => {
  const traced = battleOf(pokemon(1025, 'poison-puppeteer'), pokemon(282, 'trace'));
  assert.equal(activeOn(traced, 1).ability, 'trace');
});

test('Dragonize turns Normal moves into Dragon moves', () => {
  assert.equal(strike(snorlaxWith('dragonize'), { finalID: 36, ability: INERT }, 'tackle'), 0);
});

test('Mega Sol powers up Fire moves as if the sun were out', () => {
  assertRatio(strike(snorlaxWith('mega-sol'), snorlaxWith(INERT), 'ember'), strike(snorlaxWith(INERT), snorlaxWith(INERT), 'ember'), 1.5);
});

test('Eelevate is ignored by a Mold Breaker attacker, which can also hit it with Ground moves', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat', ['earthquake']));
  const floating = activeOn(battle, 0);
  grant(floating, 'eelevate');
  grant(activeOn(battle, 1), 'mold-breaker');
  play(battle, 'splash', 'earthquake');
  assert.ok(floating.hp < floating.stats.hp);
});

test('Eelevate keeps its holder off the ground, safe from Spikes', () => {
  const battle = battleOf([pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat', ['spikes', 'splash']));
  const floating = battle.sides[0].team[1];
  grant(floating, 'eelevate');
  play(battle, 'splash', 'spikes');
  play(battle, { type: 'switch', to: 1 });
  assert.equal(floating.hp, floating.stats.hp);
});

test('Fire Mane powers up Fire moves by half', () => {
  assertRatio(strike(snorlaxWith('fire-mane'), snorlaxWith(INERT), 'ember'), strike(snorlaxWith(INERT), snorlaxWith(INERT), 'ember'), 1.5);
});

test('Aura Guard halves the damage of contact moves, unless the attacker has Mold Breaker', () => {
  const plain = strike(snorlaxWith(INERT), snorlaxWith(INERT), 'tackle');
  assertRatio(strike(snorlaxWith(INERT), snorlaxWith('aura-guard'), 'tackle'), plain, 0.5);
  assert.equal(strike(snorlaxWith('mold-breaker'), snorlaxWith('aura-guard'), 'tackle'), plain);
  assert.equal(strike(snorlaxWith(INERT), snorlaxWith('aura-guard'), 'swift'), strike(snorlaxWith(INERT), snorlaxWith(INERT), 'swift'));
});

const WEATHER_AND_TERRAIN = ['sunny-day', 'electric-terrain', 'rain-dance', 'splash'];

function paradoxBattle(finalID: number, ability: string, moves: string[] = [], foeMoves = WEATHER_AND_TERRAIN): BattleState {
  const battle = battleOf(pokemon(finalID, null, [...moves, 'splash']), pokemon(143, 'thick-fat', foeMoves));
  grant(activeOn(battle, 0), ability);
  return battle;
}

const firstMover = (events: BattleEvent[]) => events.find((event) => event.type === 'move')?.side;

test('Protosynthesis names the highest stat when the sun comes out, and only once while it lasts', () => {
  const battle = paradoxBattle(68, 'protosynthesis');
  assert.deepEqual(eventsOn(play(battle, 'splash', 'sunny-day'), 'ability', 0).map((event) => [event.note, event.stat]), [['paradox', 'atk']]);
  assert.deepEqual(eventsOn(play(battle, 'splash', 'electric-terrain'), 'ability', 0), []);
});

test('Protosynthesis powers up the moves that use the highest stat, and no others', () => {
  const sunlit = (finalID: number, ability: string, move: string) => {
    const battle = paradoxBattle(finalID, ability, [move]);
    play(battle, 'splash', 'sunny-day');
    return damageTo(play(battle, move), 1);
  };
  assert.ok(sunlit(68, 'protosynthesis', 'body-slam') > sunlit(68, INERT, 'body-slam'));
  assert.equal(sunlit(68, 'protosynthesis', 'hyper-voice'), sunlit(68, INERT, 'hyper-voice'));
  assert.ok(sunlit(94, 'protosynthesis', 'hyper-voice') > sunlit(94, INERT, 'hyper-voice'));
  assert.equal(sunlit(94, 'protosynthesis', 'body-slam'), sunlit(94, INERT, 'body-slam'));
});

test('Protosynthesis softens the hits aimed at the highest defense, and no others', () => {
  const taken = (finalID: number, ability: string, move: string) => {
    const battle = paradoxBattle(finalID, ability, [], ['sunny-day', 'body-slam', 'hyper-voice', 'splash']);
    play(battle, 'splash', 'sunny-day');
    return damageTo(play(battle, 'splash', move), 0);
  };
  assert.ok(taken(91, 'protosynthesis', 'body-slam') < taken(91, INERT, 'body-slam'));
  assert.equal(taken(91, 'protosynthesis', 'hyper-voice'), taken(91, INERT, 'hyper-voice'));
  assert.ok(taken(226, 'protosynthesis', 'hyper-voice') < taken(226, INERT, 'hyper-voice'));
  assert.equal(taken(226, 'protosynthesis', 'body-slam'), taken(226, INERT, 'body-slam'));
});

test('Protosynthesis speeds up a Pokémon whose highest stat is Speed, and only that one', () => {
  const race = (finalID: number, ability: string) => {
    const battle = paradoxBattle(finalID, ability);
    play(battle, 'splash', 'sunny-day');
    activeOn(battle, 1).stats.spd = Math.floor(activeOn(battle, 0).stats.spd * 1.25);
    return firstMover(play(battle, 'splash'));
  };
  assert.equal(race(135, 'protosynthesis'), 0);
  assert.equal(race(135, INERT), 1);
  assert.equal(race(68, 'protosynthesis'), 1);
});

test('Protosynthesis stops when the sun gives way to rain, and names its stat again when the sun returns', () => {
  const battle = paradoxBattle(68, 'protosynthesis', ['body-slam']);
  play(battle, 'splash', 'sunny-day');
  play(battle, 'splash', 'rain-dance');
  const plain = paradoxBattle(68, INERT, ['body-slam']);
  play(plain, 'splash', 'rain-dance');
  assert.equal(damageTo(play(battle, 'body-slam'), 1), damageTo(play(plain, 'body-slam'), 1));
  assert.deepEqual(notesOn(play(battle, 'splash', 'sunny-day'), 0), ['paradox']);
});

test('Quark Drive powers up the highest stat on Electric Terrain, and not in the sun', () => {
  const charged = paradoxBattle(68, 'quark-drive', ['body-slam']);
  assert.deepEqual(notesOn(play(charged, 'splash', 'electric-terrain'), 0), ['paradox']);
  const plain = paradoxBattle(68, INERT, ['body-slam']);
  play(plain, 'splash', 'electric-terrain');
  assert.ok(damageTo(play(charged, 'body-slam'), 1) > damageTo(play(plain, 'body-slam'), 1));

  const sunny = paradoxBattle(68, 'quark-drive');
  assert.deepEqual(notesOn(play(sunny, 'splash', 'sunny-day'), 0), []);
});

test('Trace copies neither Protosynthesis nor Quark Drive', () => {
  assert.equal(activeOn(battleOf(pokemon(984, 'protosynthesis'), pokemon(282, 'trace')), 1).ability, 'trace');
  assert.equal(activeOn(battleOf(pokemon(990, 'quark-drive'), pokemon(282, 'trace')), 1).ability, 'trace');
});
