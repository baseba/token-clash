import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../battle.js';
import { aimedTarget, moveData } from '../moves.js';
import { rng } from '../../../shared/domain/random.js';
import { resolveTargets } from './targeting.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const entry = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

function singles() {
  const seeded = rng(1);
  const draws = { count: 0 };
  const random = () => {
    draws.count += 1;
    return seeded();
  };
  const battle = createBattle({
    id: 'targeting',
    random,
    sides: [
      { trainerId: 'a', name: 'A', entries: [entry('user', 36, ['tackle', 'heal-pulse', 'swords-dance'])] },
      { trainerId: 'b', name: 'B', entries: [entry('rival', 143, ['splash'])] },
    ],
  });
  const fighterOn = (sideIndex: number) => battle.sides[sideIndex].team[battle.sides[sideIndex].slots[0].fighter];
  return { battle, draws, user: fighterOn(0), rival: fighterOn(1) };
}

const inUse = (id: string, aim: 'self' | 'foe' | null = null): any => {
  const base = moveData(id);
  return { ...base, flags: [...base.flags], effectivePriority: base.priority, slot: 0, target: aimedTarget(base, aim) };
};

test('an attack resolves to the one rival on the field', () => {
  const { battle, user, rival } = singles();
  assert.deepEqual(resolveTargets(battle, user, inUse('tackle')), [rival]);
});

test('a support move aimed at its user resolves to the user, and aimed at the rival to the rival', () => {
  const { battle, user, rival } = singles();
  assert.deepEqual(resolveTargets(battle, user, inUse('heal-pulse', 'self')), [user]);
  assert.deepEqual(resolveTargets(battle, user, inUse('heal-pulse', 'foe')), [rival]);
  assert.deepEqual(resolveTargets(battle, user, inUse('heal-pulse')), [user]);
});

test('a move aimed at nobody still hands its rules the rival', () => {
  const { battle, user, rival } = singles();
  assert.deepEqual(resolveTargets(battle, user, inUse('swords-dance')), [rival]);
});

test('with the rival fainted, a move resolves to nobody', () => {
  const { battle, user, rival } = singles();
  rival.hp = 0;
  assert.deepEqual(resolveTargets(battle, user, inUse('tackle')), []);
  assert.deepEqual(resolveTargets(battle, user, inUse('heal-pulse', 'self')), [user]);
});

test('resolving targets with one candidate never draws a random number', () => {
  const { battle, draws, user, rival } = singles();
  const before = draws.count;
  for (const move of [inUse('tackle'), inUse('heal-pulse', 'self'), inUse('heal-pulse', 'foe'), inUse('swords-dance')]) resolveTargets(battle, user, move);
  rival.hp = 0;
  resolveTargets(battle, user, inUse('tackle'));
  assert.equal(draws.count, before);
  battle.random();
  assert.equal(draws.count, before + 1);
});
