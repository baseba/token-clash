import { expect, test } from 'vitest';
import { fighter, frameOf, sideOf, stateOf } from '../../battle.setup.tsx';
import type { BattleState } from '../../battle.ts';
import { fighterAt, spotKey, spotsFor, toBoard } from './board.ts';

const doublesState = (): BattleState => ({
  ...stateOf(),
  slots: 2,
  sides: [
    sideOf('Ash', [fighter('Pikachu'), fighter('Charizard'), fighter('Blastoise')], {
      slots: [
        { fighter: 0, seat: 0, mustSwitch: false },
        { fighter: 2, seat: 0, mustSwitch: false },
      ],
    }),
    sideOf('Misty', [fighter('Starmie'), fighter('Psyduck'), fighter('Golduck')], {
      slots: [
        { fighter: 1, seat: 1, mustSwitch: false },
        { fighter: 0, seat: 1, mustSwitch: true },
      ],
    }),
  ],
});

test('a singles frame becomes a board with one slot per side, slot 0 on every sided event and the actions as the only choice', () => {
  const board = toBoard({ ...frameOf(), events: [{ type: 'turn', turn: 3 }, { type: 'faint', side: 1, name: 'Starmie' }, { type: 'weather', weather: 'rain' }] });
  expect(board.state.slots).toBe(1);
  expect(board.state.sides.map((side) => side.slots)).toEqual([[{ fighter: 0, seat: 0, mustSwitch: false }], [{ fighter: 0, seat: 1, mustSwitch: false }]]);
  expect(board.events).toEqual([{ type: 'turn', turn: 3 }, { type: 'faint', side: 1, name: 'Starmie', slot: 0 }, { type: 'weather', weather: 'rain' }]);
  expect(board.choices).toEqual([{ at: { side: 0, slot: 0 }, actions: frameOf().actions, aims: [] }]);
  expect(board.actions).toEqual(frameOf().actions);
  expect(fighterAt(board.state, { side: 1, slot: 0 })?.name).toBe('Starmie');
  expect(spotsFor(board.state.slots).map(spotKey)).toEqual(['foe0', 'me0']);
});

test('a singles frame owes nothing to a watcher or to a player with no actions left', () => {
  expect(toBoard(frameOf({ you: null })).choices).toEqual([]);
  expect(toBoard(frameOf({ actions: [] })).choices).toEqual([]);
});

test('a doubles frame keeps the server slots, the slot of each event, its choices and the aim of a move', () => {
  const choices = [
    { at: { side: 0, slot: 0 }, actions: [{ type: 'move' as const, move: 0 }], aims: [{ move: 0, options: [{ side: 1, slot: 0 }, { side: 1, slot: 1 }] }] },
    { at: { side: 0, slot: 1 }, actions: [{ type: 'switch' as const, to: 1 }], aims: [] },
  ];
  const targets = [{ side: 1, slot: 1 }];
  const board = toBoard({
    ...frameOf({ state: { ...doublesState(), intro: [{ type: 'ability', side: 1, slot: 1, name: 'Starmie', ability: 'Iluminación', info: null }] }, seat: 0, choices }),
    events: [
      { type: 'move', side: 0, slot: 1, name: 'Blastoise', move: 'Surf', key: 'surf', kind: 'attack', moveType: 'water', category: 'special', target: 'all-adjacent', flags: [], targets },
      { type: 'damage', side: 1, slot: 1, hp: 100, max: 200, amount: 100, eff: 1 },
      { type: 'sideStart', side: 1, kind: 'tailwind' },
    ],
  });
  expect(board.state.slots).toBe(2);
  expect(board.state.sides[1].slots.map((slot) => slot.fighter)).toEqual([1, 0]);
  expect(board.state.intro?.[0]).toMatchObject({ side: 1, slot: 1 });
  expect(board.events?.map((event) => ('slot' in event ? event.slot : null))).toEqual([1, 1, 0]);
  expect(board.events?.[0]).toMatchObject({ targets });
  expect(board.choices).toEqual(choices);
  expect(fighterAt(board.state, { side: 0, slot: 1 })?.name).toBe('Blastoise');
  expect(fighterAt(board.state, { side: 1, slot: 0 })?.name).toBe('Psyduck');
  expect(spotsFor(board.state.slots).map(spotKey)).toEqual(['foe0', 'foe1', 'me0', 'me1']);
});

test('a persisted final board reads the old singles shape with no events, no slots and no choices', () => {
  const final: BattleState = { ...stateOf({ status: 'finished', winner: 1, turn: 9 }), intro: [] };
  final.sides[0].active = 1;
  final.sides[0].team[0].hp = 0;
  const board = toBoard({ state: final, you: 0, actions: [], deadline: null });
  expect(board.state.slots).toBe(1);
  expect(board.state.sides.map((side) => side.slots[0].fighter)).toEqual([1, 0]);
  expect(board.state.intro).toEqual([]);
  expect(board.events).toBeUndefined();
  expect(board.choices).toEqual([]);
  expect(fighterAt(board.state, { side: 0, slot: 0 })?.name).toBe('Charizard');
});

test('a persisted doubles final keeps both slots of each side', () => {
  const final = { ...doublesState(), status: 'finished' as const, winner: 0 };
  const board = toBoard({ state: final, you: null, actions: [], deadline: null });
  expect(board.state.slots).toBe(2);
  expect(board.state.sides[0].slots.map((slot) => slot.fighter)).toEqual([0, 2]);
  expect(board.choices).toEqual([]);
});
