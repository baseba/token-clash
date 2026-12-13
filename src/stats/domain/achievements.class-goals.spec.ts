import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUnlocked, recordOf, trainerRarity, UNLOCKS } from './achievements.js';
import { CLASS_TRAINERS } from '../../catalog/domain/trainer-goals.js';
import { finalForms, speciesIdByName } from '../../catalog/domain/creatures.js';

const IV = { hp: 15, atk: 15, def: 15, satk: 15, sdef: 15, spd: 15 };
const entry = (finalID: number): any => ({ id: `e${finalID}`, finalID, baseID: finalID, rarity: 'common', shiny: false, level: 50, ivs: IV });
const collection = (ids: readonly number[] = [], totalTokens = 0) =>
  recordOf({ trainer: { id: 'me', roster: ids.map(entry), wins: 0, losses: 0, totalTokens }, team: [], challenges: [], tournaments: [], rankedFirst: false });
const goalOf = (key: string, ids: readonly number[] = [], totalTokens = 0) => UNLOCKS.get(key)!.ways[0][0](collection(ids, totalTokens));
const CLASS_KEYS = Object.keys(CLASS_TRAINERS);
const EVOLVED_STARTER_BY_REGION = { kanto: 3, johto: 157, hoenn: 260, sinnoh: 392, unova: 503, kalos: 658, alola: 727, galar: 818, paldea: 914 };
const TEAM_GOALS = {
  rocket: 'Tener Pokémon del Team Rocket en tu colección',
  aqua: 'Tener Pokémon del Team Aqua en tu colección',
  magma: 'Tener Pokémon del Team Magma en tu colección',
  galactic: 'Tener Pokémon del Team Galaxia en tu colección',
  plasma: 'Tener Pokémon del Team Plasma en tu colección',
  flare: 'Tener Pokémon del Team Flare en tu colección',
  skull: 'Tener Pokémon del Team Skull en tu colección',
  aether: 'Tener Pokémon de la Fundación Æther en tu colección',
  macro: 'Tener Pokémon de Macro Cosmos en tu colección',
};

test('a newcomer with an empty collection has no class trainer unlocked', () => {
  const newcomer = collection();
  for (const key of CLASS_KEYS) assert.ok(!isUnlocked(newcomer, key), key);
});

test('every class trainer shows its title and one of the four rarities', () => {
  for (const key of CLASS_KEYS) {
    assert.ok(UNLOCKS.get(key)!.title, key);
    assert.ok(['common', 'rare', 'epic', 'legendary'].includes(trainerRarity(key)), key);
  }
});

test('a type trainer names the type it asks for', () => {
  for (const [key, trainer] of Object.entries(CLASS_TRAINERS)) {
    if (trainer.goal.kind !== 'type') continue;
    assert.match(goalOf(key).text, /^Pokémon tipo \p{L}+ en tu colección$/u, key);
  }
});

test('each Pokémon a class trainer names counts toward it once fully evolved', () => {
  for (const [key, trainer] of Object.entries(CLASS_TRAINERS)) {
    if (trainer.goal.kind !== 'species') continue;
    for (const name of trainer.goal.names) {
      const id = speciesIdByName(name);
      assert.ok(id, `${key}: ${name} is not in the Pokédex`);
      assert.ok(goalOf(key, finalForms(id)).have >= 1, `${key}: ${name}`);
    }
  }
});

test('a villain grunt asks for Pokémon of their team, by the team name', () => {
  for (const [team, text] of Object.entries(TEAM_GOALS))
    for (const gender of ['m', 'f']) assert.equal(goalOf(`${team}_grunt_${gender}`).text, text, `${team}_grunt_${gender}`);
});

test('a trainer after a few named Pokémon lists them by name', () => {
  assert.equal(goalOf('janitor').text, 'Tener a Muk o Garbodor en tu colección');
  assert.equal(goalOf('doctor_f').text, 'Tener a Blissey o Audino en tu colección');
  assert.equal(goalOf('twins').text, 'Tener a Plusle y Minun en tu colección');
  assert.equal(goalOf('harlequin').text, 'Tener a Mr. Mime y Mr. Rime en tu colección');
});

test('the protagonist counts an evolved starter from any region', () => {
  for (const [region, id] of Object.entries(EVOLVED_STARTER_BY_REGION)) assert.ok(isUnlocked(collection([id]), 'player_m'), region);
});

test('a rarer protagonist needs more evolved starters: two for the rare one, three for the epic one', () => {
  assert.ok(!isUnlocked(collection([3]), 'player_m_2'));
  assert.ok(isUnlocked(collection([3, 6]), 'player_m_2'));
  assert.ok(!isUnlocked(collection([3, 6]), 'player_m_alternate'));
  assert.ok(isUnlocked(collection([3, 6, 9]), 'player_m_alternate'));
});

test('Nate and Rosa only count Unova starters', () => {
  for (const key of ['nate', 'rosa']) {
    assert.ok(!isUnlocked(collection([3, 6]), key), `${key} with Kanto starters`);
    assert.ok(isUnlocked(collection([497, 500]), key), `${key} with Unova starters`);
  }
});

test('a rich kid unlocks with 500 million tokens, and says so', () => {
  for (const key of ['rich_kid_m', 'rich_kid_f']) {
    assert.ok(!isUnlocked(collection([], 499_999_999), key), key);
    assert.ok(isUnlocked(collection([], 500_000_000), key), key);
    assert.equal(goalOf(key).text, 'Tokens en PokeTokenBar (500 millones)');
  }
});
