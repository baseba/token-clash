import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';
import { fighterAt } from './state.js';
import { doSwitch } from './switching.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const entry = (id: string, finalID: number): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: ['tackle'], moveset: ['tackle'] });

test('a fighter that leaves the field forgets the move it chose this turn', () => {
  const battle = createBattle({
    id: 'switching',
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'A', entries: [entry('lead', 25), entry('bench', 4)] },
      { trainerId: 'b', name: 'B', entries: [entry('rival', 143)] },
    ],
  });
  const at = { side: 0, slot: 0 };
  const lead = fighterAt(battle, at);
  battle.chosen.set(lead, lead.moves[0]);
  doSwitch(battle, at, 1);
  assert.ok(!battle.chosen.has(lead));
});
