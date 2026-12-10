import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFECT_IVS } from '../../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleState, createBattle, submit } from '../battle.js';
import { fighterAt } from '../engine/state.js';

let entryCount = 0;
const pokemon = (finalID: number, ability: string, moves: string[] = ['splash']): any => ({
  id: `gen3-5-${entryCount++}`,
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
  return createBattle({ id: 'gen3-5', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [ours].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });
}

const activeOn = (battle: BattleState, side: number) => fighterAt(battle, { side, slot: 0 });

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
const shareOf = (maximum: number, share: number) => Math.max(1, Math.floor(maximum * share));

test('Clear Body stops a foe from lowering its stats, unless the foe has Mold Breaker', () => {
  const guarded = battleOf(pokemon(127, 'hyper-cutter', ['icy-wind']), pokemon(376, 'clear-body'));
  play(guarded, 'icy-wind');
  assert.equal(activeOn(guarded, 1).boosts.spd, 0);

  const broken = battleOf(pokemon(127, 'mold-breaker', ['icy-wind']), pokemon(376, 'clear-body'));
  play(broken, 'icy-wind');
  assert.equal(activeOn(broken, 1).boosts.spd, -1);
});

test('an ability that blocks a status cures it, out loud, at the end of the turn if the Pokémon already had it', () => {
  const battle = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat'));
  const paralyzed = activeOn(battle, 0);
  paralyzed.status = { kind: 'par', turns: 0 };
  paralyzed.ability = 'limber';
  const events = play(battle, 'splash');
  assert.equal(paralyzed.status, null);
  assert.deepEqual(eventsOn(events, 'cure', 0).map((event) => event.status), ['par']);

  const other = battleOf(pokemon(143, 'thick-fat'), pokemon(143, 'thick-fat'));
  const burned = activeOn(other, 0);
  burned.status = { kind: 'brn', turns: 0 };
  burned.ability = 'limber';
  play(other, 'splash');
  assert.equal(burned.status?.kind, 'brn');
});

test('Sand Veil makes a foe miss more often in a sandstorm', () => {
  const missRoll = () => 0.9;
  const veiled = battleOf(pokemon(248, 'sand-stream', ['crunch']), pokemon(445, 'sand-veil'), missRoll);
  const events = play(veiled, 'crunch');
  assert.equal(eventsOn(events, 'miss', 0).length, 1);
  assert.equal(activeOn(veiled, 1).hp, activeOn(veiled, 1).stats.hp);

  const bare = battleOf(pokemon(248, 'sand-stream', ['crunch']), pokemon(445, 'rough-skin'), missRoll);
  play(bare, 'crunch');
  assert.ok(activeOn(bare, 1).hp < activeOn(bare, 1).stats.hp);

  const clear = battleOf(pokemon(143, 'thick-fat', ['crunch']), pokemon(445, 'sand-veil'), missRoll);
  play(clear, 'crunch');
  assert.ok(activeOn(clear, 1).hp < activeOn(clear, 1).stats.hp);
});

test('Natural Cure heals the status quietly when the Pokémon leaves the field', () => {
  const battle = battleOf([pokemon(113, 'natural-cure'), pokemon(143, 'thick-fat')], pokemon(143, 'thick-fat'));
  const chansey = activeOn(battle, 0);
  chansey.status = { kind: 'par', turns: 0 };
  const events = play(battle, { type: 'switch', to: 1 });
  assert.equal(chansey.status, null);
  assert.deepEqual(eventsOn(events, 'cure', 0), []);
});

test('Poison Heal turns poison damage into healing an eighth of the HP, and only for poison', () => {
  const hurt = battleOf(pokemon(143, 'thick-fat'), pokemon(286, 'poison-heal'));
  const breloom = activeOn(hurt, 1);
  breloom.status = { kind: 'psn', turns: 0 };
  breloom.hp = Math.floor(breloom.stats.hp / 2);
  const healed = play(hurt, 'splash');
  assert.equal(breloom.hp, Math.floor(breloom.stats.hp / 2) + shareOf(breloom.stats.hp, 1 / 8));
  assert.deepEqual(eventsOn(healed, 'hurt', 1), []);
  assert.equal(eventsOn(healed, 'ability', 1).length, 1);

  const full = battleOf(pokemon(143, 'thick-fat'), pokemon(286, 'poison-heal'));
  activeOn(full, 1).status = { kind: 'psn', turns: 0 };
  const untouched = play(full, 'splash');
  assert.equal(activeOn(full, 1).hp, activeOn(full, 1).stats.hp);
  assert.deepEqual(eventsOn(untouched, 'ability', 1), []);

  const burned = battleOf(pokemon(143, 'thick-fat'), pokemon(286, 'poison-heal'));
  activeOn(burned, 1).status = { kind: 'brn', turns: 0 };
  play(burned, 'splash');
  assert.ok(activeOn(burned, 1).hp < activeOn(burned, 1).stats.hp);
});

test('Hydration cures the status at the end of a rainy turn', () => {
  const battle = battleOf(pokemon(279, 'drizzle'), pokemon(134, 'hydration'));
  const vaporeon = activeOn(battle, 1);
  vaporeon.status = { kind: 'brn', turns: 0 };
  const events = play(battle, 'splash');
  assert.equal(vaporeon.status, null);
  assert.deepEqual(eventsOn(events, 'cure', 1).map((event) => event.status), ['brn']);
  assert.equal(eventsOn(events, 'ability', 1).length, 1);

  const dry = battleOf(pokemon(143, 'thick-fat'), pokemon(134, 'hydration'));
  activeOn(dry, 1).status = { kind: 'brn', turns: 0 };
  play(dry, 'splash');
  assert.equal(activeOn(dry, 1).status?.kind, 'brn');
});

for (const [speciesId, ability] of [
  [454, 'dry-skin'],
  [6, 'solar-power'],
] as const) {
  test(`${ability} loses an eighth of its HP at the end of each sunny turn, and nothing without sun`, () => {
    const battle = battleOf(pokemon(324, 'drought'), pokemon(speciesId, ability));
    const sunlit = activeOn(battle, 1);
    const events = play(battle, 'splash');
    assert.deepEqual(
      eventsOn(events, 'hurt', 1).map((event) => [event.cause, event.amount]),
      [['ability', shareOf(sunlit.stats.hp, 1 / 8)]],
    );
    assert.equal(eventsOn(events, 'ability', 1).length, 1);

    const shaded = battleOf(pokemon(143, 'thick-fat'), pokemon(speciesId, ability));
    assert.deepEqual(eventsOn(play(shaded, 'splash'), 'hurt', 1), []);
  });
}

test('Ice Body heals a sixteenth of its HP at the end of each turn of hail', () => {
  const battle = battleOf(pokemon(460, 'snow-warning'), pokemon(363, 'ice-body'));
  const spheal = activeOn(battle, 1);
  spheal.hp = 1;
  play(battle, 'splash');
  assert.equal(spheal.hp, 1 + shareOf(spheal.stats.hp, 1 / 16));

  const calm = battleOf(pokemon(143, 'thick-fat'), pokemon(363, 'ice-body'));
  activeOn(calm, 1).hp = 1;
  play(calm, 'splash');
  assert.equal(activeOn(calm, 1).hp, 1);
});

test('Moody still sharply raises a stat when every other stat is already at the minimum', () => {
  const battle = battleOf(pokemon(224, 'moody'), pokemon(143, 'thick-fat'));
  const octillery = activeOn(battle, 0);
  Object.assign(octillery.boosts, { atk: -6, def: -6, satk: -6, sdef: -6, spd: -6 });
  play(battle, 'splash');
  const stages = [octillery.boosts.atk, octillery.boosts.def, octillery.boosts.satk, octillery.boosts.sdef, octillery.boosts.spd];
  assert.deepEqual(stages.toSorted((first, second) => first - second), [-6, -6, -6, -6, -4]);
});

test('Zen Mode says so when Darmanitan goes back to its standard form above half HP', () => {
  const battle = battleOf(pokemon(555, 'zen-mode'), pokemon(143, 'thick-fat'));
  const darmanitan = activeOn(battle, 0);
  darmanitan.hp = Math.floor(darmanitan.stats.hp / 2);
  play(battle, 'splash');
  assert.equal(darmanitan.form, 'darmanitan-zen');
  darmanitan.hp = darmanitan.stats.hp;
  const events = play(battle, 'splash');
  assert.equal(darmanitan.form, null);
  assert.deepEqual(eventsOn(events, 'ability', 0).map((event) => event.note), ['formStandard']);
});

test('Forecast turns Castform into its sunny form in the sun and its snowy form in hail', () => {
  const sunny = battleOf(pokemon(351, 'forecast'), pokemon(324, 'drought'));
  assert.deepEqual([activeOn(sunny, 0).form, activeOn(sunny, 0).types], ['castform-sunny', ['fire']]);

  const snowy = battleOf(pokemon(351, 'forecast'), pokemon(460, 'snow-warning'));
  assert.deepEqual([activeOn(snowy, 0).form, activeOn(snowy, 0).types], ['castform-snowy', ['ice']]);
});

test('Flower Gift turns Cherrim into its sunshine form in the sun', () => {
  const battle = battleOf(pokemon(421, 'flower-gift'), pokemon(324, 'drought'));
  assert.equal(activeOn(battle, 0).form, 'cherrim-sunshine');
});
