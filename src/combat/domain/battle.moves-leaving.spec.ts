import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from './battle-types.js';
import { createBattle, submit } from './battle.js';
import { rng } from '../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, moves: string[] = ['splash'], species = 143, abilityChoice = 'thick-fat'): any => ({ id, finalID: species, baseID: species, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, abilityChoice });
const duel = (mine: any[], theirs: any[] = [mon('rival')]) =>
  createBattle({ id: 'leaving', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: mine }, { trainerId: 'b', name: 'B', entries: theirs }] });
const playTurn = (battle: BattleState, key: string): BattleEvent[] => {
  const user = battle.sides[0].team[battle.sides[0].slots[0].fighter];
  const index = user.moves.findIndex((move) => move.key === key);
  assert.notEqual(index, -1, key);
  submit(battle, 0, { type: 'move', move: index });
  return submit(battle, 1, { type: 'move', move: 0 }) ?? [];
};
const failures = (events: BattleEvent[]) => events.filter((event) => event.type === 'nothing' && event.side === 0);
const onField = (battle: BattleState, sideIndex: number) => battle.sides[sideIndex].slots[0].fighter;

test('Wish announces itself on the side of its user, with the name of the wisher', () => {
  const battle = duel([mon('wisher', ['wish'])]);
  const events = playTurn(battle, 'wish');
  assert.ok(events.some((event) => event.type === 'sideStart' && event.side === 0 && event.kind === 'wish' && event.name === battle.sides[0].team[0].name));
});

test('Splash says that nothing happened, with its own reason', () => {
  const events = playTurn(duel([mon('splasher')]), 'splash');
  assert.deepEqual(failures(events).map((event) => event.type === 'nothing' && event.reason), ['splash']);
});

for (const move of ['baton-pass', 'teleport']) {
  test(`${move} switches its user out without saying it failed, and fails with nobody on the bench`, () => {
    const battle = duel([mon('leaver', [move]), mon('bench')]);
    const events = playTurn(battle, move);
    assert.equal(onField(battle, 0), 1);
    assert.deepEqual(failures(events), []);
    const alone = duel([mon('leaver', [move])]);
    assert.deepEqual(failures(playTurn(alone, move)).map((event) => event.type === 'nothing' && event.reason), ['noBench']);
    assert.equal(onField(alone, 0), 0);
  });
}

test('Shed Tail costs half of the max HP, rounded up, even through Magic Guard, and leaves a quarter-HP substitute behind', () => {
  const battle = duel([mon('tail', ['shed-tail'], 36, 'magic-guard'), mon('bench')]);
  const tail = battle.sides[0].team[0];
  tail.stats.hp = 201;
  tail.hp = 201;
  const events = playTurn(battle, 'shed-tail');
  assert.ok(events.some((event) => event.type === 'hurt' && event.side === 0 && event.cause === 'cost' && event.amount === 101));
  assert.equal(tail.hp, 100);
  assert.equal(onField(battle, 0), 1);
  assert.equal(battle.sides[0].team[1].volatiles.substitute, 50);
  assert.deepEqual(failures(events), []);
});

test('Shed Tail fails when its user has no more than half of its HP, and with nobody on the bench', () => {
  const battle = duel([mon('tail', ['shed-tail']), mon('bench')]);
  const tail = battle.sides[0].team[0];
  tail.stats.hp = 201;
  tail.hp = 101;
  assert.deepEqual(failures(playTurn(battle, 'shed-tail')).map((event) => event.type === 'nothing' && event.reason), ['lowHp']);
  assert.deepEqual([tail.hp, onField(battle, 0)], [101, 0]);
  const alone = duel([mon('tail', ['shed-tail'])]);
  assert.deepEqual(failures(playTurn(alone, 'shed-tail')).map((event) => event.type === 'nothing' && event.reason), ['noBench']);
});

test('Parting Shot lowers the Attack and Special Attack of the target and then switches its user out', () => {
  const battle = duel([mon('shooter', ['parting-shot']), mon('bench')]);
  const events = playTurn(battle, 'parting-shot');
  const rival = battle.sides[1].team[0];
  assert.deepEqual([rival.boosts.atk, rival.boosts.satk], [-1, -1]);
  assert.equal(onField(battle, 0), 1);
  assert.deepEqual(failures(events), []);
});

test('Parting Shot keeps its user in when no stat of the target can drop', () => {
  const battle = duel([mon('shooter', ['parting-shot']), mon('bench')]);
  Object.assign(battle.sides[1].team[0].boosts, { atk: -6, satk: -6 });
  const events = playTurn(battle, 'parting-shot');
  assert.equal(onField(battle, 0), 0);
  assert.equal(failures(events).length, 1);
});

test('Parting Shot with nobody on the bench still lowers the stats of the target', () => {
  const battle = duel([mon('shooter', ['parting-shot'])]);
  const events = playTurn(battle, 'parting-shot');
  assert.deepEqual([battle.sides[1].team[0].boosts.atk, battle.sides[1].team[0].boosts.satk], [-1, -1]);
  assert.deepEqual(failures(events), []);
  assert.equal(onField(battle, 0), 0);
  assert.ok(!events.some((event) => event.type === 'switchOut'));
  assert.equal(battle.sides[0].team[0].volatiles.switchNow, undefined);
});

for (const move of ['roar', 'whirlwind']) {
  test(`${move} drags in a fighter from the bench of the target, and fails when the target has nobody there`, () => {
    const battle = duel([mon('roarer', [move])], [mon('rival'), mon('rival bench')]);
    assert.deepEqual(failures(playTurn(battle, move)), []);
    assert.equal(onField(battle, 1), 1);
    const alone = duel([mon('roarer', [move])]);
    assert.deepEqual(failures(playTurn(alone, move)).map((event) => event.type === 'nothing' && event.reason), ['noBench']);
  });
}
