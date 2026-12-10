import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent } from './battle-types.js';
import { createBattle, publicState, viewEvents } from './battle.js';
import { rng } from '../../shared/domain/random.js';

const STATS = { hp: 180, atk: 90, def: 80, satk: 70, sdef: 60, spd: 50 };

test('a rival sees a form change and new stats only as percentages, while the owner sees the real numbers', () => {
  const events: BattleEvent[] = [
    { type: 'form', side: 1, hp: 90, max: 180, form: 'zen', stats: STATS, types: ['fire', 'psychic'], sprite: '555' },
    { type: 'stats', side: 1, name: 'Darmanitan', stats: STATS },
  ];
  assert.deepEqual(viewEvents(events, 0), [
    { type: 'form', side: 1, hp: 50, max: 100, pct: true, form: 'zen', stats: { hp: 100 }, types: ['fire', 'psychic'], sprite: '555' },
    { type: 'stats', side: 1, name: 'Darmanitan', stats: { hp: 100 } },
  ]);
  assert.deepEqual(viewEvents(events, 1), events);
});

test('a pending Wish on the lead shows on its side of the public state', () => {
  const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
  const mon = (id: string): any => ({ id, finalID: 143, baseID: 143, rarity: 'rare', level: 50, ivs: IV, learned: ['tackle'], moveset: ['tackle'] });
  const battle = createBattle({ id: 'wish', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('a')] }, { trainerId: 'b', name: 'B', entries: [mon('b')] }] });
  battle.sides[0].slots[0].wish = { at: 2, amount: 50, name: 'Snorlax' };
  const [wishing, waiting] = publicState(battle, 1).sides;
  assert.equal(wishing.wish, true);
  assert.equal('wish' in waiting, false);
});
