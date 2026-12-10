import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../battle.js';
import { moveData } from '../moves.js';
import { rng } from '../../../shared/domain/random.js';
import { addVolatile, boost, setStatus, setWeather } from './ability-engine.js';
import { clearHazards, clearToxicSpikes, statusImmune, typeEffectiveness, weatherFor } from './effects.js';
import { fighterAt } from './state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: ['splash'], moveset: ['splash'] });
const duel = (mine = 143, theirs = 143) => {
  const battle = createBattle({ id: 'effects', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('mine', mine)] }, { trainerId: 'b', name: 'B', entries: [mon('theirs', theirs)] }] });
  return { battle, user: battle.sides[0].team[0], rival: battle.sides[1].team[0] };
};

test('Mist blocks the drops a rival causes but lets its raises through', () => {
  const { battle, user, rival } = duel();
  battle.sides[1].conds.mist = 5;
  assert.deepEqual(boost(battle, rival, { atk: -1, def: 2 }, user), { def: 2 });
  assert.equal(rival.boosts.atk, 0);
});

test('a pure Flying type that roosts defends as a Normal type for the turn', () => {
  const { battle, user, rival } = duel(143, 641);
  rival.volatiles.roost = battle.turn;
  const inUse = (id: string): any => ({ ...moveData(id), slot: 0 });
  assert.equal(typeEffectiveness(battle, inUse('karate-chop'), user, rival), 2);
  assert.equal(typeEffectiveness(battle, inUse('shadow-ball'), user, rival), 0);
});

test('Flying Press adds its Flying type to its Fighting type', () => {
  const { battle, user, rival } = duel(143, 68);
  assert.equal(typeEffectiveness(battle, { ...moveData('flying-press'), slot: 0 } as any, user, rival), 2);
});

test('a fighter whose ability acts in the sun counts as under harsh sun with no weather on the field', () => {
  const { battle, user, rival } = duel();
  user.ability = 'mega-sol';
  assert.equal(weatherFor(battle, user), 'harshsun');
  assert.equal(weatherFor(battle, rival), null);
});

test('Electric Terrain keeps a grounded fighter from falling asleep', () => {
  const { battle, user } = duel();
  battle.field.terrain = 'electric';
  assert.equal(statusImmune(battle, user, 'slp', null), true);
  assert.equal(statusImmune(battle, user, 'par', null), false);
});

test('nobody falls asleep while a fighter on the field is in an uproar', () => {
  const { battle, user, rival } = duel();
  user.volatiles.uproar = true;
  assert.equal(setStatus(battle, rival, 'slp', user), false);
  assert.equal(rival.status, null);
});

test('a fainted fighter takes no new volatile', () => {
  const { battle, rival } = duel();
  rival.hp = 0;
  assert.equal(addVolatile(battle, rival, 'confusion'), false);
  assert.equal(rival.volatiles.confusion, undefined);
});

test('Leech Seed with no seeder drains into the slot right across from its target', () => {
  const entries = [mon('a', 143), mon('b', 143)];
  const battle = createBattle({ id: 'seed', slots: 2, random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries }, { trainerId: 'b', name: 'B', entries: [mon('c', 143), mon('d', 143)] }] });
  const target = fighterAt(battle, { side: 1, slot: 1 });
  assert.equal(addVolatile(battle, target, 'leechseed', null), true);
  assert.deepEqual(target.volatiles.leechSeed, { side: 0, slot: 1 });
});

test('a primal weather only gives way to another primal weather', () => {
  const { battle } = duel();
  assert.equal(setWeather(battle, 'heavyrain', null), true);
  assert.equal(setWeather(battle, 'sun', null), false);
  assert.equal(battle.field.weather, 'heavyrain');
  assert.equal(setWeather(battle, 'harshsun', null), true);
  assert.equal(battle.field.weather, 'harshsun');
});

test('clearing hazards removes every layer and kind from the side and announces each', () => {
  const { battle } = duel();
  Object.assign(battle.sides[0], { toxicSpikes: 2, hazards: { spikes: 3, stealthrock: true, stickyweb: true } });
  battle.events = [];
  assert.equal(clearHazards(battle, 0), true);
  assert.deepEqual(battle.sides[0].hazards, { spikes: 0, stealthrock: false, stickyweb: false });
  assert.equal(battle.sides[0].toxicSpikes, 0);
  assert.deepEqual(battle.events, [
    { type: 'hazardEnd', side: 0 },
    { type: 'sideEnd', side: 0, kind: 'spikes' },
    { type: 'sideEnd', side: 0, kind: 'stealthrock' },
    { type: 'sideEnd', side: 0, kind: 'stickyweb' },
  ]);
  assert.equal(clearHazards(battle, 0), false);
  assert.equal(clearToxicSpikes(battle, 0), false);
});

test('clearing hazards from a side that only has Toxic Spikes still counts as clearing something', () => {
  const { battle } = duel();
  battle.sides[0].toxicSpikes = 1;
  assert.equal(clearHazards(battle, 0), true);
});
