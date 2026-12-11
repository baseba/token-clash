import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordOf, UNLOCKS } from './achievements.js';
import { SIGNATURE } from '../../catalog/domain/trainer-goals.js';
import { finalForms, speciesData, speciesIdByName } from '../../catalog/domain/creatures.js';

const IV = { hp: 15, atk: 15, def: 15, satk: 15, sdef: 15, spd: 15 };
const entry = (finalID: number): any => ({ id: `e${finalID}`, finalID, baseID: finalID, rarity: 'common', shiny: false, level: 50, ivs: IV });
const collection = (ids: readonly number[]) => recordOf({ trainer: { id: 'me', roster: ids.map(entry), wins: 0, losses: 0 }, team: [], challenges: [], tournaments: [], rankedFirst: false });

const NEWCOMER = collection([]);

test('every trainer with a signature Pokémon can also unlock with it, fully evolved', () => {
  for (const [key, ace] of Object.entries(SIGNATURE)) {
    const id = speciesIdByName(ace);
    assert.ok(id, `${key}: ${ace} is not in the Pokédex`);
    const finals = finalForms(id);
    const withAce = collection(finals);
    const asksForAce = UNLOCKS.get(key)!.ways.flat().some((rule) => {
      const goal = rule(withAce);
      return goal.text.startsWith('Tener a ') && finals.every((final) => goal.text.includes(speciesData(final)!.name)) && goal.have === 1 && rule(NEWCOMER).have === 0;
    });
    assert.ok(asksForAce, `${key} asks for ${ace}`);
  }
});
