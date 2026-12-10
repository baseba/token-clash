import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';
import { where } from './state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string): any => ({ id, finalID: 143, baseID: 143, rarity: 'rare', level: 50, ivs: IV, learned: ['tackle'], moveset: ['tackle'] });

test('a fighter on the bench is located by its side alone', () => {
  const battle = createBattle({ id: 'bench', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('a'), mon('b')] }, { trainerId: 'b', name: 'B', entries: [mon('c'), mon('d')] }] });
  assert.deepEqual(where(battle, battle.sides[1].team[1]), { side: 1 });
});
