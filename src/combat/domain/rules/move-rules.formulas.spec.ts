import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVE_RULES } from './move-rules.js';

const ruleApi = (roll = 0): any => ({ random: () => roll, speed: (fighter: any) => fighter.speed });
const fixedDamage = (move: string, user: any, target: any = {}, roll = 0) => MOVE_RULES[move].damage?.(ruleApi(roll), user, target, {} as any);
const powerOf = (move: string, user: any, target: any = {}, used: any = {}) => MOVE_RULES[move].power?.(ruleApi(), user, target, used);

for (const move of ['natures-madness', 'ruination']) {
  test(`${move} takes half of the target's current HP, and at least 1`, () => {
    assert.equal(fixedDamage(move, {}, { hp: 151 }), 75);
    assert.equal(fixedDamage(move, {}, { hp: 1 }), 1);
  });
}

test('Endeavor brings the target down to the HP of its user, and fails when the target has no more HP than the user', () => {
  assert.equal(fixedDamage('endeavor', { hp: 30 }, { hp: 100 }), 70);
  assert.equal(fixedDamage('endeavor', { hp: 30 }, { hp: 30 }), null);
});

test('Psywave deals between half and one and a half times the level of its user, and at least 1', () => {
  assert.equal(fixedDamage('psywave', { level: 50 }, {}, 0), 25);
  assert.equal(fixedDamage('psywave', { level: 50 }, {}, 0.999), 75);
  assert.equal(fixedDamage('psywave', { level: 1 }, {}, 0), 1);
});

test('Counter returns double the physical damage the target dealt this turn, and nothing for any other hit', () => {
  const target = {};
  const bystander = {};
  const hitBy = (by: unknown, physical: boolean) => ({ turnHit: { by, physical, special: !physical, amount: 40 } });
  assert.equal(fixedDamage('counter', hitBy(target, true), target), 80);
  assert.equal(fixedDamage('counter', {}, target), null);
  assert.equal(fixedDamage('counter', hitBy(bystander, true), target), null);
  assert.equal(fixedDamage('counter', hitBy(target, false), target), null);
});

test('Mirror Coat returns double the special damage the target dealt this turn, and nothing for any other hit', () => {
  const target = {};
  const hitBy = (by: unknown, physical: boolean) => ({ turnHit: { by, physical, special: !physical, amount: 40 } });
  assert.equal(fixedDamage('mirror-coat', hitBy(target, false), target), 80);
  assert.equal(fixedDamage('mirror-coat', hitBy(target, true), target), null);
  assert.equal(fixedDamage('mirror-coat', {}, target), null);
});

for (const move of ['metal-burst', 'comeuppance']) {
  test(`${move} returns one and a half times any damage the target dealt this turn`, () => {
    const target = {};
    assert.equal(fixedDamage(move, { turnHit: { by: target, physical: true, special: false, amount: 41 } }, target), 61);
    assert.equal(fixedDamage(move, { turnHit: { by: {}, physical: true, special: false, amount: 41 } }, target), null);
    assert.equal(fixedDamage(move, {}, target), null);
  });
}

for (const [move, strongest] of [['crush-grip', 120], ['wring-out', 120], ['hard-press', 100]] as const) {
  test(`${move} hits harder the more HP the target has left, and has at least 1 power`, () => {
    assert.equal(powerOf(move, {}, { hp: 300, stats: { hp: 300 } }), strongest);
    assert.equal(powerOf(move, {}, { hp: 150, stats: { hp: 300 } }), strongest / 2);
    assert.equal(powerOf(move, {}, { hp: 1, stats: { hp: 300 } }), 1);
  });
}

test('Gyro Ball hits harder the slower its user is than the target, up to 150', () => {
  assert.equal(powerOf('gyro-ball', { speed: 100 }, { speed: 200 }), 51);
  assert.equal(powerOf('gyro-ball', { speed: 10 }, { speed: 1000 }), 150);
  assert.equal(powerOf('gyro-ball', { speed: 0 }, { speed: 4 }), 101);
});

test('Trump Card hits harder the less PP it has left, and has 40 power when its user does not know it', () => {
  const byPp = [0, 1, 2, 3, 4, 10].map((pp) => powerOf('trump-card', { pp: { 'trump-card': pp } }, {}, { key: 'trump-card' }));
  assert.deepEqual(byPp, [200, 80, 60, 50, 40, 40]);
  assert.equal(powerOf('trump-card', { pp: {} }, {}, { key: 'trump-card' }), 40);
});

test('Punishment adds 20 power for every stage the target raised, up to 200', () => {
  const boosts = (changes: object) => ({ boosts: { atk: 0, def: 0, satk: 0, sdef: 0, spd: 0, acc: 0, eva: 0, ...changes } });
  assert.equal(powerOf('punishment', {}, boosts({})), 60);
  assert.equal(powerOf('punishment', {}, boosts({ atk: 2, def: 1, spd: -2 })), 120);
  assert.equal(powerOf('punishment', {}, boosts({ atk: 6, def: 6, spd: 6 })), 200);
});
