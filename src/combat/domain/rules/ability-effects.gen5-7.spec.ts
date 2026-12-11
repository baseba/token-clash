import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, submit } from '../battle.js';
import type { BattleFighter } from '../battle-types.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, moves: string[] = ['splash'], abilityChoice: string | null = null): any => ({
  id: `gen5-7-${entryCount++}`,
  finalID,
  baseID: finalID,
  rarity: 'rare',
  level: 50,
  ivs: PERFECT_IVS,
  abilityChoice,
  learned: moves,
  moveset: moves,
});

function battleOf(ours: any, theirs: any, random: () => number = () => 0.5): BattleState {
  return createBattle({ id: 'gen5-7', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
}

const activeOn = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });

function grant(fighter: BattleFighter, ability: string): void {
  fighter.ability = ability;
  fighter.baseAbility = ability;
}

function duelWith(ourAbility: string, ourMoves: string[], theirAbility: string, theirMoves: string[] = ['splash'], random?: () => number): BattleState {
  const battle = battleOf(pokemon(143, ourMoves), pokemon(143, theirMoves), random);
  grant(activeOn(battle, 0), ourAbility);
  grant(activeOn(battle, 1), theirAbility);
  return battle;
}

function use(battle: BattleState, side: number, key: string): Action {
  const moveIndex = activeOn(battle, side).moves.findIndex((known) => known.key === key);
  assert.ok(moveIndex >= 0, `side ${side} does not know ${key}`);
  return { type: 'move', move: moveIndex };
}

function play(battle: BattleState, ours: string, theirs = 'splash'): BattleEvent[] {
  submit(battle, 0, use(battle, 0, ours));
  return submit(battle, 1, use(battle, 1, theirs)) ?? [];
}

const eventsOn = (events: BattleEvent[], type: BattleEvent['type'], side: number): any[] => events.filter((event: any) => event.type === type && event.side === side);
const notesOn = (events: BattleEvent[], side: number) => eventsOn(events, 'ability', side).map((event) => event.note);
const firstMover = (events: BattleEvent[]) => events.find((event) => event.type === 'move')?.side;
const damageTo = (events: BattleEvent[], side: number) => eventsOn(events, 'damage', side).reduce((sum, event) => sum + event.amount, 0);
const effectivenessOn = (events: BattleEvent[], side: number) => eventsOn(events, 'damage', side).map((event) => event.eff);

function knockedOutByBadDreams(speciesId: number, ability: string): BattleEvent[] {
  const battle = battleOf(pokemon(speciesId), pokemon(491));
  const sleeper = activeOn(battle, 0);
  grant(sleeper, ability);
  sleeper.status = { kind: 'slp', turns: 3 };
  sleeper.hp = 1;
  const events = play(battle, 'splash');
  assert.equal(sleeper.hp, 0);
  return events;
}

test('Zen Mode turns Darmanitan into its Zen form once, while it stays at half HP or less', () => {
  const battle = battleOf(pokemon(555), pokemon(143));
  const darmanitan = activeOn(battle, 0);
  grant(darmanitan, 'zen-mode');
  darmanitan.hp = Math.floor(darmanitan.stats.hp / 2);
  assert.deepEqual(notesOn(play(battle, 'splash'), 0), ['formZen']);
  assert.equal(darmanitan.form, 'darmanitan-zen');
  const secondTurn = play(battle, 'splash');
  assert.deepEqual(notesOn(secondTurn, 0), []);
  assert.deepEqual(eventsOn(secondTurn, 'form', 0), []);
});

test('Zen Mode does nothing for a Pokémon other than Darmanitan', () => {
  const battle = duelWith('zen-mode', ['splash'], 'thick-fat');
  const snorlax = activeOn(battle, 0);
  snorlax.hp = 1;
  const events = play(battle, 'splash');
  assert.deepEqual(eventsOn(events, 'form', 0), []);
  assert.equal(snorlax.form, null);
});

for (const [speciesId, ability] of [
  [555, 'zen-mode'],
  [774, 'shields-down'],
] as const) {
  test(`${ability} leaves the form alone when Bad Dreams knocks the holder out at the end of the turn`, () => {
    const events = knockedOutByBadDreams(speciesId, ability);
    assert.deepEqual(notesOn(events, 0), []);
    assert.deepEqual(eventsOn(events, 'form', 0), []);
  });
}

test('Victory Star raises the accuracy of its moves', () => {
  const justMissing = () => 0.52;
  const starred = duelWith('victory-star', ['zap-cannon'], 'thick-fat', ['splash'], justMissing);
  assert.ok(damageTo(play(starred, 'zap-cannon'), 1) > 0);

  const plain = duelWith('thick-fat', ['zap-cannon'], 'thick-fat', ['splash'], justMissing);
  assert.equal(damageTo(play(plain, 'zap-cannon'), 1), 0);
});

for (const ability of ['turboblaze', 'teravolt']) {
  test(`${ability} breaks through a foe's absorbing ability`, () => {
    const breaking = duelWith(ability, ['thunderbolt'], 'volt-absorb');
    assert.ok(damageTo(play(breaking, 'thunderbolt'), 1) > 0);

    const absorbed = duelWith('thick-fat', ['thunderbolt'], 'volt-absorb');
    assert.equal(damageTo(play(absorbed, 'thunderbolt'), 1), 0);
  });
}

test('Aroma Veil blocks Disable from a foe, but not a major status', () => {
  const disabling = duelWith('aroma-veil', ['splash'], 'thick-fat', ['splash', 'disable']);
  play(disabling, 'splash');
  const events = play(disabling, 'splash', 'disable');
  assert.deepEqual(eventsOn(events, 'volatile', 0), []);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);

  const paralyzing = duelWith('aroma-veil', ['splash'], 'thick-fat', ['thunder-wave']);
  play(paralyzing, 'splash', 'thunder-wave');
  assert.equal(activeOn(paralyzing, 0).status?.kind, 'par');
});

test('Sweet Veil blocks sleep from a foe, but not paralysis', () => {
  const spored = duelWith('sweet-veil', ['splash'], 'thick-fat', ['spore']);
  const events = play(spored, 'splash', 'spore');
  assert.equal(activeOn(spored, 0).status, null);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);

  const paralyzed = duelWith('sweet-veil', ['splash'], 'thick-fat', ['thunder-wave']);
  play(paralyzed, 'splash', 'thunder-wave');
  assert.equal(activeOn(paralyzed, 0).status?.kind, 'par');
});

test('Flower Veil gives way to Mold Breaker', () => {
  const battle = battleOf(pokemon(1), pokemon(143, ['nuzzle']));
  grant(activeOn(battle, 0), 'flower-veil');
  grant(activeOn(battle, 1), 'mold-breaker');
  play(battle, 'splash', 'nuzzle');
  assert.equal(activeOn(battle, 0).status?.kind, 'par');
});

test('Fur Coat halves the damage of physical moves only, unless the attacker breaks it', () => {
  const tackleInto = (defender: string, attacker = 'thick-fat') => damageTo(play(duelWith(attacker, ['tackle'], defender), 'tackle'), 1);
  const swiftInto = (defender: string) => damageTo(play(duelWith('thick-fat', ['swift'], defender), 'swift'), 1);
  const [coated, bare] = [tackleInto('fur-coat'), tackleInto('thick-fat')];
  assert.ok(coated < bare * 0.6, `${coated} against ${bare}`);
  assert.equal(swiftInto('fur-coat'), swiftInto('thick-fat'));
  assert.equal(tackleInto('fur-coat', 'mold-breaker'), tackleInto('thick-fat', 'mold-breaker'));
});

test('Bulletproof stops ball and bomb moves and says so, but not other moves', () => {
  const bombed = duelWith('bulletproof', ['splash'], 'thick-fat', ['sludge-bomb']);
  const events = play(bombed, 'splash', 'sludge-bomb');
  assert.equal(damageTo(events, 0), 0);
  assert.equal(eventsOn(events, 'ability', 0).length, 1);
  assert.equal(eventsOn(events, 'immune', 0).length, 1);

  const tackled = duelWith('bulletproof', ['splash'], 'thick-fat', ['tackle']);
  const hit = play(tackled, 'splash', 'tackle');
  assert.ok(damageTo(hit, 0) > 0);
  assert.deepEqual(eventsOn(hit, 'ability', 0), []);

  const broken = duelWith('bulletproof', ['splash'], 'mold-breaker', ['sludge-bomb']);
  assert.ok(damageTo(play(broken, 'splash', 'sludge-bomb'), 0) > 0);
});

test('Competitive sharply raises Sp. Atk, and says so, when a foe lowers a stat', () => {
  const extracted = duelWith('competitive', ['splash'], 'thick-fat', ['spicy-extract']);
  const events = play(extracted, 'splash', 'spicy-extract');
  assert.equal(activeOn(extracted, 0).boosts.satk, 2);
  assert.ok(eventsOn(events, 'ability', 0).length > 0);
});

test('Competitive ignores a foe raising its stats and its own stat drops', () => {
  const swaggered = duelWith('competitive', ['splash'], 'thick-fat', ['swagger']);
  play(swaggered, 'splash', 'swagger');
  assert.equal(activeOn(swaggered, 0).boosts.satk, 0);

  const overheated = duelWith('competitive', ['overheat'], 'thick-fat');
  play(overheated, 'overheat');
  assert.equal(activeOn(overheated, 0).boosts.satk, -2);
});

test('Strong Jaw powers up biting moves', () => {
  const crunch = (ability: string) => damageTo(play(duelWith(ability, ['crunch'], 'thick-fat'), 'crunch'), 1);
  const [strong, plain] = [crunch('strong-jaw'), crunch('thick-fat')];
  assert.ok(strong > plain * 1.3, `${strong} against ${plain}`);
});

test('Mega Launcher powers up pulse moves', () => {
  const pulse = (ability: string) => damageTo(play(duelWith(ability, ['dragon-pulse'], 'thick-fat'), 'dragon-pulse'), 1);
  const [launched, plain] = [pulse('mega-launcher'), pulse('thick-fat')];
  assert.ok(launched > plain * 1.3, `${launched} against ${plain}`);
});

test('Tough Claws powers up contact moves only', () => {
  const damage = (ability: string, move: string) => damageTo(play(duelWith(ability, [move], 'thick-fat'), move), 1);
  const [clawed, plain] = [damage('tough-claws', 'tackle'), damage('thick-fat', 'tackle')];
  assert.ok(clawed > plain * 1.2, `${clawed} against ${plain}`);
  assert.equal(damage('tough-claws', 'swift'), damage('thick-fat', 'swift'));
});

for (const [ability, weak] of [
  ['refrigerate', 147],
  ['pixilate', 147],
  ['aerilate', 1],
] as const) {
  test(`${ability} turns Normal moves into a type that hits a weak foe super effectively`, () => {
    const battle = battleOf(pokemon(143, ['hyper-voice']), pokemon(weak));
    grant(activeOn(battle, 0), ability);
    assert.deepEqual(effectivenessOn(play(battle, 'hyper-voice'), 1), [2]);
  });
}

test('Stance Change turns Aegislash into its Blade form only once for back-to-back attacks', () => {
  const battle = battleOf(pokemon(681, ['iron-head']), pokemon(143));
  assert.deepEqual(notesOn(play(battle, 'iron-head'), 0), ['formBlade']);
  const secondAttack = play(battle, 'iron-head');
  assert.deepEqual(notesOn(secondAttack, 0), []);
  assert.deepEqual(eventsOn(secondAttack, 'form', 0), []);
});

test('Stance Change leaves another Pokémon in its own form when it attacks', () => {
  const battle = duelWith('stance-change', ['tackle'], 'thick-fat');
  play(battle, 'tackle');
  assert.equal(activeOn(battle, 0).form, null);
});

test('Stance Change cannot be suppressed by Gastro Acid nor copied by Trace', () => {
  const acid = battleOf(pokemon(681, ['iron-head', 'swords-dance']), pokemon(143, ['gastro-acid', 'splash']));
  play(acid, 'iron-head', 'gastro-acid');
  assert.deepEqual(notesOn(play(acid, 'swords-dance'), 0), ['formShield']);

  const traced = battleOf(pokemon(681), pokemon(282, ['splash'], 'trace'));
  assert.deepEqual(notesOn(traced.intro, 1), []);
  const copied = battleOf(pokemon(143), pokemon(282, ['splash'], 'trace'));
  assert.deepEqual(notesOn(copied.intro, 1), ['trace']);
});

test('Gale Wings gives Flying moves priority only at full HP', () => {
  const galeWings = (moves: string[]) => {
    const battle = battleOf(pokemon(143, moves), pokemon(135));
    grant(activeOn(battle, 0), 'gale-wings');
    return battle;
  };
  assert.equal(firstMover(play(galeWings(['wing-attack']), 'wing-attack')), 0);
  assert.equal(firstMover(play(galeWings(['tackle']), 'tackle')), 1);
  const hurt = galeWings(['wing-attack']);
  activeOn(hurt, 0).hp -= 1;
  assert.equal(firstMover(play(hurt, 'wing-attack')), 1);
});

test('Grass Pelt raises Defense against physical moves only on Grassy Terrain, unless the attacker breaks it', () => {
  const hitOn = (defender: string, move: string, terrain: string | null, attacker = 'thick-fat') => {
    const battle = duelWith(attacker, [move], defender);
    battle.field.terrain = terrain;
    battle.field.terrainTurns = terrain ? 5 : 0;
    return damageTo(play(battle, move), 1);
  };
  assert.ok(hitOn('grass-pelt', 'tackle', 'grassy') < hitOn('thick-fat', 'tackle', 'grassy') * 0.8);
  assert.equal(hitOn('grass-pelt', 'tackle', null), hitOn('thick-fat', 'tackle', null));
  assert.equal(hitOn('grass-pelt', 'swift', 'grassy'), hitOn('thick-fat', 'swift', 'grassy'));
  assert.equal(hitOn('grass-pelt', 'tackle', 'grassy', 'mold-breaker'), hitOn('thick-fat', 'tackle', 'grassy', 'mold-breaker'));
});

test('Parental Bond makes a single-hit attack strike twice', () => {
  const battle = duelWith('parental-bond', ['tackle'], 'thick-fat');
  assert.equal(eventsOn(play(battle, 'tackle'), 'damage', 1).length, 2);
});

for (const [ability, weather] of [
  ['primordial-sea', 'heavyrain'],
  ['desolate-land', 'harshsun'],
  ['delta-stream', 'winds'],
] as const) {
  test(`${ability} brings its own weather when it enters`, () => {
    const battle = battleOf([pokemon(143), pokemon(143)], pokemon(143));
    grant(battle.sides[0].team[1], ability);
    submit(battle, 0, { type: 'switch', to: 1 });
    submit(battle, 1, use(battle, 1, 'splash'));
    assert.equal(battle.field.weather, weather);
  });
}

test('Water Compaction sharply raises Defense when hit by a Water move only', () => {
  const soaked = duelWith('water-compaction', ['splash'], 'thick-fat', ['water-gun']);
  play(soaked, 'splash', 'water-gun');
  assert.equal(activeOn(soaked, 0).boosts.def, 2);

  const tackled = duelWith('water-compaction', ['splash'], 'thick-fat', ['tackle']);
  play(tackled, 'splash', 'tackle');
  assert.equal(activeOn(tackled, 0).boosts.def, 0);
});

test('Merciless always lands a critical hit on a poisoned target', () => {
  const rarelyCritical = () => 0.9;
  const poisoned = duelWith('merciless', ['tackle'], 'thick-fat', ['splash'], rarelyCritical);
  activeOn(poisoned, 1).status = { kind: 'psn', turns: 0 };
  assert.deepEqual(eventsOn(play(poisoned, 'tackle'), 'damage', 1).map((event) => event.crit), [true]);

  const healthy = duelWith('merciless', ['tackle'], 'thick-fat', ['splash'], rarelyCritical);
  assert.deepEqual(eventsOn(play(healthy, 'tackle'), 'damage', 1).map((event) => event.crit), [false]);
});

test('Shields Down leaves another Pokémon in its own form at low HP', () => {
  const battle = duelWith('shields-down', ['splash'], 'thick-fat');
  activeOn(battle, 0).hp = 1;
  const events = play(battle, 'splash');
  assert.deepEqual(eventsOn(events, 'form', 0), []);
  assert.equal(activeOn(battle, 0).form, null);
});
