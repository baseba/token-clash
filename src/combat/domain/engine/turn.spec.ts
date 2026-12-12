import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleFighter, BattleState } from '../battle-types.js';
import { type Action, createBattle, needsAction, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';
import { fighterAt } from './state.js';
import { forfeit, TURN_LIMIT } from './turn.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const entry = (id: string, finalID: number, moves: string[] = ['splash']): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });
const duel = (mine: any[], theirs: any[]) => createBattle({ id: 'turn', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: mine }, { trainerId: 'b', name: 'B', entries: theirs }] });
const active = (battle: BattleState, sideIndex: number) => fighterAt(battle, { side: sideIndex, slot: 0 });
const action = (battle: BattleState, sideIndex: number, choice: string | number): Action => {
  if (typeof choice === 'number') return { type: 'switch', to: choice };
  const index = active(battle, sideIndex).moves.findIndex((move) => move.key === choice);
  assert.notEqual(index, -1, choice);
  return { type: 'move', move: index };
};
const playTurn = (battle: BattleState, mine: string | number, theirs: string | number): BattleEvent[] => {
  const first = action(battle, 0, mine);
  const second = action(battle, 1, theirs);
  submit(battle, 0, first);
  return submit(battle, 1, second) ?? [];
};
const movedSides = (events: BattleEvent[]) => events.flatMap((event) => (event.type === 'move' ? [event.side] : []));
const indexOf = (events: BattleEvent[], type: string, sideIndex: number) => events.findIndex((event) => event.type === type && 'side' in event && event.side === sideIndex);
const withHp = (fighter: BattleFighter, hp: number, max: number) => Object.assign(fighter, { hp, stats: { ...fighter.stats, hp: max } });

test('the side that forfeits loses, whichever side it is', () => {
  for (const sideIndex of [0, 1]) {
    const battle = duel([entry('mine', 143)], [entry('theirs', 143)]);
    const events = forfeit(battle, sideIndex);
    assert.equal(battle.winner, 1 - sideIndex);
    assert.deepEqual(events.at(-1), { type: 'end', winner: 1 - sideIndex, reason: 'forfeit' });
  }
});

test('a fighter using Shell Trap or Focus Punch tightens its focus before anyone moves', () => {
  for (const move of ['shell-trap', 'focus-punch']) {
    const battle = duel([entry('focused', 143, [move])], [entry('rival', 143)]);
    const events = playTurn(battle, move, 'splash');
    const focus = events.findIndex((event) => event.type === 'focus' && event.side === 0 && event.key === move);
    assert.notEqual(focus, -1, move);
    assert.ok(focus < events.findIndex((event) => event.type === 'move'), move);
  }
});

test('a contact attack on a fighter charging Beak Blast burns the attacker', () => {
  const battle = duel([entry('charger', 143, ['beak-blast'])], [entry('rival', 143, ['tackle'])]);
  playTurn(battle, 'beak-blast', 'tackle');
  assert.equal(active(battle, 1).status?.kind, 'brn');
});

test('Stall makes its user move after a slower foe, on either side, and the order is put down to priority', () => {
  for (const stalling of [0, 1]) {
    const battle = duel([entry('mine', 143)], [entry('theirs', 143)]);
    active(battle, stalling).ability = 'stall';
    active(battle, stalling).stats.spd = 200;
    active(battle, 1 - stalling).stats.spd = 10;
    const events = playTurn(battle, 'splash', 'splash');
    assert.deepEqual(movedSides(events), [1 - stalling, stalling]);
    const first = events.find((event) => event.type === 'move');
    assert.equal(first?.type === 'move' && first.why, 'priority');
  }
});

test('under Trick Room the slower fighter moves first, on either side', () => {
  for (const slower of [0, 1]) {
    const battle = duel([entry('mine', 143)], [entry('theirs', 143)]);
    battle.field.rooms.trickroom = 5;
    active(battle, slower).stats.spd = 10;
    active(battle, 1 - slower).stats.spd = 200;
    assert.deepEqual(movedSides(playTurn(battle, 'splash', 'splash')), [slower, 1 - slower]);
  }
});

test('the last turn before the limit is still played, and the battle ends by the limit right after it', () => {
  const battle = duel([entry('mine', 143)], [entry('theirs', 143)]);
  battle.turn = TURN_LIMIT - 1;
  playTurn(battle, 'splash', 'splash');
  assert.equal(battle.status, 'active');
  assert.equal(battle.turn, TURN_LIMIT);
  assert.deepEqual(playTurn(battle, 'splash', 'splash').at(-1), { type: 'end', winner: null, reason: 'limit' });
  assert.equal(battle.status, 'finished');
});

const atTheLimit = (mine: [number, number], theirs: [number, number]) => {
  const battle = duel([entry('mine', 143)], [entry('theirs', 143)]);
  withHp(active(battle, 0), ...mine);
  withHp(active(battle, 1), ...theirs);
  battle.turn = TURN_LIMIT;
  const events = playTurn(battle, 'splash', 'splash');
  return { battle, end: events.at(-1) };
};

test('at the turn limit the side with the larger share of its HP left wins, and an even share is a draw', () => {
  assert.deepEqual(atTheLimit([60, 100], [30, 100]).end, { type: 'end', winner: 0, reason: 'limit' });
  assert.deepEqual(atTheLimit([30, 100], [60, 100]).end, { type: 'end', winner: 1, reason: 'limit' });
  assert.deepEqual(atTheLimit([50, 100], [100, 200]).end, { type: 'end', winner: null, reason: 'limit' });
});

test('at the turn limit a full small fighter beats a half-hurt big one, since what counts is the share of HP', () => {
  assert.equal(atTheLimit([100, 100], [500, 1000]).battle.winner, 0);
});

test('a fighter that switches in and faints to Stealth Rock goes down before the foe moves', () => {
  const battle = duel([entry('lead', 143), entry('frail', 143), entry('spare', 143)], [entry('rival', 143)]);
  battle.sides[0].hazards.stealthrock = true;
  battle.sides[0].team[1].hp = 1;
  const events = playTurn(battle, 1, 'splash');
  const faint = indexOf(events, 'faint', 0);
  assert.notEqual(faint, -1);
  assert.ok(faint < indexOf(events, 'move', 1));
});

test('a fighter that U-turn sends in and that faints to Stealth Rock goes down before the foe moves', () => {
  const battle = duel([entry('pivot', 143, ['u-turn']), entry('frail', 143)], [entry('rival', 143)]);
  battle.sides[0].hazards.stealthrock = true;
  battle.sides[0].team[1].hp = 1;
  active(battle, 0).stats.spd = 200;
  const events = playTurn(battle, 'u-turn', 'splash');
  const faint = indexOf(events, 'faint', 0);
  assert.notEqual(faint, -1);
  assert.ok(faint < indexOf(events, 'move', 1));
});

const pivots = () => {
  const battle = duel([entry('pivot', 143, ['u-turn']), entry('bench-a', 143), entry('bench-b', 143)], [entry('rival', 143, ['u-turn']), entry('bench-c', 143), entry('bench-d', 143)]);
  active(battle, 0).stats.spd = 200;
  active(battle, 1).stats.spd = 10;
  return battle;
};

test('when both sides U-turn, the second switch asks only the side that used it', () => {
  const battle = pivots();
  playTurn(battle, 'u-turn', 'u-turn');
  assert.deepEqual([needsAction(battle, 0), needsAction(battle, 1)], [true, false]);
  submit(battle, 0, { type: 'switch', to: 1 });
  assert.equal(battle.phase, 'switchout');
  assert.deepEqual([needsAction(battle, 0), needsAction(battle, 1)], [false, true]);
  submit(battle, 1, { type: 'switch', to: 2 });
  assert.equal(battle.phase, 'choose');
  assert.deepEqual([battle.sides[0].slots[0].fighter, battle.sides[1].slots[0].fighter], [1, 2]);
});

test('a battle that ends after a U-turn switch leaves nobody waiting to switch', () => {
  const battle = duel([entry('pivot', 143, ['u-turn']), entry('bench-a', 143), entry('bench-b', 143)], [entry('bomber', 143, ['explosion'])]);
  active(battle, 0).stats.spd = 200;
  playTurn(battle, 'u-turn', 'explosion');
  submit(battle, 0, { type: 'switch', to: 1 });
  assert.equal(battle.status, 'finished');
  assert.equal(battle.winner, 0);
  assert.equal(battle.phase, 'choose');
});

test('a foe that Emergency Exit pulls out on a U-turn is asked to switch right after the U-turn user, before it can move', () => {
  const battle = duel([entry('pivot', 143, ['u-turn']), entry('bench-a', 143), entry('bench-b', 143)], [entry('golisopod', 768, ['tackle']), entry('bench-c', 143), entry('bench-d', 143)]);
  active(battle, 0).stats.spd = 200;
  const golisopod = active(battle, 1);
  assert.equal(golisopod.ability, 'emergency-exit');
  withHp(golisopod, 5001, 10_000);
  playTurn(battle, 'u-turn', 'tackle');
  const events = submit(battle, 0, { type: 'switch', to: 1 }) ?? [];
  assert.equal(battle.phase, 'switchout');
  assert.deepEqual([needsAction(battle, 0), needsAction(battle, 1)], [false, true]);
  assert.deepEqual(movedSides(events), []);
});

test('a U-turn user on the second side switches before the foe its hit pulls out with Emergency Exit', () => {
  const battle = duel([entry('golisopod', 768, ['tackle']), entry('bench-a', 143), entry('bench-b', 143)], [entry('pivot', 143, ['u-turn']), entry('bench-c', 143), entry('bench-d', 143)]);
  active(battle, 1).stats.spd = 999;
  withHp(active(battle, 0), 5001, 10_000);
  playTurn(battle, 'tackle', 'u-turn');
  assert.deepEqual([needsAction(battle, 0), needsAction(battle, 1)], [false, true]);
  submit(battle, 1, { type: 'switch', to: 1 });
  assert.deepEqual([needsAction(battle, 0), needsAction(battle, 1)], [true, false]);
});

test('a replacement that faints to Stealth Rock is replaced in turn', () => {
  const battle = duel([entry('lead', 143), entry('frail', 143), entry('spare', 143)], [entry('rival', 143, ['tackle'])]);
  battle.sides[0].hazards.stealthrock = true;
  battle.sides[0].team[1].hp = 1;
  active(battle, 0).hp = 1;
  playTurn(battle, 'splash', 'tackle');
  assert.equal(battle.phase, 'replace');
  submit(battle, 0, { type: 'switch', to: 1 });
  assert.equal(battle.phase, 'replace');
  assert.deepEqual([needsAction(battle, 0), needsAction(battle, 1)], [true, false]);
});

test('the fighter replacing a fainted Neutralizing Gas user is not caught by the Intimidate the gas held back', () => {
  const battle = duel([entry('gas', 143), entry('bench', 143)], [entry('rival', 143, ['tackle'])]);
  const gas = active(battle, 0);
  gas.ability = 'neutralizing-gas';
  gas.hp = 1;
  active(battle, 1).ability = 'intimidate';
  playTurn(battle, 'splash', 'tackle');
  assert.equal(battle.phase, 'replace');
  const replacement = submit(battle, 0, { type: 'switch', to: 1 }) ?? [];
  assert.equal(replacement.some((event) => event.type === 'ability' && event.side === 1), false);
  assert.equal(battle.sides[0].team[1].boosts.atk, 0);
});

test('when a move knocks out the last fighter of both sides, the side of the one that faints last wins', () => {
  const winnerAfter = (move: string, attackerSide: number) => {
    const battle = duel([entry('mine', 143, [move, 'splash'])], [entry('theirs', 143, [move, 'splash'])]);
    active(battle, 0).hp = 1;
    active(battle, 1).hp = 1;
    playTurn(battle, attackerSide === 0 ? move : 'splash', attackerSide === 0 ? 'splash' : move);
    return [battle.status, battle.winner];
  };
  for (const attackerSide of [0, 1]) {
    assert.deepEqual(winnerAfter('double-edge', attackerSide), ['finished', attackerSide], `Double-Edge from side ${attackerSide}`);
    assert.deepEqual(winnerAfter('explosion', attackerSide), ['finished', 1 - attackerSide], `Explosion from side ${attackerSide}`);
    assert.deepEqual(winnerAfter('final-gambit', attackerSide), ['finished', 1 - attackerSide], `Final Gambit from side ${attackerSide}`);
  }
});

test('when the sandstorm knocks out the last fighter of both sides, the side of the slower one wins', () => {
  for (const slowerSide of [0, 1]) {
    const battle = duel([entry('mine', 143)], [entry('theirs', 143)]);
    Object.assign(battle.field, { weather: 'sand', weatherTurns: 5 });
    active(battle, 0).hp = 1;
    active(battle, 1).hp = 1;
    active(battle, 1 - slowerSide).stats.spd = 999;
    battle.sides[1 - slowerSide].screens.reflect = 1;
    playTurn(battle, 'splash', 'splash');
    assert.deepEqual([battle.status, battle.winner], ['finished', slowerSide]);
  }
});

test('a battle ends when the last replacement faints to Stealth Rock, with the faint shown and nobody left to switch', () => {
  const battle = duel([entry('lead', 143), entry('frail', 143)], [entry('rival', 143, ['tackle'])]);
  battle.sides[0].hazards.stealthrock = true;
  battle.sides[0].team[1].hp = 1;
  active(battle, 0).hp = 1;
  playTurn(battle, 'splash', 'tackle');
  const events = submit(battle, 0, { type: 'switch', to: 1 }) ?? [];
  assert.notEqual(indexOf(events, 'faint', 0), -1);
  assert.deepEqual([battle.status, battle.winner, battle.phase, battle.sides[0].slots[0].mustSwitch], ['finished', 1, 'choose', false]);
});

test('when the last replacements of both sides faint to Stealth Rock, the side of the slower one wins', () => {
  for (const slowerSide of [0, 1]) {
    const battle = duel([entry('bomber', 143, ['explosion']), entry('frail', 143)], [entry('rival', 143), entry('frail', 143)]);
    for (const side of battle.sides) {
      side.hazards.stealthrock = true;
      side.team[1].hp = 1;
    }
    active(battle, 1).hp = 1;
    battle.sides[1 - slowerSide].team[1].stats.spd = 999;
    playTurn(battle, 'explosion', 'splash');
    submit(battle, 0, { type: 'switch', to: 1 });
    submit(battle, 1, { type: 'switch', to: 1 });
    assert.deepEqual([battle.status, battle.winner], ['finished', slowerSide]);
  }
});

test('a battle that ends during replacements asks the winner for no further replacement', () => {
  const battle = duel([entry('bomber', 143, ['explosion']), entry('frail', 143)], [entry('rival', 143), entry('frail', 143), entry('spare', 143)]);
  for (const side of battle.sides) {
    side.hazards.stealthrock = true;
    side.team[1].hp = 1;
  }
  active(battle, 1).hp = 1;
  playTurn(battle, 'explosion', 'splash');
  assert.equal(battle.phase, 'replace');
  submit(battle, 0, { type: 'switch', to: 1 });
  const events = submit(battle, 1, { type: 'switch', to: 1 }) ?? [];
  assert.equal(battle.status, 'finished');
  assert.equal(battle.winner, 1);
  assert.deepEqual(events.filter((event) => event.type === 'replace'), []);
  assert.equal(battle.sides[1].slots[0].mustSwitch, false);
});
