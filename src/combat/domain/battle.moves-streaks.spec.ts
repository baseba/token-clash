import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from './battle-types.js';
import { createBattle, STRUGGLE_MOVE, submit } from './battle.js';
import { rng } from '../../shared/domain/random.js';
import { MOVE_RULES } from './rules/move-rules.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let count = 0;
const mon = (species: number, moves: string[], abilityChoice: string): any => ({ id: `m${count++}`, finalID: species, baseID: species, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, abilityChoice });
const snorlax = (moves = ['splash']) => mon(143, moves, 'thick-fat');
const charizard = (moves = ['splash']) => mon(6, moves, 'blaze');
const duel = (first: any, second: any) => createBattle({ id: 'streaks', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [first] }, { trainerId: 'b', name: 'B', entries: [second] }] });
const fighter = (battle: BattleState, sideIndex: number) => battle.sides[sideIndex].team[battle.sides[sideIndex].slots[0].fighter];
const turn = (battle: BattleState, mine: string, theirs = 'splash'): BattleEvent[] => {
  const index = (sideIndex: number, key: string) => fighter(battle, sideIndex).moves.findIndex((move) => move.key === key);
  submit(battle, 0, { type: 'move', move: index(0, mine) });
  return submit(battle, 1, { type: 'move', move: index(1, theirs) }) ?? [];
};
const dealtTo = (events: BattleEvent[], sideIndex: number) => events.reduce((sum, event) => (event.type === 'damage' && event.side === sideIndex ? sum + event.amount : sum), 0);
const failed = (events: BattleEvent[], sideIndex: number) => events.some((event) => event.type === 'nothing' && event.side === sideIndex);
const calledBy = (events: BattleEvent[], sideIndex: number) => events.flatMap((event) => (event.type === 'move' && event.side === sideIndex && event.called ? [event.key] : []));
const sturdyWall = (battle: BattleState) => {
  const wall = fighter(battle, 1);
  wall.stats = { ...wall.stats, hp: 100_000 };
  wall.hp = 100_000;
};
const assisting = (moves: string[], teammateMove: string) => {
  const battle = createBattle({ id: 'streaks', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [snorlax(moves), snorlax([teammateMove])] }, { trainerId: 'b', name: 'B', entries: [snorlax()] }] });
  sturdyWall(battle);
  battle.random = () => 0.5;
  return battle;
};
const started = (events: BattleEvent[], kind: string) => events.some((event) => event.type === 'volatile' && event.side === 0 && event.kind === kind);

for (const move of ['rollout', 'ice-ball']) {
  test(`${move} doubles its damage on each of five hits in a row and then starts over`, () => {
    const battle = duel(snorlax([move]), snorlax());
    sturdyWall(battle);
    battle.random = () => 0.5;
    const damage = Array.from({ length: 6 }, () => dealtTo(turn(battle, move), 1));
    for (let hit = 1; hit < 5; hit++) assert.ok(damage[hit] > damage[hit - 1] * 1.8, `${damage}`);
    assert.equal(damage[5], damage[0], `${damage}`);
  });
}

test('Rollout starts over after a miss', () => {
  const battle = duel(snorlax(['rollout']), snorlax());
  sturdyWall(battle);
  battle.random = () => 0.5;
  const first = dealtTo(turn(battle, 'rollout'), 1);
  battle.random = () => 0.95;
  assert.equal(dealtTo(turn(battle, 'rollout'), 1), 0);
  battle.random = () => 0.5;
  assert.equal(dealtTo(turn(battle, 'rollout'), 1), first);
});

test('Uproar wakes every sleeper on the field, leaves other statuses alone and lasts three turns', () => {
  const battle = duel(snorlax(['uproar']), snorlax());
  sturdyWall(battle);
  fighter(battle, 0).status = { kind: 'psn', turns: 0 };
  fighter(battle, 1).status = { kind: 'slp', turns: 5 };
  const first = turn(battle, 'uproar');
  assert.ok(first.some((event) => event.type === 'volatile' && event.side === 0 && event.kind === 'uproar'));
  assert.ok(first.some((event) => event.type === 'cure' && event.side === 1 && event.status === 'slp'));
  assert.equal(fighter(battle, 1).status, null);
  assert.equal(fighter(battle, 0).status?.kind, 'psn');
  const ended = (events: BattleEvent[]) => events.some((event) => event.type === 'volatileEnd' && event.side === 0 && event.kind === 'uproar');
  assert.ok(!ended(turn(battle, 'uproar')));
  assert.ok(ended(turn(battle, 'uproar')));
});

test('Magnitude rolls its magnitude, from 4 to 10, and says which one it got', () => {
  const rolled = (roll: number) => {
    const battle = duel(snorlax(['magnitude']), snorlax());
    battle.random = () => roll;
    const shown = turn(battle, 'magnitude').find((event) => event.type === 'magnitude' && event.side === 0);
    return shown?.type === 'magnitude' ? shown.magnitude : null;
  };
  assert.deepEqual([0.04, 0.05, 0.5, 0.94, 0.95, 0.99].map(rolled), [4, 5, 7, 9, 10, 10]);
});

test('Present sometimes heals a quarter of the max HP of the target instead of hurting it', () => {
  const battle = duel(snorlax(['present']), snorlax());
  const target = fighter(battle, 1);
  target.stats = { ...target.stats, hp: 200 };
  target.hp = 10;
  battle.random = () => 0.1;
  const events = turn(battle, 'present');
  assert.equal(target.hp, 60);
  assert.equal(dealtTo(events, 1), 0);
  assert.ok(!failed(events, 0));
});

test('Present that rolls a heal on a target with full HP fails', () => {
  const battle = duel(snorlax(['present']), snorlax());
  battle.random = () => 0.1;
  const events = turn(battle, 'present');
  assert.ok(failed(events, 0));
  assert.equal(dealtTo(events, 1), 0);
});

test('Present rolls 40, 80 or 120 power when it does not heal', () => {
  const powerFor = (roll: number) => {
    const move: any = {};
    MOVE_RULES.present.before?.({ random: () => roll } as any, {} as any, {} as any, move);
    return move.power;
  };
  assert.deepEqual([0.2, 0.59, 0.6, 0.89, 0.9].map(powerFor), [40, 40, 80, 80, 120]);
});

test('Beat Up hits once for every teammate that can still fight and has no status, in team order', () => {
  const user = { hp: 10, status: null, baseAttack: 110 };
  const crew = [user, { hp: 0, status: null, baseAttack: 90 }, { hp: 10, status: null, baseAttack: 55 }, { hp: 10, status: { kind: 'psn' }, baseAttack: 90 }];
  const api: any = { sideOf: () => 0, side: () => ({ team: crew }), baseAttack: (member: any) => member.baseAttack };
  const beatUp = MOVE_RULES['beat-up'];
  assert.equal(beatUp.hits?.(api, user as any), 2);
  assert.deepEqual([0, 1].map((hit) => beatUp.hitPower?.(api, user as any, hit)), [16, 10]);
  const poisoned = { ...user, status: { kind: 'psn' } };
  const sickly: any = { sideOf: () => 0, side: () => ({ team: [poisoned] }), baseAttack: (member: any) => member.baseAttack };
  assert.equal(beatUp.hits?.(sickly, poisoned as any), 1);
  assert.equal(beatUp.hitPower?.(sickly, poisoned as any, 0), 16);
});

test('Mirror Move uses the last move of the target if Mirror Move can copy it', () => {
  const copies = turn(duel(snorlax(['mirror-move']), charizard(['tackle'])), 'mirror-move', 'tackle');
  assert.deepEqual(calledBy(copies, 0), ['tackle']);
  assert.ok(dealtTo(copies, 1) > 0);
  const tooEarly = turn(duel(charizard(['mirror-move']), snorlax(['tackle'])), 'mirror-move', 'tackle');
  assert.ok(failed(tooEarly, 0));
  assert.deepEqual(calledBy(tooEarly, 0), []);
  const uncopyable = turn(duel(snorlax(['mirror-move']), charizard(['swords-dance'])), 'mirror-move', 'swords-dance');
  assert.ok(failed(uncopyable, 0));
  assert.deepEqual(calledBy(uncopyable, 0), []);
});

for (const [refused, why] of [['kings-shield', 'a move Instruct cannot call'], ['meteor-beam', 'a move that charges first']]) {
  test(`Instruct fails when the last move of the target is ${why}`, () => {
    const battle = duel(charizard(['instruct']), snorlax([refused]));
    turn(battle, 'instruct', refused);
    const events = turn(battle, 'instruct', refused);
    assert.ok(failed(events, 0));
    assert.deepEqual(calledBy(events, 1), []);
  });
}

test('Copycat fails after a Struggle, which it cannot copy', () => {
  const battle = duel(snorlax(['copycat']), charizard(['tackle']));
  fighter(battle, 1).pp.tackle = 0;
  submit(battle, 0, { type: 'move', move: 0 });
  assert.ok(failed(submit(battle, 1, { type: 'move', move: STRUGGLE_MOVE }) ?? [], 0));
});

for (const move of ['rollout', 'ice-ball']) {
  test(`${move} called through Assist starts no streak, so the next one hits with its base power`, () => {
    const firstOwnHit = (callsFirst: boolean) => {
      const battle = assisting(['assist', move], move);
      if (callsFirst) {
        const called = turn(battle, 'assist');
        assert.deepEqual(calledBy(called, 0), [move]);
        assert.ok(dealtTo(called, 1) > 0);
      }
      return dealtTo(turn(battle, move), 1);
    };
    assert.equal(firstOwnHit(true), firstOwnHit(false));
  });
}

test('an Uproar called through Assist wakes the sleepers but starts no uproar, so sleep works again right after', () => {
  const battle = assisting(['assist', 'spore'], 'uproar');
  fighter(battle, 1).status = { kind: 'slp', turns: 5 };
  const called = turn(battle, 'assist');
  assert.deepEqual(calledBy(called, 0), ['uproar']);
  assert.ok(!started(called, 'uproar'));
  assert.equal(fighter(battle, 1).status, null);
  assert.ok(turn(battle, 'spore').some((event) => event.type === 'status' && event.side === 1 && event.status === 'slp'));
});

test('a Bide called through Assist fails, and a Bide of its own then starts from scratch', () => {
  const battle = assisting(['assist', 'bide'], 'bide');
  const called = turn(battle, 'assist');
  assert.deepEqual(calledBy(called, 0), ['bide']);
  assert.equal(called.filter((event) => event.type === 'nothing' && event.side === 0).length, 1);
  assert.ok(!started(called, 'bide'));
  assert.ok(started(turn(battle, 'bide'), 'bide'));
});

test('Uproar started right after a copied Rollout still starts an uproar', () => {
  const battle = duel(snorlax(['copycat', 'uproar']), charizard(['rollout']));
  sturdyWall(battle);
  battle.random = () => 0.5;
  turn(battle, 'copycat', 'rollout');
  const events = turn(battle, 'uproar', 'rollout');
  assert.ok(events.some((event) => event.type === 'volatile' && event.side === 0 && event.kind === 'uproar'));
});

test('Rollout started right after a copied Uproar still doubles on its next hit', () => {
  const battle = duel(snorlax(['copycat', 'rollout']), charizard(['uproar']));
  sturdyWall(battle);
  battle.random = () => 0.5;
  turn(battle, 'copycat', 'uproar');
  const first = dealtTo(turn(battle, 'rollout', 'uproar'), 1);
  const second = dealtTo(turn(battle, 'rollout', 'uproar'), 1);
  assert.ok(first > 0 && second > first * 1.8, `${first} ${second}`);
});
