import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.js';
import { rng } from '../../shared/domain/random.js';
import { activeOf } from './engine/state.js';
import { chooseAction, chooseOrder } from './ai.js';

const mon = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 }, learned: moves, moveset: moves });

interface Setup {
  lead: [number, string[]];
  bench: [number, string[]][];
  foe: [number, string[]];
  foeAbility?: string;
  leadAbility?: string;
  foeHealth?: number;
  leadHealth?: number;
}

function battleOf({ lead, bench, foe, foeAbility, leadAbility, foeHealth, leadHealth }: Setup) {
  const mine = [mon('lead', ...lead), ...bench.map(([species, moves], index) => mon(`bench${index}`, species, moves))];
  const battle = createBattle({ id: 'switching', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: mine }, { trainerId: 'ai:b', name: 'B', entries: [mon('foe', ...foe)] }] });
  const [me, rival] = [activeOf(battle, 0), activeOf(battle, 1)];
  for (const move of foe[1]) rival.revealedMoves.add(move);
  if (foeAbility) {
    rival.ability = foeAbility;
    rival.revealedAbilities.add(foeAbility);
  }
  if (leadAbility) me.ability = leadAbility;
  if (foeHealth !== undefined) rival.hp = foeHealth;
  if (leadHealth !== undefined) me.hp = leadHealth;
  return battle;
}

const STAY = { type: 'move', move: 0 };
const SWITCH = { type: 'switch', to: 1 };
const hardChoice = (setup: Setup, random = () => 0.99) => chooseAction(battleOf(setup), 0, 'hard', random);

test('the hard AI stays in when it knocks the foe out exactly, even if the foe would strike first and knock it out', () => {
  assert.deepEqual(hardChoice({ lead: [143, ['dragon-rage']], bench: [[9, ['surf']]], foe: [6, ['dragon-rage']], foeHealth: 40, leadHealth: 40 }), STAY);
});

test("the hard AI switches out when the foe's ability absorbs its only attack, however low the foe is", () => {
  assert.deepEqual(hardChoice({ lead: [51, ['earthquake']], bench: [[135, ['thunderbolt']]], foe: [110, ['dragon-rage']], foeAbility: 'levitate', foeHealth: 30, leadHealth: 40 }), SWITCH);
});

test('the hard AI switches out of a faster foe that knocks it out exactly, but not out of one as fast as it', () => {
  assert.deepEqual(hardChoice({ lead: [143, ['tackle']], bench: [[9, ['surf']]], foe: [6, ['dragon-rage']], leadHealth: 40 }), SWITCH);
  assert.deepEqual(hardChoice({ lead: [143, ['tackle']], bench: [[9, ['surf']]], foe: [143, ['dragon-rage']], leadHealth: 40 }), STAY);
});

test('the hard AI does not flee an attack its own ability absorbs', () => {
  assert.deepEqual(hardChoice({ lead: [94, ['tackle']], bench: [[9, ['surf']]], foe: [51, ['earthquake']], leadAbility: 'levitate', leadHealth: 40 }), STAY);
});

test('a move that scores exactly the base is not a reason for the hard AI to switch out', () => {
  let calls = 0;
  const scoresThenSwitchRoll = () => (calls++ < 2 ? 0 : 0.99);
  const battle = battleOf({ lead: [143, ['reflect', 'tackle']], bench: [[9, ['surf']]], foe: [94, ['lick']] });
  activeOf(battle, 0).volatiles.acted = true;
  assert.deepEqual(chooseAction(battle, 0, 'hard', scoresThenSwitchRoll), STAY);
});

test("the hard AI weighs the foe's ability on both sides of a switch", () => {
  assert.deepEqual(hardChoice({ lead: [51, ['earthquake']], bench: [[51, ['earthquake']]], foe: [110, ['sludge-bomb']], foeAbility: 'levitate' }), STAY, 'the bench is just as stuck');
  assert.deepEqual(hardChoice({ lead: [51, ['earthquake']], bench: [[51, ['rock-slide']]], foe: [110, ['sludge-bomb']], foeAbility: 'levitate', foeHealth: 30 }), SWITCH, 'the bench gets through');
});

test('the hard AI switches only to a fighter more than a margin better than the one out', () => {
  const choiceWithBenchAt = (benchHealth: number) => {
    const battle = battleOf({ lead: [143, ['dragon-rage']], bench: [[130, ['waterfall']]], foe: [135, ['thunderbolt']], foeHealth: 50 });
    const [snorlax, gyarados] = battle.sides[0].team;
    snorlax.stats.hp = 10;
    snorlax.hp = 4;
    gyarados.stats.hp = 100;
    gyarados.hp = benchHealth;
    return chooseAction(battle, 0, 'hard', () => 0.99);
  };
  assert.deepEqual(choiceWithBenchAt(90), STAY);
  assert.deepEqual(choiceWithBenchAt(91), SWITCH);
});

function replacing(setup: Setup) {
  const battle = battleOf(setup);
  activeOf(battle, 0).hp = 0;
  battle.phase = 'replace';
  battle.sides[0].slots[0].mustSwitch = true;
  return chooseAction(battle, 0, 'hard', () => 0);
}

test('the hard AI sends in a faster fighter that knocks the foe out exactly', () => {
  assert.deepEqual(replacing({ lead: [143, ['tackle']], bench: [[9, ['surf']], [135, ['dragon-rage']]], foe: [6, ['flamethrower']], foeHealth: 40 }), { type: 'switch', to: 2 });
});

test("the hard AI does not count on a revenge knock out that the foe's ability absorbs", () => {
  assert.deepEqual(replacing({ lead: [143, ['tackle']], bench: [[143, ['tackle']], [51, ['earthquake']]], foe: [110, ['sludge-bomb']], foeAbility: 'levitate', foeHealth: 30 }), { type: 'switch', to: 1 });
});

test("the hard AI picks its replacement knowing the foe's ability", () => {
  assert.deepEqual(replacing({ lead: [143, ['tackle']], bench: [[143, ['tackle']], [51, ['earthquake']]], foe: [110, ['sludge-bomb']], foeAbility: 'levitate' }), { type: 'switch', to: 1 });
});

test('a very hard AI behind on its last Pokémon takes a draw with Explosion over playing on', () => {
  const battle = createBattle({ id: 'draw', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: [mon('golem', 76, ['explosion', 'tackle'])] }, { trainerId: 'ai:b', name: 'B', entries: [mon('snorlax', 143, ['splash'])] }] });
  const [golem, snorlax] = [activeOf(battle, 0), activeOf(battle, 1)];
  snorlax.revealedMoves.add('splash');
  golem.hp = Math.floor(golem.stats.hp * 0.3);
  snorlax.hp = Math.floor(snorlax.stats.hp * 0.6);
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', rng(1)), { type: 'move', move: 0 });
});

test('when the search sees no difference, the very hard AI keeps the move it scores best, a move without PP left out', () => {
  const battle = createBattle({ id: 'tie', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: [mon('snorlax', 143, ['self-destruct', 'giga-impact', 'strength'])] }, { trainerId: 'ai:b', name: 'B', entries: [mon('steelix', 208, ['splash'])] }] });
  const [snorlax, steelix] = [activeOf(battle, 0), activeOf(battle, 1)];
  snorlax.pp['self-destruct'] = 0;
  steelix.revealedMoves.add('splash');
  steelix.volatiles.substitute = 9999;
  assert.deepEqual(chooseAction(battle, 0, 'veryhard', rng(1)), { type: 'move', move: 2 });
});

test('in a one-slot battle, from medium up, the order is the knock out the AI would choose on its own', () => {
  for (const level of ['mid', 'hard', 'veryhard'] as const) {
    const battle = createBattle({ id: 'one', random: rng(1), sides: [{ trainerId: 'ai:a', name: 'A', entries: [mon('machamp', 68, ['cross-chop', 'bulk-up', 'leer'])] }, { trainerId: 'ai:b', name: 'B', entries: [mon('snorlax', 143, ['body-slam'])] }] });
    activeOf(battle, 1).hp = 20;
    assert.deepEqual(chooseOrder(battle, 0, level, rng(1)), [{ type: 'move', move: 0 }], level);
  }
});
