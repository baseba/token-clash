import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoAction, autoOrder, choices, createBattle, forcedOrder, needsAction, submit, timeOut } from './battle.js';
import { rng } from '../../shared/domain/random.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[] = ['splash']): any => ({ id: `a${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

const SPLASH = { type: 'move', move: 0 } as const;

const doubles = (slots: 1 | 2 = 2) =>
  createBattle({
    id: 'auto',
    slots,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(76, ['rock-slide']), mon(143, ['tackle']), mon(1), mon(7)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143), mon(143), mon(10), mon(16)] },
    ],
  });

test('a timed-out seat gets one automatic action per slot it owes', () => {
  const battle = doubles();
  const order = autoOrder(battle, 0);
  assert.equal(order.length, 2);
  assert.ok(order.every((action, i) => choices(battle, 0)[i].actions.some((option) => JSON.stringify(option) === JSON.stringify(action))));
  assert.equal(submit(battle, 0, ...order), null);
  assert.ok(!needsAction(battle, 0));
});

test('two automatic replacements never send in the same fighter', () => {
  const battle = doubles();
  fighterAt(battle, { side: 1, slot: 0 }).hp = 1;
  fighterAt(battle, { side: 1, slot: 1 }).hp = 1;
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'switch', to: 2 });
  submit(battle, 1, SPLASH, SPLASH);
  assert.equal(battle.phase, 'replace');
  const order = autoOrder(battle, 1);
  assert.equal(order.length, 2);
  assert.notDeepEqual(order[0], order[1]);
  submit(battle, 1, ...order);
  assert.equal(battle.phase, 'choose');
});

function counted(seed: string) {
  const source = rng(seed);
  const draws: number[] = [];
  return { draws, random: () => { const value = source(); draws.push(value); return value; } };
}

const single = (random: () => number) =>
  createBattle({
    id: 'single',
    random,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(76, ['rock-slide', 'splash']), mon(143, ['tackle']), mon(1)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143, ['tackle', 'splash']), mon(10), mon(16)] },
    ],
  });

test('with one slot, the automatic order is the automatic action, drawing the same numbers', () => {
  for (const seed of ['one', 'two', 'three']) {
    const byOrder = counted(seed);
    const byAction = counted(seed);
    const ordered = single(byOrder.random);
    const acted = single(byAction.random);
    assert.deepEqual(autoOrder(ordered, 0), [autoAction(acted, 0)], seed);
    assert.deepEqual(autoOrder(ordered, 1), [autoAction(acted, 1)], seed);
    assert.deepEqual(byOrder.draws, byAction.draws, seed);
    assert.ok(byOrder.draws.length > 0, seed);
  }
});

test('with one slot, the forced order is the move its slot is locked into', () => {
  const battle = single(rng('forced'));
  assert.equal(forcedOrder(battle, 0), null);
  fighterAt(battle, { side: 0, slot: 0 }).volatiles.mustRecharge = 1;
  assert.deepEqual(forcedOrder(battle, 0), [{ type: 'move', move: 1 }]);
});

test('a seat plays itself only when every slot it owes is locked into a move', () => {
  const battle = doubles();
  assert.equal(forcedOrder(battle, 0), null);
  fighterAt(battle, { side: 0, slot: 0 }).volatiles.mustRecharge = 0;
  assert.equal(forcedOrder(battle, 0), null);
  fighterAt(battle, { side: 0, slot: 1 }).volatiles.mustRecharge = 0;
  assert.deepEqual(forcedOrder(battle, 0), [{ type: 'move', move: 0 }, { type: 'move', move: 0 }]);
  assert.equal(forcedOrder(battle, 1), null);
});

test('when the turn clock runs out, only the seats that were late play, and every event of the turn is kept', () => {
  const battle = doubles();
  fighterAt(battle, { side: 1, slot: 0 }).hp = 1;
  fighterAt(battle, { side: 1, slot: 1 }).hp = 1;
  submit(battle, 1, SPLASH, SPLASH);
  const events = timeOut(battle);
  assert.ok(events.some((event) => event.type === 'move' && event.side === 0), 'the late seat moved');
  assert.deepEqual(events.filter((event) => event.type === 'replace').map((event) => [event.side, event.slot]), [[1, 0], [1, 1]]);
  assert.equal(battle.phase, 'replace');
  assert.ok(needsAction(battle, 1), 'the seat that was on time still picks its own replacements');
});

test('a seat that ran out of time moves with both of its slots', () => {
  const battle = doubles();
  submit(battle, 1, SPLASH, SPLASH);
  const slotsThatMoved = timeOut(battle).flatMap((event) => (event.type === 'move' && event.side === 0 ? [event.slot] : []));
  assert.deepEqual(slotsThatMoved.sort(), [0, 1]);
});

test('with one slot, a late seat that knocks out the foe leaves the foe its own replacement', () => {
  const battle = createBattle({
    id: 'late',
    random: rng('late'),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(143, ['tackle']), mon(143)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143), mon(10)] },
    ],
  });
  fighterAt(battle, { side: 1, slot: 0 }).hp = 1;
  submit(battle, 1, SPLASH);
  const events = timeOut(battle);
  assert.ok(events.some((event) => event.type === 'move' && event.side === 0));
  assert.equal(battle.phase, 'replace');
  assert.ok(needsAction(battle, 1));
});

test('with one fighter left on the bench and both slots owed a switch, the automatic replacements send it once and give the other slot nothing', () => {
  const battle = createBattle({
    id: 'short-bench',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(76, ['rock-slide']), mon(143, ['tackle']), mon(1)] },
      { trainerId: 'b', name: 'Beto', entries: [mon(143), mon(143), mon(10)] },
    ],
  });
  fighterAt(battle, { side: 1, slot: 0 }).hp = 1;
  fighterAt(battle, { side: 1, slot: 1 }).hp = 1;
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  submit(battle, 1, SPLASH, SPLASH);
  assert.equal(battle.phase, 'replace');
  battle.sides[1].slots[1].mustSwitch = true;
  assert.deepEqual(autoOrder(battle, 1), [{ type: 'switch', to: 2 }]);
});

test('an automatic move with no living foe on the field still picks one of its moves', () => {
  const battle = single(() => 0.5);
  fighterAt(battle, { side: 0, slot: 0 }).hp = 0;
  assert.deepEqual(autoAction(battle, 1), { type: 'move', move: 0 });
});
