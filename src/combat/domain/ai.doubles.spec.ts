import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Action, type BattleState, createBattle, needsAction, submit } from './battle.js';
import { rng } from '../../shared/domain/random.js';
import { fighterAt } from './engine/state.js';
import { AI_LEVELS, aiPicks, buildAiTeam, chooseAction, chooseOrder } from './ai.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[] = ['splash']): any => ({ id: `aid${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

const over = (battle: BattleState): boolean => battle.status === 'finished';
const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };

test('the AI picks as many fighters as it is asked for, and none for a count of zero or less', () => {
  const own = buildAiTeam({ difficulty: 'hard', random: rng(5) });
  for (const difficulty of AI_LEVELS) {
    const four = aiPicks({ difficulty, own, random: rng(7), count: 4 });
    assert.equal(new Set(four).size, 4, difficulty);
    assert.ok(four.every((index) => index >= 0 && index < own.length), difficulty);
    assert.equal(aiPicks({ difficulty, own, random: rng(7), count: 10 }).length, own.length, difficulty);
    assert.deepEqual(aiPicks({ difficulty, own, random: rng(7), count: 0 }), [], difficulty);
    assert.deepEqual(aiPicks({ difficulty, own, random: rng(7), count: -2 }), [], difficulty);
  }
});

test('in a one-slot battle the order is the single action chooseAction picks', () => {
  const singles = () => createBattle({ id: 'one', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon(6, ['flamethrower', 'slash'])] }, { trainerId: 'b', name: 'B', entries: [mon(3, ['tackle'])] }] });
  for (const level of AI_LEVELS) assert.deepEqual(chooseOrder(singles(), 0, level, rng(2)), [chooseAction(singles(), 0, level, rng(2))], level);
});

function pair(random: () => number) {
  return createBattle({
    id: 'pair',
    slots: 2,
    random,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(68, ['cross-chop', 'rock-slide']), mon(94, ['shadow-ball', 'sludge-bomb']), mon(143, ['body-slam']), mon(65, ['psychic'])] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['body-slam']), mon(131, ['ice-beam']), mon(6, ['flamethrower']), mon(9, ['surf'])] },
    ],
  });
}

test('every level plays a two-slot battle to the end with legal orders', () => {
  for (const level of AI_LEVELS) {
    const battle = pair(rng(3));
    const random = rng(`${level}`);
    for (let steps = 0; !over(battle) && steps < 400; steps++)
      for (const seat of [0, 1]) if (!over(battle) && needsAction(battle, seat)) submit(battle, seat, ...chooseOrder(battle, seat, level, random));
    assert.ok(over(battle), level);
  }
});

test('two attackers do not both spend their turn on a foe the first one already knocks out', () => {
  const battle = pair(rng(4));
  fighterAt(battle, LEFT).hp = 1;
  const order = chooseOrder(battle, 0, 'hard', () => 0);
  const atLeft = order.filter((action) => action.type === 'move' && action.aim?.side === LEFT.side && action.aim.slot === LEFT.slot);
  assert.ok(atLeft.length <= 1, JSON.stringify(order));
});

test('the AI replaces two fainted slots with two different fighters', () => {
  const battle = pair(() => 0.5);
  fighterAt(battle, LEFT).hp = 1;
  fighterAt(battle, RIGHT).hp = 1;
  submit(battle, 0, { type: 'move', move: 1 }, { type: 'move', move: 0, aim: LEFT });
  submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  assert.equal(battle.phase, 'replace');
  for (const level of AI_LEVELS) {
    const order = chooseOrder(battle, 1, level, rng(6));
    assert.equal(order.length, 2, level);
    assert.notDeepEqual(order[0], order[1], level);
  }
});

test('a fighter trapped by a foe still gets a legal order from every level', () => {
  for (const level of AI_LEVELS) {
    const battle = pair(rng(8));
    fighterAt(battle, { side: 0, slot: 0 }).volatiles.trappedBy = fighterAt(battle, LEFT);
    const order = chooseOrder(battle, 0, level, rng(9));
    assert.equal(order.length, 2, level);
    assert.ok(order[0].type !== 'switch', level);
    assert.ok(submit(battle, 0, ...order) !== undefined, level);
  }
});

function stuck(shadowTag: boolean) {
  const battle = createBattle({
    id: 'stuck',
    slots: 2,
    random: rng(10),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(143, ['splash']), mon(143, ['splash']), mon(68, ['cross-chop']), mon(68, ['cross-chop'])] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['body-slam']), mon(143, ['body-slam']), mon(143, ['body-slam']), mon(143, ['body-slam'])] },
    ],
  });
  if (shadowTag) fighterAt(battle, LEFT).ability = 'shadow-tag';
  return battle;
}

test('a foe with an unrevealed Shadow Tag never gets the AI to order a switch it cannot make', () => {
  const switches = (order: Action[]) => order.filter((action) => action.type === 'switch').length;
  const switchers = AI_LEVELS.filter((level) => switches(chooseOrder(stuck(false), 0, level, rng(11))) > 0);
  assert.ok(switchers.length > 0);
  for (const level of switchers) {
    const battle = stuck(true);
    const order = chooseOrder(battle, 0, level, rng(11));
    assert.equal(switches(order), 0, `${level} ${JSON.stringify(order)}`);
    assert.ok(submit(battle, 0, ...order) !== undefined, level);
  }
});

test('a slot whose only moves need a fainted ally still gets an order from every level', () => {
  for (const level of AI_LEVELS) {
    const battle = createBattle({
      id: 'alone',
      slots: 2,
      random: rng(12),
      sides: [
        { trainerId: 'a', name: 'Ana', entries: [mon(143, ['coaching', 'aromatic-mist']), mon(143)] },
        { trainerId: 'b', name: 'Beto', entries: [mon(143, ['body-slam']), mon(143, ['body-slam'])] },
      ],
    });
    fighterAt(battle, { side: 0, slot: 1 }).hp = 0;
    const order = chooseOrder(battle, 0, level, rng(13));
    assert.equal(order.length, 1, level);
    assert.ok(submit(battle, 0, ...order) !== undefined, level);
  }
});

function healerPair(healerMoves: string[]) {
  return createBattle({
    id: 'healer',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(113, healerMoves), mon(143, ['splash'])] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['splash']), mon(143, ['splash'])] },
    ],
  });
}

const ALLY = { side: 0, slot: 1 };

function healerMoveAt(allyShare: number, healerMoves: string[]): string {
  const battle = healerPair(healerMoves);
  const ally = fighterAt(battle, ALLY);
  ally.stats = { ...ally.stats, hp: 200 };
  ally.hp = 200 * allyShare;
  const [healerAction] = chooseOrder(battle, 0, 'hard', () => 0);
  if (healerAction.type !== 'move') return 'switch';
  const move = fighterAt(battle, { side: 0, slot: 0 }).moves[healerAction.move].id;
  const onAlly = healerAction.aim?.side === ALLY.side && healerAction.aim.slot === ALLY.slot;
  return onAlly ? `${move} on the ally` : move;
}

test('a hard AI heals an ally under half its HP before it attacks, and from half up it attacks', () => {
  assert.equal(healerMoveAt(0.4, ['heal-pulse', 'tackle']), 'heal-pulse on the ally');
  assert.equal(healerMoveAt(0.5, ['heal-pulse', 'tackle']), 'tackle');
  assert.equal(healerMoveAt(0.6, ['heal-pulse', 'tackle']), 'tackle');
});

test('a hard AI with nothing better to do heals an ally under 70% of its HP, and leaves a healthier one alone', () => {
  assert.equal(healerMoveAt(0.6, ['heal-pulse', 'splash']), 'heal-pulse on the ally');
  assert.notEqual(healerMoveAt(0.7, ['heal-pulse', 'splash']), 'heal-pulse on the ally');
  assert.notEqual(healerMoveAt(0.8, ['heal-pulse', 'splash']), 'heal-pulse on the ally');
});

test('an AI encored into Counter in a two-slot battle still gives its order', () => {
  const battle = createBattle({
    id: 'counter',
    slots: 2,
    random: rng(5),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(68, ['counter', 'cross-chop']), mon(143, ['splash'])] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['body-slam']), mon(131, ['ice-beam'])] },
    ],
  });
  fighterAt(battle, { side: 0, slot: 0 }).volatiles.encore = { key: 'counter', turns: 3 };
  const [first] = chooseOrder(battle, 0, 'hard', () => 0);
  assert.deepEqual(first, { type: 'move', move: 0 });
});

test('a two-slot seat with nothing left to choose this turn gets an empty order', () => {
  for (const level of AI_LEVELS) {
    const battle = pair(rng(6));
    submit(battle, 0, ...chooseOrder(battle, 0, level, rng(level)));
    assert.deepEqual(chooseOrder(battle, 0, level, rng(level)), [], level);
  }
});

test('in doubles, an AI on its last fighter does not use Explosion, whose user faints first and loses the battle', () => {
  for (const level of ['mid', 'hard', 'veryhard'] as const) {
    const battle = createBattle({ id: 'last', slots: 2, random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon(76, ['explosion', 'rock-slide']), mon(143)] }, { trainerId: 'b', name: 'B', entries: [mon(143), mon(143)] }] });
    const [golem, partner] = [fighterAt(battle, { side: 0, slot: 0 }), fighterAt(battle, { side: 0, slot: 1 })];
    partner.hp = 0;
    partner.fainted = true;
    for (const at of [LEFT, RIGHT]) fighterAt(battle, at).hp = 60;
    const [order] = chooseOrder(battle, 0, level, () => 0);
    assert.equal(order.type === 'move' && golem.moves[order.move].key, 'rock-slide', level);
  }
});

test('in doubles, an AI on its last fighter does not use an Explosion that would knock out both foes', () => {
  for (const level of ['mid', 'hard', 'veryhard'] as const) {
    const battle = createBattle({ id: 'last', slots: 2, random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon(275, ['explosion', 'tackle']), mon(143)] }, { trainerId: 'b', name: 'B', entries: [mon(143), mon(143)] }] });
    const [shiftry, partner] = [fighterAt(battle, { side: 0, slot: 0 }), fighterAt(battle, { side: 0, slot: 1 })];
    partner.hp = 0;
    partner.fainted = true;
    for (const at of [LEFT, RIGHT]) fighterAt(battle, at).hp = 50;
    const [order] = chooseOrder(battle, 0, level, () => 0);
    assert.equal(order.type === 'move' && shiftry.moves[order.move].key, 'tackle', level);
  }
});
