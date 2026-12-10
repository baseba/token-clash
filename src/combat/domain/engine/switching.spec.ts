import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from '../battle-types.js';
import { type Action, createBattle, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';
import { fighterAt } from './state.js';
import { doSwitch, dragOut } from './switching.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const entry = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

test('a fighter that leaves the field forgets the move it chose this turn', () => {
  const battle = createBattle({
    id: 'switching',
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'A', entries: [entry('lead', 25, ['tackle']), entry('bench', 4, ['tackle'])] },
      { trainerId: 'b', name: 'B', entries: [entry('rival', 143, ['tackle'])] },
    ],
  });
  const at = { side: 0, slot: 0 };
  const lead = fighterAt(battle, at);
  battle.chosen.set(lead, lead.moves[0]);
  doSwitch(battle, at, 1);
  assert.ok(!battle.chosen.has(lead));
});

const duel = (mine: any[], theirs: any[], random: () => number = rng(1)) => createBattle({ id: 'switching', random, sides: [{ trainerId: 'a', name: 'A', entries: mine }, { trainerId: 'b', name: 'B', entries: theirs }] });
const moveIndex = (battle: BattleState, sideIndex: number, key: string) => {
  const index = fighterAt(battle, { side: sideIndex, slot: 0 }).moves.findIndex((move) => move.key === key);
  assert.notEqual(index, -1, key);
  return index;
};
const action = (battle: BattleState, sideIndex: number, choice: string | number): Action => (typeof choice === 'number' ? { type: 'switch', to: choice } : { type: 'move', move: moveIndex(battle, sideIndex, choice) });
const playTurn = (battle: BattleState, mine: string | number, theirs: string | number): BattleEvent[] => {
  const first = action(battle, 0, mine);
  const second = action(battle, 1, theirs);
  submit(battle, 0, first);
  return submit(battle, 1, second) ?? [];
};
const hurtBy = (events: BattleEvent[], cause: string) => events.flatMap((event) => (event.type === 'hurt' && event.cause === cause ? [event.amount] : []));
const rainStarted = (events: BattleEvent[]) => events.some((event) => event.type === 'weather' && event.weather === 'rain');

test('Spikes hurt a grounded fighter coming in by an eighth, a sixth or a quarter of its HP, by layers', () => {
  for (const [layers, share] of [[1, 8], [2, 6], [3, 4]]) {
    const battle = duel([entry('lead', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
    battle.sides[0].hazards.spikes = layers;
    const bench = battle.sides[0].team[1];
    assert.deepEqual(hurtBy(playTurn(battle, 1, 'splash'), 'spikes'), [Math.floor(bench.stats.hp / share)], `${layers} layers`);
  }
});

test('a grounded Poison type coming in absorbs the Toxic Spikes on its side', () => {
  const battle = duel([entry('lead', 143, ['splash']), entry('muk', 89, ['splash'])], [entry('rival', 143, ['splash'])]);
  battle.sides[0].toxicSpikes = 2;
  const events = playTurn(battle, 1, 'splash');
  assert.equal(battle.sides[0].toxicSpikes, 0);
  assert.ok(events.some((event) => event.type === 'hazardEnd' && event.side === 0));
});

const sacrificeFor = (move: string, wounds: { hp?: number; status?: boolean }) => {
  const battle = duel([entry('wisher', 143, [move]), entry('bench', 143, ['tackle', 'splash'])], [entry('rival', 143, ['splash'])]);
  const bench = battle.sides[0].team[1];
  if (wounds.hp) bench.hp = wounds.hp;
  if (wounds.status) bench.status = { kind: 'psn', turns: 0 };
  bench.pp = { tackle: 1, splash: 0 };
  playTurn(battle, move, 'splash');
  submit(battle, 0, { type: 'switch', to: 1 });
  return bench;
};

test('Lunar Dance restores the HP, status and PP of the fighter that replaces its user', () => {
  const bench = sacrificeFor('lunar-dance', { hp: 10, status: true });
  assert.equal(bench.hp, bench.stats.hp);
  assert.equal(bench.status, null);
  assert.deepEqual(bench.pp, Object.fromEntries(bench.moves.map((move) => [move.key, move.pp])));
});

test('Healing Wish heals the fighter that replaces its user but leaves its PP alone', () => {
  const bench = sacrificeFor('healing-wish', { hp: 10 });
  assert.equal(bench.hp, bench.stats.hp);
  assert.deepEqual(bench.pp, { tackle: 1, splash: 0 });
});

test('a healing sacrifice still cures a replacement that only carries a status', () => {
  const bench = sacrificeFor('healing-wish', { status: true });
  assert.equal(bench.status, null);
});

test('a primal weather ends when the fighter that set it leaves the field or faints', () => {
  const leaving = duel([entry('setter', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  Object.assign(leaving.field, { weather: 'heavyrain', weatherTurns: Infinity, weatherSetter: leaving.sides[0].team[0] });
  assert.ok(playTurn(leaving, 1, 'splash').some((event) => event.type === 'weatherEnd' && event.weather === 'heavyrain'));
  assert.equal(leaving.field.weather, null);
  const fainting = duel([entry('setter', 143, ['explosion']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  Object.assign(fainting.field, { weather: 'harshsun', weatherTurns: Infinity, weatherSetter: fainting.sides[0].team[0] });
  playTurn(fainting, 'explosion', 'splash');
  assert.equal(fainting.field.weather, null);
});

test('when a Neutralizing Gas user leaves the field by any route, the abilities it held back start', () => {
  const gassed = () => {
    const battle = duel([entry('gas', 143, ['splash', 'u-turn']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash', 'roar'])]);
    battle.sides[0].team[0].ability = 'neutralizing-gas';
    battle.sides[1].team[0].ability = 'drizzle';
    return battle;
  };
  assert.ok(rainStarted(playTurn(gassed(), 1, 'splash')), 'switching out');
  assert.ok(rainStarted(playTurn(gassed(), 'u-turn', 'splash')), 'U-turn');
  assert.ok(rainStarted(playTurn(gassed(), 'splash', 'roar')), 'Roar');
});

test('a fighter that Emergency Exit was about to pull out but that fainted to the next hit is replaced, not switched out', () => {
  const steady = () => 0.5;
  const sizing = duel([entry('hitter', 143, ['double-hit'])], [entry('golisopod', 768, ['splash'])], steady);
  Object.assign(sizing.sides[1].team[0], { hp: 10_000, stats: { ...sizing.sides[1].team[0].stats, hp: 10_000 } });
  const [perHit] = playTurn(sizing, 'double-hit', 'splash').flatMap((event) => (event.type === 'damage' && event.side === 1 ? [event.amount] : []));
  const battle = duel([entry('hitter', 143, ['double-hit'])], [entry('golisopod', 768, ['splash']), entry('bench', 143, ['splash'])], steady);
  const golisopod = battle.sides[1].team[0];
  Object.assign(golisopod, { hp: perHit + 1, stats: { ...golisopod.stats, hp: perHit * 2 } });
  const events = playTurn(battle, 'double-hit', 'splash');
  assert.equal(golisopod.ability, 'emergency-exit');
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 1));
  assert.equal(golisopod.hp, 0);
  assert.ok(!events.some((event) => event.type === 'switchOut'));
  assert.equal(battle.phase, 'replace');
  assert.equal(battle.sides[1].slots[0].mustSwitch, true);
});

test('only a fighter on the field can be dragged out', () => {
  const battle = duel([entry('lead', 143, ['splash']), entry('bench', 143, ['splash'])], [entry('rival', 143, ['splash'])]);
  assert.equal(dragOut(battle, battle.sides[0].team[1]), false);
  assert.equal(battle.sides[0].slots[0].fighter, 0);
});
