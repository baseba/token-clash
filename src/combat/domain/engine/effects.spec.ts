import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleFighter, BattleState } from '../battle-types.js';
import { createBattle } from '../battle.js';
import { moveData } from '../moves.js';
import { rng } from '../../../shared/domain/random.js';
import { addVolatile, boost, setStatus, setWeather } from './ability-engine.js';
import { clearHazards, clearScreens, clearToxicSpikes, currentWeather, grounded, hurt, setScreen, statusImmune, typeEffectiveness, weatherFor } from './effects.js';
import { fighterAt } from './state.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: ['splash'], moveset: ['splash'] });
const inUse = (id: string): any => ({ ...moveData(id), slot: 0 });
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
  assert.equal(typeEffectiveness(battle, inUse('karate-chop'), user, rival), 2);
  assert.equal(typeEffectiveness(battle, inUse('shadow-ball'), user, rival), 0);
});

test('Flying Press adds its Flying type to its Fighting type', () => {
  const { battle, user, rival } = duel(143, 68);
  assert.equal(typeEffectiveness(battle, inUse('flying-press'), user, rival), 2);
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


test('a fainted fighter neither changes its stats nor announces a change', () => {
  const { battle, rival } = duel();
  rival.hp = 0;
  battle.events = [];
  assert.deepEqual(boost(battle, rival, { atk: 1 }), {});
  assert.equal(rival.boosts.atk, 0);
  assert.deepEqual(battle.events, []);
});

test('Mist lets a fighter lower its own stats and lets a drop with no source through', () => {
  const { battle, rival } = duel();
  battle.sides[1].conds.mist = 5;
  assert.deepEqual(boost(battle, rival, { def: -1 }, rival), { def: -1 });
  assert.deepEqual(boost(battle, rival, { spd: -1 }, null), { spd: -1 });
});

test('Rattled speeds up when intimidated even if its Attack cannot drop any further', () => {
  const { battle, user, rival } = duel();
  rival.ability = 'rattled';
  rival.boosts.atk = -6;
  boost(battle, rival, { atk: -1 }, user, { effect: 'intimidate' });
  assert.equal(rival.boosts.spd, 1);
});

test('Smack Down, Ingrain and Gravity each pull a Flying type down to the ground', () => {
  const pins: [string, (battle: BattleState, fighter: BattleFighter) => void][] = [
    ['smack down', (_battle, fighter) => (fighter.volatiles.smackedDown = true)],
    ['ingrain', (_battle, fighter) => (fighter.volatiles.ingrain = true)],
    ['gravity', (battle) => (battle.field.rooms.gravity = 5)],
  ];
  for (const [name, pin] of pins) {
    const { battle, rival } = duel(143, 641);
    assert.equal(grounded(battle, rival), false, name);
    pin(battle, rival);
    assert.equal(grounded(battle, rival), true, name);
  }
});

test('Levitate keeps a fighter off the ground', () => {
  const { battle, rival } = duel();
  assert.equal(grounded(battle, rival), true);
  rival.ability = 'levitate';
  assert.equal(grounded(battle, rival), false);
});

test('a dual-type Flying fighter that roosts defends with its other type alone', () => {
  const { battle, user, rival } = duel(143, 6);
  assert.equal(typeEffectiveness(battle, inUse('earthquake'), user, rival), 0);
  rival.volatiles.roost = battle.turn;
  assert.equal(typeEffectiveness(battle, inUse('earthquake'), user, rival), 2);
});

test('Cloud Nine and Air Lock each hide the weather while their holder is on the field', () => {
  for (const ability of ['cloud-nine', 'air-lock']) {
    const { battle, rival } = duel();
    battle.field.weather = 'rain';
    assert.equal(currentWeather(battle), 'rain', ability);
    rival.ability = ability;
    assert.equal(currentWeather(battle), null, ability);
  }
});

test('a Fire type cannot be burned but can still be paralyzed', () => {
  const { battle, rival } = duel(143, 77);
  assert.equal(statusImmune(battle, rival, 'brn', null), true);
  assert.equal(statusImmune(battle, rival, 'par', null), false);
});

test('an Ice type cannot be frozen, and harsh sun keeps anyone from freezing', () => {
  const { battle, user, rival } = duel(143, 131);
  assert.equal(statusImmune(battle, rival, 'frz', null), true);
  assert.equal(statusImmune(battle, rival, 'par', null), false);
  assert.equal(statusImmune(battle, user, 'frz', null), false);
  battle.field.weather = 'sun';
  assert.equal(statusImmune(battle, user, 'frz', null), true);
});

test('Poison and Steel types cannot be poisoned unless Corrosion inflicts it', () => {
  for (const speciesId of [89, 208]) {
    const { battle, user, rival } = duel(143, speciesId);
    user.ability = null;
    assert.equal(statusImmune(battle, rival, 'psn', null), true, `#${speciesId} with no source`);
    assert.equal(statusImmune(battle, rival, 'tox', user), true, `#${speciesId} against a plain foe`);
    user.ability = 'corrosion';
    assert.equal(statusImmune(battle, rival, 'tox', user), false, `#${speciesId} against Corrosion`);
  }
});

test('Misty Terrain shields a grounded fighter from status but not a Flying type', () => {
  const { battle, user, rival } = duel(143, 641);
  battle.field.terrain = 'misty';
  assert.equal(statusImmune(battle, user, 'par', null), true);
  assert.equal(statusImmune(battle, rival, 'par', null), false);
});

test('a fainted fighter takes no status', () => {
  const { battle, user, rival } = duel();
  rival.hp = 0;
  assert.equal(setStatus(battle, rival, 'par', user), false);
  assert.equal(rival.status, null);
});

test('Safeguard blocks the statuses a foe inflicts but not self-inflicted or sourceless ones', () => {
  const { battle, user, rival } = duel();
  rival.ability = null;
  battle.sides[1].conds.safeguard = 5;
  assert.equal(setStatus(battle, rival, 'par', user), false);
  assert.equal(rival.status, null);
  assert.equal(setStatus(battle, rival, 'slp', rival), true);
  rival.status = null;
  assert.equal(setStatus(battle, rival, 'brn', null), true);
});

test('an uproar lets statuses other than sleep through', () => {
  const { battle, user, rival } = duel();
  user.volatiles.uproar = true;
  assert.equal(setStatus(battle, rival, 'par', user), true);
  assert.equal(rival.status?.kind, 'par');
});

test('an ability that blocks a status makes inflicting it fail', () => {
  const { battle, user, rival } = duel();
  rival.ability = 'insomnia';
  assert.equal(setStatus(battle, rival, 'slp', user), false);
  assert.equal(rival.status, null);
});

test('sleep lasts one to three turns by the roll and other statuses keep no count', () => {
  for (const [roll, turns] of [[0, 1], [0.99, 3]]) {
    const { battle, user, rival } = duel();
    battle.random = () => roll;
    setStatus(battle, rival, 'slp', user);
    assert.deepEqual(rival.status, { kind: 'slp', turns }, `roll ${roll}`);
  }
  const { battle, user, rival } = duel();
  battle.random = () => 0.99;
  setStatus(battle, rival, 'par', user);
  assert.deepEqual(rival.status, { kind: 'par', turns: 0 });
});

test('Poison Puppeteer confuses the foes it poisons but not itself', () => {
  const { battle, user, rival } = duel();
  user.ability = 'poison-puppeteer';
  rival.ability = null;
  setStatus(battle, rival, 'psn', user);
  assert.ok(rival.volatiles.confusion);
  setStatus(battle, user, 'psn', user);
  assert.equal(user.status?.kind, 'psn');
  assert.equal(user.volatiles.confusion, undefined);
});

test('a confused fighter cannot be confused again but still takes other volatiles', () => {
  const { battle, rival } = duel();
  rival.volatiles.confusion = 3;
  assert.equal(addVolatile(battle, rival, 'confusion'), false);
  assert.equal(rival.volatiles.confusion, 3);
  assert.equal(addVolatile(battle, rival, 'tarshot'), true);
});

test('Attract with no one behind it fails', () => {
  const { battle, rival } = duel();
  rival.gender = 'female';
  assert.equal(addVolatile(battle, rival, 'attract', null), false);
  assert.equal(rival.volatiles.attract, undefined);
});

test('Disable records the move for four turns and names it, and needs a move and a fighter not yet disabled', () => {
  const { battle, user, rival } = duel();
  const move = { key: 'splash', name: 'Splash' };
  assert.equal(addVolatile(battle, rival, 'disable', user), false);
  assert.equal(rival.volatiles.disabled, undefined);
  battle.events = [];
  assert.equal(addVolatile(battle, rival, 'disable', user, { move }), true);
  assert.deepEqual(rival.volatiles.disabled, { key: 'splash', name: 'Splash', turns: 4 });
  assert.deepEqual(battle.events, [{ type: 'volatile', side: 1, name: rival.name, kind: 'disable', move: 'Splash' }]);
  assert.equal(addVolatile(battle, rival, 'disable', user, { move: { key: 'tackle', name: 'Tackle' } }), false);
  assert.equal(rival.volatiles.disabled.key, 'splash');
});

test('only Disable keeps the move it is given', () => {
  const { battle, user, rival } = duel();
  battle.events = [];
  assert.equal(addVolatile(battle, rival, 'perish', user, { move: { key: 'splash', name: 'Splash' } }), true);
  assert.equal(rival.volatiles.disabled, undefined);
  assert.equal(rival.volatiles.perish, 4);
  assert.deepEqual(battle.events, [{ type: 'volatile', side: 1, name: rival.name, kind: 'perish' }]);
});

test('a Perish Song count already running is not restarted, and does not block other volatiles', () => {
  const { battle, rival } = duel();
  rival.volatiles.perish = 2;
  assert.equal(addVolatile(battle, rival, 'perish'), false);
  assert.equal(rival.volatiles.perish, 2);
  assert.equal(addVolatile(battle, rival, 'tarshot'), true);
});

test('Leech Seed fails on a Grass type and on a fighter already seeded', () => {
  const grass = duel(143, 1);
  assert.equal(addVolatile(grass.battle, grass.rival, 'leechseed', grass.user), false);
  assert.equal(grass.rival.volatiles.leechSeed, undefined);
  const seeded = duel();
  seeded.rival.volatiles.leechSeed = { side: 1, slot: 0 };
  assert.equal(addVolatile(seeded.battle, seeded.rival, 'leechseed', seeded.user), false);
  assert.deepEqual(seeded.rival.volatiles.leechSeed, { side: 1, slot: 0 });
});

test('Tar Shot does not stack, and does not block other volatiles', () => {
  const { battle, rival } = duel();
  rival.volatiles.tarShot = true;
  battle.events = [];
  assert.equal(addVolatile(battle, rival, 'tarshot'), false);
  assert.deepEqual(battle.events, []);
  assert.equal(addVolatile(battle, rival, 'confusion'), true);
});

test('an ability that blocks a volatile makes adding it fail', () => {
  const { battle, user, rival } = duel();
  rival.ability = 'own-tempo';
  assert.equal(addVolatile(battle, rival, 'confusion', user), false);
  assert.equal(rival.volatiles.confusion, undefined);
});

test('a fainted fighter takes no more damage', () => {
  const { battle, rival } = duel();
  rival.hp = 0;
  battle.events = [];
  assert.equal(hurt(battle, rival, 10, 'sand'), 0);
  assert.equal(rival.hp, 0);
  assert.deepEqual(battle.events, []);
});

test('Delta Stream only gives way to another primal weather', () => {
  const { battle } = duel();
  assert.equal(setWeather(battle, 'winds', null), true);
  assert.equal(battle.field.weatherTurns, Infinity);
  assert.equal(setWeather(battle, 'rain', null), false);
  assert.equal(battle.field.weather, 'winds');
});

test('Aurora Veil goes up only in hail or snow, and clearing screens takes it down', () => {
  for (const weather of ['hail', 'snow'] as const) {
    const { battle } = duel();
    battle.field.weather = weather;
    assert.equal(setScreen(battle, 0, 'auroraveil'), true, weather);
    battle.events = [];
    assert.equal(clearScreens(battle, 0, 'defog'), true, weather);
    assert.deepEqual(battle.events, [{ type: 'screenEnd', side: 0, screen: 'auroraveil', cause: 'defog' }], weather);
  }
  const { battle } = duel();
  assert.equal(setScreen(battle, 0, 'auroraveil'), false);
});

test('Magic Guard blocks indirect damage but not a confused fighter hitting itself', () => {
  const { battle, rival } = duel();
  rival.ability = 'magic-guard';
  assert.equal(hurt(battle, rival, 10, 'sand'), 0);
  assert.equal(hurt(battle, rival, 10, 'confusion'), 10);
});
