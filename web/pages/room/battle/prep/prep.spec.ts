import { expect, test } from 'vitest';
import { fighter, ownParty, prepSide, seenParty, sideOf, stateOf } from '../battle.setup.tsx';
import type { PrepSide } from '../battle.ts';
import { battleParties, prepParties } from './prep.ts';

const facing = (sides: PrepSide[], you: number | null) => prepParties({ sides }, you).map((shown) => shown.back);

test('in 1 vs 1 only your own party faces away, and a spectator watches from the first side', () => {
  const sides = [prepSide('Ash', ownParty()), prepSide('Misty', seenParty())];
  expect(facing(sides, 1)).toEqual([false, true]);
  expect(facing(sides, null)).toEqual([true, false]);
});

test('in 2 vs 2 your partner faces away with you, because the battle puts both of you on the near half', () => {
  const sides = [prepSide('Ash', ownParty(), { side: 0 }), prepSide('Misty', seenParty(), { side: 1 }), prepSide('Brock', ownParty(), { side: 0 }), prepSide('Gary', seenParty(), { side: 1 })];
  expect(facing(sides, 2)).toEqual([true, false, true, false]);
  expect(facing(sides, 1)).toEqual([false, true, false, true]);
  expect(facing(sides, null)).toEqual([true, false, true, false]);
});

test('the battle preloads the near side from the back, the first side for a spectator, and skips the fighters still hidden', () => {
  const [pikachu, starmie, psyduck] = [fighter('Pikachu'), fighter('Starmie'), fighter('Psyduck', { hidden: true })];
  const state = stateOf({ sides: [sideOf('Ash', [pikachu]), sideOf('Misty', [starmie, psyduck])] });
  expect(battleParties(state, 1)).toEqual([
    { party: [pikachu], back: false },
    { party: [starmie], back: true },
  ]);
  expect(battleParties(state, null).map(({ back }) => back)).toEqual([true, false]);
});
