import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';
import { clearTerrain, clearWeather, setTerrain, setWeather } from './ability-engine.js';
import { addToxicSpikes, clearScreens, setScreen } from './effects.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: ['splash'], moveset: ['splash'] });
const duel = (mine = 143, theirs = 143) => {
  const battle = createBattle({ id: 'effects-field', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('mine', mine)] }, { trainerId: 'b', name: 'B', entries: [mon('theirs', theirs)] }] });
  battle.events = [];
  return { battle, user: battle.sides[0].team[0], rival: battle.sides[1].team[0] };
};

test('setting the weather already on the field changes nothing', () => {
  const { battle } = duel();
  assert.equal(setWeather(battle, 'rain', null), true);
  battle.field.weatherTurns = 2;
  battle.events = [];
  assert.equal(setWeather(battle, 'rain', null), false);
  assert.equal(battle.field.weatherTurns, 2);
  assert.deepEqual(battle.events, []);
});

test('clearing the weather with none on the field announces nothing', () => {
  const { battle } = duel();
  clearWeather(battle);
  assert.deepEqual(battle.events, []);
});

test('Forecast turns Castform back to normal when the weather clears', () => {
  const { battle, user } = duel(351);
  setWeather(battle, 'rain', null);
  assert.equal(user.form, 'castform-rainy');
  clearWeather(battle);
  assert.equal(user.form, null);
  assert.deepEqual(user.types, ['normal']);
});

test('a new terrain lasts five turns and the same terrain again changes nothing', () => {
  const { battle } = duel();
  assert.equal(setTerrain(battle, 'grassy', null), true);
  assert.equal(battle.field.terrain, 'grassy');
  assert.equal(battle.field.terrainTurns, 5);
  battle.field.terrainTurns = 2;
  battle.events = [];
  assert.equal(setTerrain(battle, 'grassy', null), false);
  assert.equal(battle.field.terrainTurns, 2);
  assert.deepEqual(battle.events, []);
});

test('clearing the terrain with none on the field announces nothing', () => {
  const { battle } = duel();
  clearTerrain(battle);
  assert.deepEqual(battle.events, []);
});

test('clearing screens tells whether there was any screen to clear', () => {
  const { battle } = duel();
  assert.equal(clearScreens(battle, 0, 'defog'), false);
  setScreen(battle, 0, 'reflect');
  assert.equal(clearScreens(battle, 0, 'defog'), true);
  assert.deepEqual(battle.sides[0].screens, {});
});

test('Toxic Spikes stack up to two layers and announce each one', () => {
  const { battle } = duel();
  assert.equal(addToxicSpikes(battle, 1), true);
  assert.equal(addToxicSpikes(battle, 1), true);
  assert.equal(addToxicSpikes(battle, 1), false);
  assert.equal(battle.sides[1].toxicSpikes, 2);
  assert.deepEqual(battle.events, [
    { type: 'hazard', side: 1, layers: 1 },
    { type: 'hazard', side: 1, layers: 2 },
  ]);
});
