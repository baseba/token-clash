import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from '../battle-types.js';
import { createBattle, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: ['splash'], moveset: ['splash'] });
const duel = (theirs = 143) => {
  const battle = createBattle({ id: 'residual', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('mine', 143)] }, { trainerId: 'b', name: 'B', entries: [mon('theirs', theirs)] }] });
  return { battle, user: battle.sides[0].team[0], rival: battle.sides[1].team[0] };
};
const endTurn = (battle: BattleState): BattleEvent[] => {
  submit(battle, 0, { type: 'move', move: 0 });
  return submit(battle, 1, { type: 'move', move: 0 }) ?? [];
};
const hurtBy = (events: BattleEvent[], sideIndex: number, cause: string) =>
  events.flatMap((event) => (event.type === 'hurt' && event.side === sideIndex && event.cause === cause ? [event.amount] : []));

test('Leech Seed on a Liquid Ooze fighter hurts the seeder by what it drained', () => {
  const { battle, user, rival } = duel(73);
  rival.ability = 'liquid-ooze';
  rival.volatiles.leechSeed = { side: 0, slot: 0 };
  const events = endTurn(battle);
  const [drained] = hurtBy(events, 1, 'leechseed');
  assert.ok(drained > 0);
  assert.deepEqual(hurtBy(events, 0, 'ooze'), [drained]);
  assert.equal(user.hp, user.stats.hp - drained);
});

test('Salt Cure takes a quarter of the HP from Water and Steel types and an eighth from the rest', () => {
  for (const [finalID, share] of [[134, 4], [208, 4], [143, 8]]) {
    const { battle, rival } = duel(finalID);
    rival.volatiles.saltCure = true;
    assert.deepEqual(hurtBy(endTurn(battle), 1, 'saltcure'), [Math.floor(rival.stats.hp / share)], `#${finalID}`);
  }
});

test('Nightmare takes a quarter of the HP while its target sleeps and ends once it wakes', () => {
  const sleeping = duel();
  sleeping.rival.volatiles.nightmare = true;
  sleeping.rival.status = { kind: 'slp', turns: 3 };
  assert.deepEqual(hurtBy(endTurn(sleeping.battle), 1, 'nightmare'), [Math.floor(sleeping.rival.stats.hp / 4)]);
  const awake = duel();
  awake.rival.volatiles.nightmare = true;
  assert.deepEqual(hurtBy(endTurn(awake.battle), 1, 'nightmare'), []);
  assert.equal(awake.rival.volatiles.nightmare, undefined);
});
