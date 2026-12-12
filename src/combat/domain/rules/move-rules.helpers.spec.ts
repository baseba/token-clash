import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from '../battle.js';
import { fighterAt } from '../engine/state.js';
import { rng } from '../../../shared/domain/random.js';
import { MOVE_RULES } from './move-rules.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let nextFighterId = 0;
const mon = (finalID: number, moves: string[], extra: Record<string, unknown> = {}): any => ({ id: `m${nextFighterId++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const battle = (first: any, second: any, random: () => number = rng(1)) =>
  createBattle({ id: 'x', random, sides: [{ trainerId: 'a', name: 'A', entries: [first].flat() }, { trainerId: 'b', name: 'B', entries: [second].flat() }] });
const active = (battleState: any, side: number) => battleState.sides[side].team[battleState.sides[side].slots[0].fighter];
const slotOf = (battleState: any, side: number, move: string) => active(battleState, side).moves.findIndex((known: any) => known.key === move);
const turn = (battleState: any, mine: string, theirs: string): any[] => {
  submit(battleState, 0, { type: 'move', move: slotOf(battleState, 0, mine) });
  return submit(battleState, 1, { type: 'move', move: slotOf(battleState, 1, theirs) }) ?? [];
};
const failed = (events: any[], side: number) => events.some((event) => event.type === 'nothing' && event.side === side);
const calledMove = (events: any[], side: number) => events.find((event) => event.type === 'move' && event.side === side && event.called)?.key;
const flatBoosts = { atk: 0, def: 0, satk: 0, sdef: 0, spd: 0, acc: 0, eva: 0 };
const snorlax = (moves = ['splash']) => mon(143, moves, { abilityChoice: 'thick-fat' });
const jolteon = (moves: string[]) => mon(135, moves, { abilityChoice: 'volt-absorb' });

test('Punishment gains 20 power for each raised stage of the target and ignores the lowered ones', () => {
  const target = { boosts: { ...flatBoosts, atk: 2, def: -1, spd: 1, eva: -3 } };
  assert.equal(MOVE_RULES.punishment.power?.({} as any, {} as any, target as any, {} as any), 120);
});

test('Low Kick and Grass Knot step up in power at 10, 25, 50, 100 and 200 kg', () => {
  const api: any = { weight: (fighter: any) => fighter.weight };
  for (const move of ['low-kick', 'grass-knot']) {
    const byWeight = [9.9, 10, 24.9, 25, 49.9, 50, 99.9, 100, 199.9, 200].map((weight) => MOVE_RULES[move].power?.(api, {} as any, { weight } as any, {} as any));
    assert.deepEqual(byWeight, [20, 40, 40, 60, 60, 80, 80, 100, 100, 120], move);
  }
});

test('Magnitude rolls its magnitude and power from the chance table', () => {
  const rolled = [0.01, 0.1, 0.2, 0.5, 0.7, 0.9, 0.97].map((roll) => {
    const shown: any[] = [];
    const api: any = { random: () => roll, emit: (event: any) => shown.push(event), where: () => ({}) };
    const move: any = { power: 0 };
    MOVE_RULES.magnitude.before?.(api, {} as any, null, move);
    return [shown[0].magnitude, move.power];
  });
  assert.deepEqual(rolled, [[4, 10], [5, 30], [6, 50], [7, 70], [8, 90], [9, 110], [10, 150]]);
});

test('Acupressure can raise a stat other than the first one that can still rise', () => {
  const battleState = battle(snorlax(['acupressure']), snorlax(), () => 0.99);
  turn(battleState, 'acupressure', 'splash');
  assert.deepEqual(active(battleState, 0).boosts, { ...flatBoosts, eva: 2 });
});

test('Mirror Move calls the move the foe used last', () => {
  const battleState = battle(snorlax(['mirror-move']), jolteon(['growl']));
  const events = turn(battleState, 'mirror-move', 'growl');
  assert.equal(calledMove(events, 0), 'growl');
  assert.equal(active(battleState, 1).boosts.atk, -1);
});

test('Mirror Move fails when the foe fainted earlier in the turn', () => {
  const battleState = battle(snorlax(['mirror-move']), [jolteon(['memento']), snorlax()]);
  const events = turn(battleState, 'mirror-move', 'memento');
  assert.equal(calledMove(events, 0), undefined);
  assert.ok(failed(events, 0));
});

test('Nature Power calls the move of the active terrain', () => {
  const byTerrain = ['electric', 'grassy', 'misty', 'psychic'].map((terrain) => {
    const battleState = battle(snorlax(['nature-power']), snorlax());
    battleState.field.terrain = terrain;
    battleState.field.terrainTurns = 5;
    return calledMove(turn(battleState, 'nature-power', 'splash'), 0);
  });
  assert.deepEqual(byTerrain, ['thunderbolt', 'energy-ball', 'moonblast', 'psychic']);
});

test('Camouflage turns the user into the type of the active terrain', () => {
  const byTerrain = ['electric', 'grassy', 'misty', 'psychic'].map((terrain) => {
    const battleState = battle(snorlax(['camouflage']), snorlax());
    battleState.field.terrain = terrain;
    battleState.field.terrainTurns = 5;
    turn(battleState, 'camouflage', 'splash');
    return active(battleState, 0).types;
  });
  assert.deepEqual(byTerrain, [['electric'], ['grass'], ['fairy'], ['psychic']]);
});

test('Encore fails on the moves that cannot be encored, and locks in any other move', () => {
  const encoreAfter = (lastMove: string) => {
    const battleState = battle(jolteon(['encore']), snorlax([lastMove, 'splash']));
    active(battleState, 1).volatiles.lastMove = lastMove;
    const events = turn(battleState, 'encore', 'splash');
    const untilFoeMoves = events.slice(0, events.findIndex((event) => event.type === 'move' && event.side === 1));
    return { failed: failed(untilFoeMoves, 0), encored: !!active(battleState, 1).volatiles.encore };
  };
  for (const move of ['assist', 'copycat', 'dynamax-cannon', 'encore', 'me-first', 'metronome', 'mimic', 'mirror-move', 'nature-power', 'sketch', 'sleep-talk', 'transform']) {
    assert.deepEqual(encoreAfter(move), { failed: true, encored: false }, move);
  }
  for (const move of ['tackle', 'instruct']) assert.deepEqual(encoreAfter(move), { failed: false, encored: true }, move);
});

const UNCOPYABLE_ABILITIES = [
  'wonder-guard', 'multitype', 'illusion', 'stance-change', 'schooling', 'comatose', 'shields-down', 'disguise', 'rks-system', 'battle-bond',
  'power-construct', 'ice-face', 'gulp-missile', 'zen-mode', 'imposter', 'trace', 'receiver', 'power-of-alchemy', 'neutralizing-gas',
  'as-one-glastrier', 'as-one-spectrier', 'commander', 'zero-to-hero', 'tera-shift', 'protosynthesis', 'quark-drive',
];

const rolePlay = (userAbility: string, targetAbility: string) => {
  const battleState = battle(snorlax(['role-play']), snorlax());
  active(battleState, 0).ability = userAbility;
  active(battleState, 1).ability = targetAbility;
  const events = turn(battleState, 'role-play', 'splash');
  return { failed: failed(events, 0), ability: active(battleState, 0).ability };
};

test('Role Play copies the foe ability', () => {
  assert.deepEqual(rolePlay('thick-fat', 'sturdy'), { failed: false, ability: 'sturdy' });
});

test('Role Play fails on an ability that cannot be copied', () => {
  for (const ability of UNCOPYABLE_ABILITIES) assert.deepEqual(rolePlay('thick-fat', ability), { failed: true, ability: 'thick-fat' }, ability);
});

test('Role Play fails when the user already has the foe ability', () => {
  assert.deepEqual(rolePlay('sturdy', 'sturdy'), { failed: true, ability: 'sturdy' });
});

test('Role Play fails when the user ability cannot be replaced', () => {
  assert.deepEqual(rolePlay('zen-mode', 'sturdy'), { failed: true, ability: 'zen-mode' });
});

test('Topsy-Turvy inverts every stat stage of the target', () => {
  const battleState = battle(jolteon(['topsy-turvy']), snorlax());
  active(battleState, 1).boosts = { atk: 1, def: 2, satk: -1, sdef: 3, spd: -2, acc: 1, eva: -3 };
  const events = turn(battleState, 'topsy-turvy', 'splash');
  assert.deepEqual(active(battleState, 1).boosts, { atk: -1, def: -2, satk: 1, sdef: -3, spd: 2, acc: -1, eva: 3 });
  assert.equal(failed(events, 0), false);
});

test('Tailwind blows on the user side for four turns and fails while it still blows', () => {
  const battleState = battle(snorlax(['tailwind']), snorlax());
  const first = turn(battleState, 'tailwind', 'splash');
  assert.ok(first.some((event) => event.type === 'sideStart' && event.side === 0 && event.kind === 'tailwind'));
  assert.equal(failed(first, 0), false);
  assert.deepEqual(battleState.sides.map((side: any) => side.conds.tailwind), [3, undefined]);
  const second = turn(battleState, 'tailwind', 'splash');
  assert.ok(failed(second, 0));
  assert.equal(second.some((event) => event.type === 'sideStart'), false);
  assert.equal(battleState.sides[0].conds.tailwind, 2);
});

test('Trick Room and Wonder Room end when used again while they are up', () => {
  for (const [move, room] of [['trick-room', 'trickroom'], ['wonder-room', 'wonderroom']]) {
    const battleState = battle(snorlax([move]), snorlax());
    const first = turn(battleState, move, 'splash');
    assert.ok(first.some((event) => event.type === 'fieldStart' && event.kind === room), move);
    assert.equal(battleState.field.rooms[room], 4, move);
    const second = turn(battleState, move, 'splash');
    assert.ok(second.some((event) => event.type === 'fieldEnd' && event.kind === room), move);
    assert.equal(battleState.field.rooms[room], undefined, move);
    assert.equal(failed(second, 0), false, move);
  }
});

test('Gravity fails while it is up and keeps its countdown', () => {
  const battleState = battle(snorlax(['gravity']), snorlax(['harden']));
  const first = turn(battleState, 'gravity', 'harden');
  assert.ok(first.some((event) => event.type === 'fieldStart' && event.kind === 'gravity'));
  const second = turn(battleState, 'gravity', 'harden');
  assert.ok(failed(second, 0));
  assert.equal(second.some((event) => event.type === 'fieldStart' || event.type === 'fieldEnd'), false);
  assert.equal(battleState.field.rooms.gravity, 3);
});

const airborneEnds = (events: any[], side: number) => events.some((event) => event.type === 'volatileEnd' && event.side === side && event.kind === 'airborne');

test('Gravity brings down a foe lifted by Magnet Rise', () => {
  const battleState = battle(snorlax(['gravity', 'splash']), snorlax(['magnet-rise', 'splash']));
  turn(battleState, 'splash', 'magnet-rise');
  assert.ok(active(battleState, 1).volatiles.magnetRise);
  const events = turn(battleState, 'gravity', 'splash');
  assert.equal(active(battleState, 1).volatiles.magnetRise, undefined);
  assert.ok(airborneEnds(events, 1));
  assert.equal(airborneEnds(events, 0), false);
});

test('Gravity brings down a foe lifted by Telekinesis', () => {
  const battleState = battle(snorlax(['gravity', 'telekinesis']), snorlax());
  turn(battleState, 'telekinesis', 'splash');
  assert.ok(active(battleState, 1).volatiles.telekinesis);
  const events = turn(battleState, 'gravity', 'splash');
  assert.equal(active(battleState, 1).volatiles.telekinesis, undefined);
  assert.ok(airborneEnds(events, 1));
});

test('Trick Room leaves a fighter under Magnet Rise in the air', () => {
  const battleState = battle(snorlax(['trick-room', 'splash']), snorlax(['magnet-rise', 'splash']));
  turn(battleState, 'splash', 'magnet-rise');
  const events = turn(battleState, 'trick-room', 'splash');
  assert.ok(active(battleState, 1).volatiles.magnetRise);
  assert.equal(airborneEnds(events, 1), false);
});

test('Quash fails on a foe that has already moved this turn', () => {
  const battleState = battle(snorlax(['quash']), jolteon(['splash']));
  const events = turn(battleState, 'quash', 'splash');
  assert.ok(failed(events, 0));
  assert.equal(events.some((event) => event.type === 'volatile' && event.kind === 'quash'), false);
});

const USER = { side: 0, slot: 0 };
const ALLY = { side: 0, slot: 1 };
const RIGHT = { side: 1, slot: 1 };
const doubles = (ours: any[], theirs: any[]) =>
  createBattle({ id: 'x', slots: 2, random: () => 0.5, sides: [{ trainerId: 'a', name: 'A', entries: ours }, { trainerId: 'b', name: 'B', entries: theirs }] });
const failedAt = (events: any[], at: { side: number; slot: number }) => events.some((event) => event.type === 'nothing' && event.side === at.side && event.slot === at.slot);

test('Dragon Cheer on the partner works without a failure message', () => {
  const battleState = doubles([snorlax(['dragon-cheer']), snorlax()], [snorlax(), snorlax()]);
  submit(battleState, 0, { type: 'move', move: 0, aim: ALLY }, { type: 'move', move: 0 });
  const events = submit(battleState, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.equal(fighterAt(battleState, ALLY).volatiles.dragonCheer, 1);
  assert.equal(failedAt(events, USER), false);
});

test('Follow Me and Rage Powder draw attention while three fighters stand', () => {
  for (const [move, kind] of [['follow-me', 'followme'], ['rage-powder', 'ragepowder']]) {
    const battleState = doubles([snorlax([move]), snorlax()], [snorlax(['tackle']), snorlax()]);
    fighterAt(battleState, RIGHT).hp = 0;
    submit(battleState, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
    const events = submit(battleState, 1, { type: 'move', move: 0, aim: ALLY }) ?? [];
    assert.ok(events.some((event) => event.type === 'volatile' && event.side === 0 && event.slot === 0 && event.kind === kind), move);
    assert.equal(failedAt(events, USER), false, move);
    assert.equal(fighterAt(battleState, ALLY).hp, fighterAt(battleState, ALLY).stats.hp, move);
  }
});

test('Follow Me fails with only the user and one foe standing', () => {
  const battleState = doubles([snorlax(['follow-me']), snorlax()], [snorlax(), snorlax()]);
  fighterAt(battleState, ALLY).hp = 0;
  fighterAt(battleState, RIGHT).hp = 0;
  submit(battleState, 0, { type: 'move', move: 0 });
  const events = submit(battleState, 1, { type: 'move', move: 0 }) ?? [];
  assert.ok(failedAt(events, USER));
});
