import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from './battle.js';
import { moveData } from './moves.js';
import { rng } from '../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let count = 0;
const mon = (finalID: number, moves: string[], extra: Record<string, unknown> = {}): any => ({ id: `m${count++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const battle = (first: any, second: any, seed = 1) => createBattle({ id: 'x', random: rng(seed), sides: [{ trainerId: 'a', name: 'A', entries: [first].flat() }, { trainerId: 'b', name: 'B', entries: [second].flat() }] });
const active = (battleState: any, side: number) => battleState.sides[side].team[battleState.sides[side].slots[0].fighter];
const slotOf = (battleState: any, side: number, move: string) => active(battleState, side).moves.findIndex((known: any) => known.key === move);
const turn = (battleState: any, mine: string, theirs: string): any[] => {
  submit(battleState, 0, { type: 'move', move: slotOf(battleState, 0, mine) });
  return submit(battleState, 1, { type: 'move', move: slotOf(battleState, 1, theirs) }) ?? [];
};
const dealt = (events: any[], side: number) => events.filter((event) => event.type === 'damage' && event.side === side).reduce((sum, event) => sum + event.amount, 0);
const failed = (events: any[], side: number) => events.find((event) => event.type === 'nothing' && event.side === side);
const calledMoves = (events: any[], side: number) => events.filter((event) => event.type === 'move' && event.side === side && event.called).map((event) => event.key);
const snorlax = (moves = ['splash']) => mon(143, moves, { abilityChoice: 'thick-fat' });
const charizard = (moves: string[]) => mon(6, moves, { abilityChoice: 'blaze' });

test('Mirror Coat returns double the special damage it took that turn, and fails after a physical hit', () => {
  const events = turn(battle(snorlax(['mirror-coat']), charizard(['water-gun'])), 'mirror-coat', 'water-gun');
  assert.ok(dealt(events, 0) > 0);
  assert.equal(dealt(events, 1), dealt(events, 0) * 2);
  const physical = turn(battle(snorlax(['mirror-coat']), charizard(['tackle'])), 'mirror-coat', 'tackle');
  assert.ok(dealt(physical, 0) > 0);
  assert.ok(failed(physical, 0));
  assert.equal(dealt(physical, 1), 0);
});

for (const move of ['metal-burst', 'comeuppance']) {
  test(`${move} returns one and a half times the damage it took that turn, and fails before being hit`, () => {
    const events = turn(battle(snorlax([move]), charizard(['tackle'])), move, 'tackle');
    assert.ok(dealt(events, 0) > 0);
    assert.equal(dealt(events, 1), Math.floor(dealt(events, 0) * 1.5));
    const first = turn(battle(charizard([move]), snorlax(['tackle'])), move, 'tackle');
    assert.ok(failed(first, 0));
    assert.equal(dealt(first, 1), 0);
  });
}

test('Bide waits two turns and then returns double the damage it took', () => {
  const battleState = battle(snorlax(['bide']), charizard(['tackle']));
  const first = turn(battleState, 'bide', 'tackle');
  assert.ok(first.some((event) => event.type === 'volatile' && event.side === 0 && event.kind === 'bide'));
  assert.equal(dealt(first, 1), 0);
  assert.equal(failed(first, 0), undefined);
  const second = turn(battleState, 'bide', 'tackle');
  assert.ok(second.some((event) => event.type === 'bide' && event.side === 0));
  assert.equal(dealt(second, 1), 0);
  assert.equal(failed(second, 0), undefined);
  const third = turn(battleState, 'bide', 'tackle');
  assert.equal(dealt(third, 1), 2 * (dealt(first, 0) + dealt(second, 0)));
});

test('Bide that took no damage fails when it lets go', () => {
  const battleState = battle(snorlax(['bide']), charizard(['splash']));
  turn(battleState, 'bide', 'splash');
  turn(battleState, 'bide', 'splash');
  const events = turn(battleState, 'bide', 'splash');
  assert.ok(failed(events, 0));
  assert.equal(dealt(events, 1), 0);
});

test('Bide started right after a copied Rollout still stores damage for two turns', () => {
  const battleState = battle(snorlax(['copycat', 'bide']), charizard(['rollout']));
  battleState.random = () => 0.5;
  turn(battleState, 'copycat', 'rollout');
  const events = turn(battleState, 'bide', 'rollout');
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 0 && event.kind === 'bide'));
  assert.equal(failed(events, 0), undefined);
});

test('Sleep Talk fails if the user wakes up as it moves, and works for Comatose while awake', () => {
  const waking = battle(snorlax(['sleep-talk', 'tackle']), charizard(['splash']));
  active(waking, 0).status = { kind: 'slp', turns: 1 };
  const events = turn(waking, 'sleep-talk', 'splash');
  assert.equal(failed(events, 0)?.reason, 'notAsleepSelf');
  assert.equal(dealt(events, 1), 0);
  const komala = turn(battle(mon(775, ['sleep-talk', 'tackle'], { abilityChoice: 'comatose' }), charizard(['splash'])), 'sleep-talk', 'splash');
  assert.deepEqual(calledMoves(komala, 0), ['tackle']);
});

for (const uncallable of ['meteor-beam', 'bide']) {
  test(`Sleep Talk fails when its only other move is ${uncallable}, which it cannot call`, () => {
    assert.equal(moveData(uncallable)?.supported, true);
    const battleState = battle(snorlax(['sleep-talk', uncallable]), charizard(['splash']));
    active(battleState, 0).status = { kind: 'slp', turns: 3 };
    const events = turn(battleState, 'sleep-talk', 'splash');
    assert.ok(failed(events, 0));
    assert.deepEqual(calledMoves(events, 0), []);
  });
}

test('Assist calls a teammate move, never its own, a charging one or one Assist cannot call', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const team = [charizard(['assist', 'tackle']), snorlax(['water-gun', 'solar-beam', 'protect'])];
    const events = turn(battle(team, snorlax(), seed), 'assist', 'splash');
    assert.deepEqual(calledMoves(events, 0), ['water-gun']);
    assert.ok(dealt(events, 1) > 0);
  }
  const nothingToCall = turn(battle([charizard(['assist']), snorlax(['protect'])], snorlax()), 'assist', 'splash');
  assert.ok(failed(nothingToCall, 0));
});

test('Copycat repeats the last move used in the battle and fails when there is none', () => {
  const battleState = battle(charizard(['copycat']), snorlax(['tackle']));
  const first = turn(battleState, 'copycat', 'tackle');
  assert.ok(failed(first, 0));
  const second = turn(battleState, 'copycat', 'tackle');
  assert.deepEqual(calledMoves(second, 0), ['tackle']);
});

test('Me First steals the foe attack with more power, but not a move Me First cannot copy', () => {
  const plain = dealt(turn(battle(charizard(['tackle']), snorlax(['tackle'])), 'tackle', 'tackle'), 1);
  const events = turn(battle(charizard(['me-first']), snorlax(['tackle'])), 'me-first', 'tackle');
  assert.deepEqual(calledMoves(events, 0), ['tackle']);
  assert.ok(dealt(events, 1) > plain);
  const refused = turn(battle(charizard(['me-first']), snorlax(['comeuppance'])), 'me-first', 'comeuppance');
  assert.ok(failed(refused, 0));
  assert.deepEqual(calledMoves(refused, 0), []);
});

test('Me First fails when the foe fainted before it moved', () => {
  const battleState = battle(snorlax(['me-first']), [charizard(['memento']), snorlax()]);
  const events = turn(battleState, 'me-first', 'memento');
  assert.ok(events.some((event) => event.type === 'faint' && event.side === 1));
  assert.ok(failed(events, 0));
  assert.deepEqual(calledMoves(events, 0), []);
});

test('Instruct makes the foe repeat its last move at once, and fails before it has moved', () => {
  const battleState = battle(charizard(['instruct']), snorlax(['tackle']));
  const first = turn(battleState, 'instruct', 'tackle');
  assert.ok(failed(first, 0));
  const second = turn(battleState, 'instruct', 'tackle');
  assert.deepEqual(calledMoves(second, 1), ['tackle']);
  assert.equal(second.filter((event) => event.type === 'damage' && event.side === 0).length, 2);
});
