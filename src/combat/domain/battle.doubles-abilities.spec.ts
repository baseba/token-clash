import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from './battle.js';
import { rng } from '../../shared/domain/random.js';
import { fighterAt } from './engine/state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, ability: string, moves: string[] = ['splash']): any => ({
  id: `ab${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, abilityChoice: ability,
});

const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };

function facing(lead: any, left: any, right: any) {
  return createBattle({
    id: 'abilities',
    slots: 2,
    random: rng(5),
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [lead, mon(143, 'thick-fat'), mon(143, 'thick-fat'), mon(143, 'thick-fat')] },
      { trainerId: 'b', name: 'Beto', entries: [left, right, mon(143, 'thick-fat'), mon(143, 'thick-fat')] },
    ],
  });
}

test('Forewarn reveals the move only on the foe it was read from', () => {
  const battle = facing(mon(97, 'forewarn'), mon(143, 'thick-fat', ['hyper-beam', 'splash']), mon(143, 'thick-fat', ['hyper-beam']));
  assert.ok(fighterAt(battle, LEFT).revealedMoves.has('hyper-beam'));
  assert.ok(!fighterAt(battle, RIGHT).revealedMoves.has('hyper-beam'));
});

test('Trace copies the first foe it can and reveals that foe only', () => {
  const battle = facing(mon(137, 'trace'), mon(143, 'thick-fat'), mon(143, 'thick-fat'));
  assert.equal(fighterAt(battle, { side: 0, slot: 0 }).ability, 'thick-fat');
  assert.ok(fighterAt(battle, LEFT).revealedAbilities.has('thick-fat'));
  assert.ok(!fighterAt(battle, RIGHT).revealedAbilities.has('thick-fat'));
});
