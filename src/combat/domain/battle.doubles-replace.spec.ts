import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type BattleSideInput, choices, createBattle, needsAction, submit } from './battle.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[] = ['splash']): any => ({ id: `r${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };
const SPLASH = { type: 'move', move: 0 } as const;

function slideInto(rival: BattleSideInput) {
  const battle = createBattle({
    id: 'replace',
    slots: 2,
    random: () => 0.5,
    sides: [{ trainerId: 'a', name: 'Ana', entries: [mon(76, ['rock-slide']), mon(143), mon(1), mon(7)] }, rival],
  });
  fighterAt(battle, LEFT).hp = 1;
  fighterAt(battle, RIGHT).hp = 1;
  const events = battle.seats.flatMap((_, seat) => (needsAction(battle, seat) ? submit(battle, seat, ...choices(battle, seat).map(() => SPLASH)) ?? [] : []));
  return { battle, events };
}

test('when both slots of a side faint, its trainer replaces both with two different fighters', () => {
  const { battle, events } = slideInto({ trainerId: 'b', name: 'Beto', entries: [mon(143), mon(143), mon(10), mon(16)] });
  assert.deepEqual(events.filter((event) => event.type === 'replace').map((event) => [event.side, event.slot]), [[1, 0], [1, 1]]);
  assert.equal(battle.phase, 'replace');
  assert.ok(!needsAction(battle, 0));
  assert.deepEqual(choices(battle, 1).map((choice) => choice.at), [LEFT, RIGHT]);
  assert.throws(() => submit(battle, 1, { type: 'switch', to: 2 }, { type: 'switch', to: 2 }));
  assert.ok(needsAction(battle, 1));
  submit(battle, 1, { type: 'switch', to: 3 }, { type: 'switch', to: 2 });
  assert.equal(battle.phase, 'choose');
  assert.deepEqual(battle.sides[1].slots.map((slot) => slot.fighter), [3, 2]);
});

test('with one fighter left on the bench, the lowest fainted slot is filled and the other stays empty', () => {
  const { battle } = slideInto({ trainerId: 'b', name: 'Beto', entries: [mon(143), mon(143), mon(10)] });
  assert.deepEqual(choices(battle, 1).map((choice) => choice.at), [LEFT]);
  submit(battle, 1, { type: 'switch', to: 2 });
  assert.equal(battle.phase, 'choose');
  assert.equal(fighterAt(battle, LEFT).hp > 0, true);
  assert.equal(fighterAt(battle, RIGHT).hp, 0);
  assert.deepEqual(choices(battle, 1).map((choice) => choice.at), [LEFT]);
});

test('in a duo each trainer refills only their own slot, from their own bench', () => {
  const { battle } = slideInto({
    trainerId: 'b',
    name: 'Beto',
    entries: [mon(143), mon(10)],
    partner: { trainerId: 'd', name: 'Dani', entries: [mon(143)] },
  });
  assert.deepEqual(choices(battle, 1).map((choice) => choice.at), [LEFT]);
  assert.deepEqual(choices(battle, 1)[0].actions, [{ type: 'switch', to: 1 }]);
  assert.ok(!needsAction(battle, battle.seats.findIndex((seat) => seat.trainerId === 'd')));
  submit(battle, 1, { type: 'switch', to: 1 });
  assert.equal(battle.phase, 'choose');
  assert.equal(fighterAt(battle, RIGHT).hp, 0);
});
