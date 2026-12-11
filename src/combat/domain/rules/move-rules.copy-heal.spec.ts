import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleFighter, BattleState, MoveTarget } from '../battle-types.js';
import { createBattle, submit } from '../battle.js';
import { useMove } from '../engine/use-move.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const entry = (id: string, moves: string[]): any => ({ id, finalID: 143, baseID: 143, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, abilityChoice: 'thick-fat' });
const duel = (myMoves: string[], foeMoves: string[] = ['splash']): BattleState =>
  createBattle({ id: 'move-rules', slots: 1, random: () => 0.5, sides: [{ trainerId: 'a', name: 'A', entries: [entry('user', myMoves)] }, { trainerId: 'b', name: 'B', entries: [entry('foe', foeMoves)] }] });
const fightersOf = (battle: BattleState): [BattleFighter, BattleFighter] => [battle.sides[0].team[0], battle.sides[1].team[0]];
const use = (battle: BattleState, fighter: BattleFighter, key: string, target?: MoveTarget): BattleEvent[] => {
  const moveSlot = fighter.moves.findIndex((move) => move.key === key);
  assert.notEqual(moveSlot, -1, key);
  const before = battle.events.length;
  useMove(battle, fighter, { type: 'move', move: moveSlot, ...(target ? { target } : {}) }, fighter.moves[moveSlot].priority);
  return battle.events.slice(before);
};
const failed = (events: BattleEvent[], sideIndex: number) => events.some((event) => event.type === 'nothing' && event.side === sideIndex);
const healedOn = (events: BattleEvent[], sideIndex: number) => events.filter((event) => event.type === 'heal' && event.side === sideIndex).reduce((sum, event: any) => sum + event.amount, 0);

test('Sketch keeps the foe last move for good with its full PP, Mimic only borrows it with 5 PP', () => {
  const sketched = duel(['sketch', 'splash']);
  const [sketcher, foe] = fightersOf(sketched);
  foe.volatiles.lastMove = 'ember';
  use(sketched, sketcher, 'sketch');
  assert.deepEqual(sketcher.moves.map((move) => move.key), ['ember', 'splash']);
  assert.equal(sketcher.pp.ember, 25);
  assert.equal(sketcher.volatiles.mimic, undefined);

  const mimicked = duel(['mimic', 'splash']);
  const [mimic, rival] = fightersOf(mimicked);
  rival.volatiles.lastMove = 'ember';
  use(mimicked, mimic, 'mimic');
  assert.deepEqual(mimic.moves.map((move) => move.key), ['ember', 'splash']);
  assert.equal(mimic.pp.ember, 5);
  assert.equal(mimic.volatiles.mimic?.original.key, 'mimic');
});

test('Venom Drench fails on a poisoned foe whose stats cannot drop any further', () => {
  const battle = duel(['venom-drench']);
  const [user, foe] = fightersOf(battle);
  foe.status = { kind: 'psn', turns: 0 };
  foe.boosts = { ...foe.boosts, atk: -6, satk: -6, spd: -6 };
  const events = use(battle, user, 'venom-drench');
  assert.ok(failed(events, 0));
  assert.ok(!events.some((event) => event.type === 'boost'));

  const fresh = duel(['venom-drench']);
  const [drencher, target] = fightersOf(fresh);
  target.status = { kind: 'psn', turns: 0 };
  assert.ok(!failed(use(fresh, drencher, 'venom-drench'), 0));
});

test('Purify cures the foe and heals the user half its max HP, and fails on a healthy foe', () => {
  const battle = duel(['purify']);
  const [user, foe] = fightersOf(battle);
  foe.status = { kind: 'psn', turns: 0 };
  user.hp = 1;
  use(battle, user, 'purify', 'foe');
  assert.equal(foe.status, null);
  assert.equal(user.hp, 1 + Math.floor(user.stats.hp / 2));
  const again = use(battle, user, 'purify', 'foe');
  assert.ok(failed(again, 0));
  assert.equal(healedOn(again, 0), 0);
});

test('Pain Split sets both fighters to the average of their HP', () => {
  const battle = duel(['pain-split']);
  const [user, foe] = fightersOf(battle);
  user.hp = 100;
  foe.hp = 20;
  use(battle, user, 'pain-split');
  assert.deepEqual([user.hp, foe.hp], [60, 60]);
  const even = use(battle, user, 'pain-split');
  assert.deepEqual([user.hp, foe.hp], [60, 60]);
  assert.ok(!failed(even, 0));
});

test('Strength Sap heals the user by the foe Attack at its current stage and lowers it', () => {
  for (const stage of [0, -2]) {
    const battle = duel(['strength-sap']);
    const [user, foe] = fightersOf(battle);
    foe.boosts = { ...foe.boosts, atk: stage };
    user.hp = 1;
    const events = use(battle, user, 'strength-sap');
    const multiplier = stage === 0 ? 1 : 1 / 2;
    assert.equal(user.hp, 1 + Math.floor(foe.stats.atk * multiplier), `stage ${stage}`);
    assert.equal(foe.boosts.atk, stage - 1, `stage ${stage}`);
    assert.ok(!failed(events, 0), `stage ${stage}`);
  }
});

test('Strength Sap fails against a foe whose Attack is already at its lowest', () => {
  const battle = duel(['strength-sap']);
  const [user, foe] = fightersOf(battle);
  foe.boosts = { ...foe.boosts, atk: -6 };
  user.hp = 1;
  const events = use(battle, user, 'strength-sap');
  assert.ok(failed(events, 0));
  assert.equal(user.hp, 1);
  assert.equal(foe.boosts.atk, -6);
});

test('Strength Sap fails only when it neither lowers the foe Attack nor heals the user', () => {
  const lowersOnly = duel(['strength-sap']);
  const [healthy] = fightersOf(lowersOnly);
  assert.ok(!failed(use(lowersOnly, healthy, 'strength-sap'), 0));

  const misted = duel(['strength-sap']);
  const [user] = fightersOf(misted);
  misted.sides[1].conds.mist = 5;
  assert.ok(failed(use(misted, user, 'strength-sap'), 0));
  user.hp = 1;
  const healsOnly = use(misted, user, 'strength-sap');
  assert.ok(!failed(healsOnly, 0));
  assert.ok(healedOn(healsOnly, 0) > 0);
});

test('Heal Pulse heals the target half its max HP, and Heal Pulse and Floral Healing fail on a target at full HP', () => {
  const battle = duel(['heal-pulse']);
  const [user, foe] = fightersOf(battle);
  foe.hp = 1;
  const events = use(battle, user, 'heal-pulse', 'foe');
  assert.equal(foe.hp, 1 + Math.floor(foe.stats.hp / 2));
  assert.ok(!failed(events, 0));
  for (const move of ['heal-pulse', 'floral-healing']) {
    const full = duel([move]);
    const [healer] = fightersOf(full);
    assert.ok(failed(use(full, healer, move, 'foe'), 0), move);
  }
  const floral = duel(['floral-healing']);
  const [florist, target] = fightersOf(floral);
  target.hp = 1;
  assert.ok(!failed(use(floral, florist, 'floral-healing', 'foe'), 0));
});

test('Jungle Healing heals a quarter of max HP or cures a status, and fails when there is nothing to fix', () => {
  const hurt = duel(['jungle-healing']);
  const [wounded] = fightersOf(hurt);
  wounded.hp = 1;
  const healEvents = use(hurt, wounded, 'jungle-healing');
  assert.equal(wounded.hp, 1 + Math.floor(wounded.stats.hp / 4));
  assert.ok(!failed(healEvents, 0));

  const burned = duel(['jungle-healing']);
  const [patient] = fightersOf(burned);
  patient.status = { kind: 'brn', turns: 0 };
  const cureEvents = use(burned, patient, 'jungle-healing');
  assert.equal(patient.status, null);
  assert.ok(!failed(cureEvents, 0));

  const fine = duel(['jungle-healing']);
  const [healthy] = fightersOf(fine);
  assert.ok(failed(use(fine, healthy, 'jungle-healing'), 0));
});

test('Wish heals half of the user max HP at the end of the next turn, not this one', () => {
  const battle = duel(['wish', 'splash']);
  const [user] = fightersOf(battle);
  const playTurn = (move: string) => {
    submit(battle, 0, { type: 'move', move: user.moves.findIndex((known) => known.key === move) });
    submit(battle, 1, { type: 'move', move: 0 });
  };
  user.hp = 1;
  playTurn('wish');
  assert.equal(user.hp, 1);
  playTurn('splash');
  assert.equal(user.hp, 1 + Math.floor(user.stats.hp / 2));
});
