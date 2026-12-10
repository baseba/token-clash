import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from '../battle-types.js';
import { createBattle, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number, moves: string[]): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const duel = (mine: any, theirs: any, random: () => number = rng(1)) => createBattle({ id: 'use-move', random, sides: [{ trainerId: 'a', name: 'A', entries: [mine] }, { trainerId: 'b', name: 'B', entries: [theirs] }] });
const moveIndex = (battle: BattleState, sideIndex: number, key: string) => {
  const index = battle.sides[sideIndex].team[0].moves.findIndex((move) => move.key === key);
  assert.notEqual(index, -1, key);
  return index;
};
const playTurn = (battle: BattleState, mine: string, theirs: string, afterChoosing: () => void = () => {}): BattleEvent[] => {
  submit(battle, 0, { type: 'move', move: moveIndex(battle, 0, mine) });
  afterChoosing();
  return submit(battle, 1, { type: 'move', move: moveIndex(battle, 1, theirs) }) ?? [];
};
const failedFor = (events: BattleEvent[], reason: string) => events.some((event) => event.type === 'nothing' && event.side === 0 && event.reason === reason);
const damageTo = (events: BattleEvent[], sideIndex: number) => events.flatMap((event) => (event.type === 'damage' && event.side === sideIndex ? [event.amount] : []));

test('Burn Up fails if its user lost the Fire type after choosing it', () => {
  const battle = duel(mon('charizard', 6, ['burn-up']), mon('snorlax', 143, ['splash']));
  const charizard = battle.sides[0].team[0];
  assert.ok(failedFor(playTurn(battle, 'burn-up', 'splash', () => (charizard.types = ['flying'])), 'noType'));
});

test('Clangorous Soul fails if its user can no longer pay the HP it costs', () => {
  const battle = duel(mon('kommo-o', 784, ['clangorous-soul']), mon('snorlax', 143, ['splash']));
  const kommo = battle.sides[0].team[0];
  assert.ok(failedFor(playTurn(battle, 'clangorous-soul', 'splash', () => (kommo.hp = 10)), 'lowHp'));
  assert.equal(kommo.hp, 10);
});

test('Sleep Talk fails and says why if its user woke up after choosing it', () => {
  const battle = duel(mon('snorlax', 143, ['sleep-talk', 'tackle']), mon('rival', 143, ['splash']));
  const snorlax = battle.sides[0].team[0];
  snorlax.status = { kind: 'slp', turns: 3 };
  assert.ok(failedFor(playTurn(battle, 'sleep-talk', 'splash', () => (snorlax.status = null)), 'notAsleepSelf'));
});

test('Growth raises Attack and Special Attack by two stages under the sun', () => {
  const battle = duel(mon('venusaur', 3, ['growth']), mon('snorlax', 143, ['splash']));
  Object.assign(battle.field, { weather: 'sun', weatherTurns: 5 });
  playTurn(battle, 'growth', 'splash');
  const { atk, satk } = battle.sides[0].team[0].boosts;
  assert.deepEqual({ atk, satk }, { atk: 2, satk: 2 });
});

test('Magic Bounce sends a reflectable status move back to its user', () => {
  const battle = duel(mon('snorlax', 143, ['growl']), mon('espeon', 196, ['splash']));
  battle.sides[1].team[0].ability = 'magic-bounce';
  const events = playTurn(battle, 'growl', 'splash');
  assert.ok(events.some((event) => event.type === 'ability' && event.side === 1 && event.note === 'bounce'));
  assert.equal(battle.sides[0].team[0].boosts.atk, -1);
  assert.equal(battle.sides[1].team[0].boosts.atk, 0);
});

test('Me First uses the move the rival chose with half again its power', () => {
  const steady = () => 0.99;
  const copied = duel(mon('pikachu', 25, ['me-first']), mon('snorlax', 143, ['tackle']), steady);
  const sixtyPower = duel(mon('pikachu', 25, ['covet']), mon('snorlax', 143, ['tackle']), steady);
  const boosted = damageTo(playTurn(copied, 'me-first', 'tackle'), 1);
  assert.equal(boosted.length, 1);
  assert.deepEqual(boosted, damageTo(playTurn(sixtyPower, 'covet', 'tackle'), 1));
});
