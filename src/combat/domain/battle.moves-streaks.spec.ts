import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from './battle-types.js';
import { createBattle, STRUGGLE_MOVE, submit, validActions } from './battle.js';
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
const ended = (events: BattleEvent[], kind: string) => events.some((event) => event.type === 'volatileEnd' && event.side === 0 && event.kind === kind);
const flinchesNext = (battle: BattleState) => {
  fighter(battle, 0).volatiles.flinch = true;
};
const moveChoices = (battle: BattleState) => validActions(battle, 0).flatMap((action) => (action.type === 'move' ? [fighter(battle, 0).moves[action.move].key] : []));
const forcedTurn = (battle: BattleState, move: string, theirs = 'splash'): BattleEvent[] => {
  const [only, ...others] = validActions(battle, 0);
  assert.deepEqual(others, []);
  submit(battle, 0, only);
  const events = submit(battle, 1, { type: 'move', move: fighter(battle, 1).moves.findIndex((option) => option.key === theirs) }) ?? [];
  assert.deepEqual(events.flatMap((event) => (event.type === 'move' && event.side === 0 ? [event.key] : [])), [move]);
  return events;
};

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
  assert.ok(!ended(turn(battle, 'uproar'), 'uproar'));
  assert.ok(ended(turn(battle, 'uproar'), 'uproar'));
});

test('an Uproar that does not hit wakes nobody, starts no uproar and leaves its user free to choose', () => {
  const battle = duel(snorlax(['uproar', 'splash']), mon(94, ['splash'], 'cursed-body'));
  fighter(battle, 1).status = { kind: 'slp', turns: 5 };
  const events = turn(battle, 'uproar');
  assert.ok(!started(events, 'uproar'));
  assert.equal(fighter(battle, 1).status?.kind, 'slp');
  assert.deepEqual(moveChoices(battle), ['uproar', 'splash']);
});

test('Uproar keeps everyone awake until the end of its third turn', () => {
  const battle = duel(charizard(['uproar', 'splash']), snorlax(['splash', 'spore']));
  sturdyWall(battle);
  turn(battle, 'uproar');
  turn(battle, 'uproar');
  const last = turn(battle, 'uproar', 'spore');
  assert.ok(ended(last, 'uproar'));
  assert.equal(fighter(battle, 0).status, null);
  turn(battle, 'splash', 'spore');
  assert.equal(fighter(battle, 0).status?.kind, 'slp');
});

test('Uproar wakes a sleeper that comes in while the uproar goes on', () => {
  const battle = createBattle({ id: 'streaks', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [snorlax(['uproar'])] }, { trainerId: 'b', name: 'B', entries: [snorlax(), snorlax()] }] });
  battle.sides[1].team[1].status = { kind: 'slp', turns: 5 };
  turn(battle, 'uproar');
  submit(battle, 0, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'switch', to: 1 }) ?? [];
  assert.ok(events.some((event) => event.type === 'cure' && event.side === 1 && event.status === 'slp'));
  assert.equal(fighter(battle, 1).status, null);
});

test('Uproar keeps its user locked in through a turn it cannot move, and still ends after its three turns', () => {
  const battle = duel(snorlax(['uproar', 'splash']), snorlax());
  sturdyWall(battle);
  turn(battle, 'uproar');
  flinchesNext(battle);
  assert.ok(!ended(turn(battle, 'uproar'), 'uproar'));
  assert.deepEqual(moveChoices(battle), ['uproar']);
  assert.ok(ended(turn(battle, 'uproar'), 'uproar'));
  assert.deepEqual(moveChoices(battle), ['uproar', 'splash']);
});

test('Rollout starts over when its user cannot move, and its user is free to choose again', () => {
  const battle = duel(snorlax(['rollout', 'splash']), snorlax());
  sturdyWall(battle);
  battle.random = () => 0.5;
  const first = dealtTo(turn(battle, 'rollout'), 1);
  flinchesNext(battle);
  assert.equal(dealtTo(turn(battle, 'rollout'), 1), 0);
  assert.deepEqual(moveChoices(battle), ['rollout', 'splash']);
  assert.equal(dealtTo(turn(battle, 'rollout'), 1), first);
});

test('Bide loses the energy it stored when its user cannot move, so the next Bide starts from scratch', () => {
  const battle = duel(snorlax(['bide', 'splash']), snorlax(['tackle']));
  assert.ok(started(turn(battle, 'bide', 'tackle'), 'bide'));
  flinchesNext(battle);
  turn(battle, 'bide', 'tackle');
  assert.deepEqual(moveChoices(battle), ['bide', 'splash']);
  assert.ok(started(turn(battle, 'bide', 'tackle'), 'bide'));
});

for (const [length, roll, tires] of [[2, 0.4, true], [3, 0.5, false]] as const) {
  test(`an Outrage of ${length} turns cut short on its second turn ${tires ? 'still confuses' : 'does not confuse'} its user, and frees it`, () => {
    const battle = duel(snorlax(['outrage', 'splash']), snorlax());
    sturdyWall(battle);
    battle.random = () => roll;
    turn(battle, 'outrage');
    flinchesNext(battle);
    assert.equal(started(turn(battle, 'outrage'), 'confusion'), tires);
    assert.deepEqual(moveChoices(battle), ['outrage', 'splash']);
  });
}

test('a fighter put to sleep in the middle of an Outrage is free to choose again and is not confused on the turn the Outrage would have ended', () => {
  const battle = duel(charizard(['outrage', 'splash']), snorlax(['splash', 'spore']));
  sturdyWall(battle);
  battle.random = () => 0.4;
  turn(battle, 'outrage', 'spore');
  assert.equal(fighter(battle, 0).status?.kind, 'slp');
  assert.deepEqual(moveChoices(battle), ['outrage', 'splash']);
  assert.ok(!started(turn(battle, 'outrage'), 'confusion'));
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
  test(`${move} called through Assist locks its user into the streak, which spends no more PP`, () => {
    const battle = assisting(['assist', 'splash'], move);
    const called = turn(battle, 'assist');
    assert.deepEqual(calledBy(called, 0), [move]);
    const ppAfterTheCall = { ...fighter(battle, 0).pp };
    const damage = [dealtTo(called, 1), ...Array.from({ length: 4 }, () => dealtTo(forcedTurn(battle, move), 1))];
    for (let hit = 1; hit < 5; hit++) assert.ok(damage[hit] > damage[hit - 1] * 1.8, `${damage}`);
    assert.deepEqual(fighter(battle, 0).pp, ppAfterTheCall);
    assert.deepEqual(moveChoices(battle), ['assist', 'splash']);
  });
}

test('a Rollout called through Sleep Talk locks nobody in, so the next one hits with its base power', () => {
  const battle = duel(snorlax(['sleep-talk', 'rollout']), snorlax());
  sturdyWall(battle);
  battle.random = () => 0.5;
  fighter(battle, 0).status = { kind: 'slp', turns: 5 };
  const called = turn(battle, 'sleep-talk');
  assert.deepEqual(calledBy(called, 0), ['rollout']);
  assert.deepEqual(moveChoices(battle), ['sleep-talk', 'rollout']);
  assert.equal(dealtTo(turn(battle, 'sleep-talk'), 1), dealtTo(called, 1));
});

test('a Rollout whose user falls asleep from Effect Spore on the hit still locks it into the streak', () => {
  const battle = duel(snorlax(['rollout', 'splash']), mon(286, ['splash'], 'effect-spore'));
  battle.random = () => 0.25;
  turn(battle, 'rollout');
  assert.equal(fighter(battle, 0).status?.kind, 'slp');
  assert.deepEqual(moveChoices(battle), ['rollout']);
});

test('an Uproar called through Assist wakes the sleepers and locks its user into the three turns of uproar', () => {
  const battle = assisting(['assist', 'splash'], 'uproar');
  fighter(battle, 1).status = { kind: 'slp', turns: 5 };
  const called = turn(battle, 'assist');
  assert.deepEqual(calledBy(called, 0), ['uproar']);
  assert.equal(fighter(battle, 1).status, null);
  assert.ok(started(called, 'uproar'));
  assert.ok(!ended(forcedTurn(battle, 'uproar'), 'uproar'));
  assert.ok(ended(forcedTurn(battle, 'uproar'), 'uproar'));
  assert.deepEqual(moveChoices(battle), ['assist', 'splash']);
});

test('a Bide called through Assist stores the damage of the next turn and gives it back doubled, moving first as Bide does', () => {
  const battle = createBattle({ id: 'streaks', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [snorlax(['assist', 'splash']), snorlax(['bide'])] }, { trainerId: 'b', name: 'B', entries: [charizard(['tackle'])] }] });
  sturdyWall(battle);
  battle.random = () => 0.5;
  const called = turn(battle, 'assist', 'tackle');
  assert.deepEqual(calledBy(called, 0), ['bide']);
  assert.ok(started(called, 'bide'));
  const storing = forcedTurn(battle, 'bide', 'tackle');
  assert.equal(storing.find((event) => event.type === 'move')?.side, 0);
  assert.ok(dealtTo(storing, 0) > 0);
  assert.equal(dealtTo(forcedTurn(battle, 'bide', 'tackle'), 1), dealtTo(storing, 0) * 2);
  assert.deepEqual(moveChoices(battle), ['assist', 'splash']);
});
