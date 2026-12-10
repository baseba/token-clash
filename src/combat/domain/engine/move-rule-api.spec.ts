import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from '../battle-types.js';
import { createBattle, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, moves: string[] = ['splash']): any => ({ id, finalID: 143, baseID: 143, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const duel = (mine: any[]) => createBattle({ id: 'move-rule-api', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: mine }, { trainerId: 'b', name: 'B', entries: [mon('rival')] }] });
const playTurn = (battle: BattleState, key: string): BattleEvent[] => {
  const user = battle.sides[0].team[battle.sides[0].slots[0].fighter];
  const index = user.moves.findIndex((move) => move.key === key);
  assert.notEqual(index, -1, key);
  submit(battle, 0, { type: 'move', move: index });
  return submit(battle, 1, { type: 'move', move: 0 }) ?? [];
};
const failedFor = (events: BattleEvent[], reason: string) => events.some((event) => event.type === 'nothing' && event.side === 0 && event.reason === reason);

test('Baton Pass hands the lasting effects of its user to the fighter that comes in', () => {
  const battle = duel([mon('passer', ['baton-pass']), mon('bench')]);
  battle.sides[0].team[0].volatiles.aquaRing = true;
  playTurn(battle, 'baton-pass');
  assert.equal(battle.sides[0].slots[0].fighter, 1);
  assert.equal(battle.sides[0].team[1].volatiles.aquaRing, true);
});

test('Healing Wish with nobody on the bench fails and its user stays up', () => {
  const battle = duel([mon('wisher', ['healing-wish'])]);
  const wisher = battle.sides[0].team[0];
  assert.ok(failedFor(playTurn(battle, 'healing-wish'), 'noBench'));
  assert.equal(wisher.hp, wisher.stats.hp);
});

test('Revival Blessing brings back one fainted fighter at random with half its HP and no status', () => {
  const battle = duel([mon('blesser', ['revival-blessing']), mon('first'), mon('second')]);
  const [, first, second] = battle.sides[0].team;
  for (const fallen of [first, second]) Object.assign(fallen, { hp: 0, fainted: true, status: { kind: 'psn', turns: 0 } });
  battle.random = () => 0.6;
  const events = playTurn(battle, 'revival-blessing');
  const half = Math.floor(second.stats.hp / 2);
  assert.ok(events.some((event) => event.type === 'revive' && event.side === 0 && event.index === 2 && event.hp === half));
  assert.deepEqual([second.hp, second.fainted, second.status], [half, false, null]);
  assert.equal(first.hp, 0);
});

test('Revival Blessing with nobody fainted fails', () => {
  const battle = duel([mon('blesser', ['revival-blessing']), mon('bench')]);
  assert.ok(failedFor(playTurn(battle, 'revival-blessing'), 'noFainted'));
});

test('Swallow gives back the defenses Stockpile raised and ends the stockpile', () => {
  const battle = duel([mon('glutton', ['stockpile', 'swallow'])]);
  const glutton = battle.sides[0].team[0];
  playTurn(battle, 'stockpile');
  playTurn(battle, 'stockpile');
  assert.deepEqual([glutton.boosts.def, glutton.boosts.sdef], [2, 2]);
  const events = playTurn(battle, 'swallow');
  assert.deepEqual([glutton.boosts.def, glutton.boosts.sdef], [0, 0]);
  assert.equal(glutton.volatiles.stockpile, undefined);
  assert.ok(events.some((event) => event.type === 'volatileEnd' && event.side === 0 && event.kind === 'stockpile'));
});
