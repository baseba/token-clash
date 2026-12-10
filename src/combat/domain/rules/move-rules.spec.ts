import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveData } from '../moves.js';
import { MOVE_RULES } from './move-rules.js';

const fixedPower = (move: string, me: any, target: any = {}) => {
  const api: any = { speed: (fighter: any) => fighter.speed, weight: (fighter: any) => fighter.weight };
  return MOVE_RULES[move].power?.(api, me, target, {} as any);
};

test('useOn rules are for status moves aimed at the foe or that the trainer aims, use rules for the rest', () => {
  for (const [id, rule] of Object.entries(MOVE_RULES)) {
    const move = moveData(id);
    if (!move || !(rule.use || rule.useOn)) continue;
    assert.equal(move.kind, 'status', id);
    assert.equal(move.target === 'foe' || !!move.aimable, !!rule.useOn, id);
  }
});

test('Flail and Reversal grow stronger as the user loses HP', () => {
  for (const move of ['flail', 'reversal']) {
    const byHp = [48, 20, 10, 5, 2, 1].map((hp) => fixedPower(move, { hp, stats: { hp: 48 } }));
    assert.deepEqual(byHp, [20, 40, 80, 100, 150, 200], move);
    assert.equal(fixedPower(move, { hp: 21, stats: { hp: 100 } }), 80, move);
  }
});

test('Electro Ball grows stronger the faster the user is than the target', () => {
  const bySpeed = [400, 300, 200, 100, 50].map((speed) => fixedPower('electro-ball', { speed }, { speed: 100 }));
  assert.deepEqual(bySpeed, [150, 120, 80, 60, 40]);
});

test('Heavy Slam and Heat Crash grow stronger the heavier the user is than the target', () => {
  for (const move of ['heavy-slam', 'heat-crash']) {
    const byWeight = [500, 400, 300, 200, 100].map((weight) => fixedPower(move, { weight }, { weight: 100 }));
    assert.deepEqual(byWeight, [120, 100, 80, 60, 40], move);
  }
});
