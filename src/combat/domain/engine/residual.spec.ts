import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from '../battle-types.js';
import { createBattle, submit } from '../battle.js';
import { moveData } from '../moves.js';
import { rng } from '../../../shared/domain/random.js';
import { residual } from './residual.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: ['splash'], moveset: ['splash'] });
const duel = (theirs = 143) => {
  const battle = createBattle({ id: 'residual', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('mine', 143)] }, { trainerId: 'b', name: 'B', entries: [mon('theirs', theirs)] }] });
  return { battle, user: battle.sides[0].team[0], rival: battle.sides[1].team[0] };
};
const endTurn = (battle: BattleState): BattleEvent[] => {
  submit(battle, 0, { type: 'move', move: 0 });
  return submit(battle, 1, { type: 'move', move: 0 }) ?? [];
};
const hurtBy = (events: BattleEvent[], sideIndex: number, cause: string) =>
  events.flatMap((event) => (event.type === 'hurt' && event.side === sideIndex && event.cause === cause ? [event.amount] : []));

const quietDuel = (theirs = 143) => {
  const state = duel(theirs);
  state.battle.events = [];
  return state;
};
const healedBy = (events: BattleEvent[], sideIndex: number) => events.flatMap((event) => (event.type === 'heal' && event.side === sideIndex ? [event.amount] : []));
const indexOf = (events: BattleEvent[], type: string) => events.findIndex((event) => event.type === type);
const inUse = (id: string): any => ({ ...moveData(id), slot: 0 });

test('Leech Seed on a Liquid Ooze fighter hurts the seeder by what it drained', () => {
  const { battle, user, rival } = duel(73);
  rival.ability = 'liquid-ooze';
  rival.volatiles.leechSeed = { side: 0, slot: 0 };
  const events = endTurn(battle);
  const [drained] = hurtBy(events, 1, 'leechseed');
  assert.equal(drained, Math.floor(rival.stats.hp / 8));
  assert.deepEqual(hurtBy(events, 0, 'ooze'), [drained]);
  assert.equal(user.hp, user.stats.hp - drained);
});

test('Salt Cure takes a quarter of the HP from Water and Steel types and an eighth from the rest', () => {
  for (const [finalID, share] of [[134, 4], [208, 4], [143, 8]]) {
    const { battle, rival } = duel(finalID);
    rival.volatiles.saltCure = true;
    assert.deepEqual(hurtBy(endTurn(battle), 1, 'saltcure'), [Math.floor(rival.stats.hp / share)], `#${finalID}`);
  }
});

test('Nightmare takes a quarter of the HP while its target sleeps and ends once it wakes', () => {
  const sleeping = duel();
  sleeping.rival.volatiles.nightmare = true;
  sleeping.rival.status = { kind: 'slp', turns: 3 };
  assert.deepEqual(hurtBy(endTurn(sleeping.battle), 1, 'nightmare'), [Math.floor(sleeping.rival.stats.hp / 4)]);
  const awake = duel();
  awake.rival.volatiles.nightmare = true;
  assert.deepEqual(hurtBy(endTurn(awake.battle), 1, 'nightmare'), []);
  assert.equal(awake.rival.volatiles.nightmare, undefined);
});

test('sand spares Rock, Ground and Steel types and the abilities immune to it', () => {
  const spared = (theirs: number, ability: string | null) => {
    const { battle, rival } = quietDuel(theirs);
    battle.field.weather = 'sand';
    if (ability) rival.ability = ability;
    residual(battle);
    return hurtBy(battle.events, 1, 'sand').length === 0;
  };
  assert.equal(spared(143, null), false);
  assert.equal(spared(185, null), true);
  assert.equal(spared(27, null), true);
  assert.equal(spared(81, null), true);
  assert.equal(spared(143, 'sand-force'), true);
});

test('hail spares Ice types and the abilities immune to it', () => {
  const spared = (theirs: number, ability: string | null) => {
    const { battle, rival } = quietDuel(theirs);
    battle.field.weather = 'hail';
    if (ability) rival.ability = ability;
    residual(battle);
    return hurtBy(battle.events, 1, 'hail').length === 0;
  };
  assert.equal(spared(143, null), false);
  assert.equal(spared(131, null), true);
  assert.equal(spared(143, 'ice-body'), true);
});

test('a burn takes a sixteenth of the HP, or a thirty-second with Heatproof', () => {
  for (const [ability, share] of [[null, 16], ['heatproof', 32]] as const) {
    const { battle, rival } = quietDuel();
    rival.ability = ability;
    rival.status = { kind: 'brn', turns: 0 };
    residual(battle);
    assert.deepEqual(hurtBy(battle.events, 1, 'brn'), [Math.floor(rival.stats.hp / share)], `${ability}`);
  }
});

test('bad poison takes one more sixteenth of the HP each turn', () => {
  const { battle, rival } = quietDuel();
  rival.ability = null;
  rival.status = { kind: 'tox', turns: 0 };
  residual(battle);
  residual(battle);
  assert.deepEqual(hurtBy(battle.events, 1, 'tox'), [Math.floor(rival.stats.hp / 16), Math.floor((rival.stats.hp * 2) / 16)]);
});

test('Poison Heal stays quiet once sand has knocked its holder out', () => {
  const { battle, rival } = quietDuel();
  rival.ability = 'poison-heal';
  rival.status = { kind: 'tox', turns: 0 };
  rival.hp = 1;
  battle.field.weather = 'sand';
  residual(battle);
  assert.equal(rival.hp, 0);
  assert.equal(battle.events.some((event) => event.type === 'ability'), false);
});

test('a Wish lands only on its turn and is lost on a fainted fighter', () => {
  const { battle, rival } = quietDuel();
  rival.hp = 10;
  battle.sides[1].slots[0].wish = { at: battle.turn + 1, amount: 50, name: 'Snorlax' };
  residual(battle);
  assert.equal(indexOf(battle.events, 'wish'), -1);
  battle.turn += 1;
  residual(battle);
  assert.deepEqual(healedBy(battle.events, 1), [50]);
  const fainted = quietDuel();
  fainted.rival.hp = 0;
  fainted.battle.sides[1].slots[0].wish = { at: fainted.battle.turn, amount: 50, name: 'Snorlax' };
  residual(fainted.battle);
  assert.equal(indexOf(fainted.battle.events, 'wish'), -1);
  assert.equal(fainted.battle.sides[1].slots[0].wish, undefined);
});

test('Future Sight landing on a Dark type does nothing but say so', () => {
  const { battle, user, rival } = quietDuel(197);
  battle.sides[1].slots[0].future = { at: battle.turn, user, move: inUse('future-sight'), name: 'Future Sight' };
  residual(battle);
  assert.equal(rival.hp, rival.stats.hp);
  assert.deepEqual(battle.events.find((event) => event.type === 'immune'), { type: 'immune', side: 1 });
});

test('Leech Seed heals nobody when Magic Guard keeps its target from losing HP', () => {
  const { battle, user, rival } = quietDuel();
  rival.ability = 'magic-guard';
  rival.volatiles.leechSeed = { side: 0, slot: 0 };
  user.hp = 10;
  residual(battle);
  assert.equal(user.hp, 10);
  assert.deepEqual(healedBy(battle.events, 0), []);
});

test('a binding move hurts each turn until its count runs out', () => {
  const { battle, user, rival } = quietDuel();
  rival.volatiles.bound = { turns: 2, by: user, move: 'Wrap' };
  residual(battle);
  assert.deepEqual(hurtBy(battle.events, 1, 'bound'), [Math.floor(rival.stats.hp / 8)]);
  battle.events = [];
  residual(battle);
  assert.deepEqual(hurtBy(battle.events, 1, 'bound'), []);
  assert.equal(rival.volatiles.bound, undefined);
  assert.ok(battle.events.some((event) => event.type === 'volatileEnd' && event.kind === 'bound'));
});

test('a binding move says nothing more once sand has knocked its target out', () => {
  const { battle, user, rival } = quietDuel();
  rival.volatiles.bound = { turns: 1, by: user, move: 'Wrap' };
  rival.hp = 1;
  battle.field.weather = 'sand';
  residual(battle);
  assert.equal(battle.events.some((event) => event.type === 'volatileEnd'), false);
});

test('Aqua Ring and Ingrain each heal a sixteenth of the HP, and a curse takes a quarter', () => {
  for (const key of ['aquaRing', 'ingrain'] as const) {
    const { battle, rival } = quietDuel();
    rival.hp = 10;
    rival.volatiles[key] = true;
    residual(battle);
    assert.deepEqual(healedBy(battle.events, 1), [Math.floor(rival.stats.hp / 16)], key);
  }
  const { battle, rival } = quietDuel();
  rival.volatiles.curse = true;
  residual(battle);
  assert.deepEqual(hurtBy(battle.events, 1, 'curse'), [Math.floor(rival.stats.hp / 4)]);
});

test('Octolock lowers Defense and Special Defense each turn while its user stands, and ends once it faints', () => {
  const { battle, user, rival } = quietDuel();
  rival.volatiles.octolock = user;
  residual(battle);
  assert.deepEqual([rival.boosts.def, rival.boosts.sdef], [-1, -1]);
  user.hp = 0;
  residual(battle);
  assert.deepEqual([rival.boosts.def, rival.boosts.sdef], [-1, -1]);
  assert.equal(rival.volatiles.octolock, undefined);
});

const sandFaintOrder = (fasterSide: number, rooms: Record<string, number> = {}) => {
  const { battle, user, rival } = duel();
  Object.assign(battle.field, { weather: 'sand', weatherTurns: 5, rooms });
  user.hp = 1;
  rival.hp = 1;
  [user, rival][fasterSide].stats.spd = 999;
  return endTurn(battle).flatMap((event) => (event.type === 'faint' ? [event.side] : []));
};

test('fighters that the sandstorm knocks out at the end of the turn faint from the fastest to the slowest', () => {
  assert.deepEqual(sandFaintOrder(0), [0, 1]);
  assert.deepEqual(sandFaintOrder(1), [1, 0]);
});

test('under Trick Room the end of the turn goes from the slowest fighter to the fastest', () => {
  assert.deepEqual(sandFaintOrder(0, { trickroom: 3 }), [1, 0]);
  assert.deepEqual(sandFaintOrder(1, { trickroom: 3 }), [0, 1]);
});

const faintedSides = (events: BattleEvent[]): number[] => events.flatMap((event) => (event.type === 'faint' ? [event.side] : []));

const LAST_STANDS: Record<string, (state: ReturnType<typeof duel>) => void> = {
  'Solar Power in the sun': ({ battle, user, rival }) => {
    Object.assign(battle.field, { weather: 'sun', weatherTurns: 5 });
    user.ability = rival.ability = 'solar-power';
  },
  'Dry Skin in the sun': ({ battle, user, rival }) => {
    Object.assign(battle.field, { weather: 'sun', weatherTurns: 5 });
    user.ability = rival.ability = 'dry-skin';
  },
  'a Future Sight that lands on each': ({ battle, user, rival }) => {
    battle.sides[0].slots[0].future = { at: battle.turn, user: rival, move: inUse('future-sight'), name: 'Future Sight' };
    battle.sides[1].slots[0].future = { at: battle.turn, user, move: inUse('future-sight'), name: 'Future Sight' };
  },
};

const lastStand = (cause: string, fasterSide: number, rooms: Record<string, number> = {}) => {
  const state = duel();
  state.battle.field.rooms = rooms;
  state.user.hp = 1;
  state.rival.hp = 1;
  [state.user, state.rival][fasterSide].stats.spd = 999;
  LAST_STANDS[cause](state);
  return { faints: faintedSides(endTurn(state.battle)), winner: state.battle.winner };
};

for (const cause of Object.keys(LAST_STANDS)) {
  test(`two last fighters knocked out by ${cause} faint from the fastest to the slowest, and the last to faint wins`, () => {
    assert.deepEqual(lastStand(cause, 0), { faints: [0, 1], winner: 1 });
    assert.deepEqual(lastStand(cause, 1), { faints: [1, 0], winner: 0 });
  });

  test(`under Trick Room, two last fighters knocked out by ${cause} faint from the slowest to the fastest`, () => {
    assert.deepEqual(lastStand(cause, 0, { trickroom: 3 }), { faints: [1, 0], winner: 0 });
    assert.deepEqual(lastStand(cause, 1, { trickroom: 3 }), { faints: [0, 1], winner: 1 });
  });
}

test('a fighter drained to nothing by Leech Seed faints before the seeder its Liquid Ooze knocks out', () => {
  for (const seededSide of [0, 1]) {
    for (const fasterSide of [0, 1]) {
      const { battle, user, rival } = duel();
      const [seeded, seeder] = seededSide === 0 ? [user, rival] : [rival, user];
      Object.assign(seeded, { hp: 1, ability: 'liquid-ooze' });
      seeded.volatiles.leechSeed = { side: 1 - seededSide, slot: 0 };
      seeder.hp = 1;
      [user, rival][fasterSide].stats.spd = 999;
      assert.deepEqual(faintedSides(endTurn(battle)), [seededSide, 1 - seededSide], `seeded ${seededSide}, faster ${fasterSide}`);
      assert.equal(battle.winner, 1 - seededSide);
    }
  }
});

test('a seeder knocked out by Liquid Ooze faints before a slower fighter the end of the turn knocks out later', () => {
  const battle = createBattle({ id: 'ooze', slots: 2, random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('seeder', 143), mon('gone', 143)] }, { trainerId: 'b', name: 'B', entries: [mon('seeded', 143), mon('poisoned', 143)] }] });
  const [[seeder, gone], [seeded, poisoned]] = battle.sides.map((side) => side.team);
  Object.assign(gone, { hp: 0, fainted: true });
  Object.assign(seeder, { hp: 1 });
  Object.assign(seeded, { hp: 1, ability: 'liquid-ooze' });
  Object.assign(poisoned, { hp: 1, status: { kind: 'psn', turns: 0 } });
  seeded.volatiles.leechSeed = { side: 0, slot: 0 };
  [seeder.stats.spd, seeded.stats.spd, poisoned.stats.spd] = [999, 500, 1];
  battle.events = [];
  residual(battle);
  assert.deepEqual(faintedSides(battle.events), [1, 0, 1]);
});

test('a fighter knocked out by the weather faints before the side conditions wear off', () => {
  const { battle, rival } = quietDuel();
  rival.hp = 1;
  battle.field.weather = 'sand';
  battle.sides[1].conds.tailwind = 1;
  residual(battle);
  assert.ok(indexOf(battle.events, 'faint') !== -1);
  assert.ok(indexOf(battle.events, 'faint') < indexOf(battle.events, 'sideEnd'));
});

test('a fighter knocked out by Future Sight faints before the rooms wear off', () => {
  const { battle, user, rival } = quietDuel();
  rival.hp = 1;
  battle.sides[1].slots[0].future = { at: battle.turn, user, move: inUse('future-sight'), name: 'Future Sight' };
  battle.field.rooms.trickroom = 1;
  residual(battle);
  assert.ok(indexOf(battle.events, 'faint') !== -1);
  assert.ok(indexOf(battle.events, 'faint') < indexOf(battle.events, 'fieldEnd'));
});

test('a fighter knocked out by its own ability at the end of the turn faints before Perish Song counts down', () => {
  const { battle, user, rival } = quietDuel();
  user.ability = 'solar-power';
  user.hp = 1;
  battle.field.weather = 'sun';
  battle.field.weatherTurns = 5;
  rival.volatiles.perish = 3;
  residual(battle);
  assert.ok(indexOf(battle.events, 'faint') !== -1);
  assert.ok(indexOf(battle.events, 'faint') < indexOf(battle.events, 'perish'));
});

test('Yawn puts its target to sleep at the end of the next turn', () => {
  const { battle, rival } = quietDuel();
  rival.ability = null;
  rival.volatiles.yawn = 2;
  residual(battle);
  assert.equal(rival.status, null);
  residual(battle);
  assert.equal(rival.status?.kind, 'slp');
  assert.equal(rival.volatiles.yawn, undefined);
});

test('an Encore ends early once the encored move runs out of PP', () => {
  const { battle, rival } = quietDuel();
  rival.volatiles.encore = { key: 'splash', turns: 3 };
  residual(battle);
  assert.deepEqual(rival.volatiles.encore, { key: 'splash', turns: 2 });
  rival.pp.splash = 0;
  residual(battle);
  assert.equal(rival.volatiles.encore, undefined);
  assert.ok(battle.events.some((event) => event.type === 'volatileEnd' && event.kind === 'encore'));
});

test('Wide Guard and the other guards last only for the turn', () => {
  const { battle } = quietDuel();
  battle.sides[0].guards.add('wideguard');
  residual(battle);
  assert.equal(battle.sides[0].guards.size, 0);
});

test('a side condition counts down and is announced when it ends', () => {
  const { battle } = quietDuel();
  battle.sides[0].conds.tailwind = 2;
  residual(battle);
  assert.equal(battle.sides[0].conds.tailwind, 1);
  assert.equal(indexOf(battle.events, 'sideEnd'), -1);
  residual(battle);
  assert.equal(battle.sides[0].conds.tailwind, undefined);
  assert.deepEqual(battle.events.filter((event) => event.type === 'sideEnd'), [{ type: 'sideEnd', side: 0, kind: 'tailwind' }]);
});

test('a room counts down and is announced when it ends', () => {
  const { battle } = quietDuel();
  battle.field.rooms.trickroom = 2;
  residual(battle);
  assert.equal(battle.field.rooms.trickroom, 1);
  assert.equal(indexOf(battle.events, 'fieldEnd'), -1);
  residual(battle);
  assert.equal(battle.field.rooms.trickroom, undefined);
  assert.deepEqual(battle.events.filter((event) => event.type === 'fieldEnd'), [{ type: 'fieldEnd', kind: 'trickroom' }]);
});

test('Perish Song announces each count and knocks its target out at zero', () => {
  const { battle, rival } = quietDuel();
  rival.volatiles.perish = 2;
  residual(battle);
  assert.deepEqual(battle.events.filter((event) => event.type === 'perish'), [{ type: 'perish', side: 1, name: rival.name, count: 1 }]);
  assert.equal(indexOf(battle.events, 'faint'), -1);
  residual(battle);
  assert.equal(rival.hp, 0);
  assert.ok(battle.events.some((event) => event.type === 'faint' && event.side === 1));
});

test('Disable wears off after its turns and names the move it freed', () => {
  const { battle, rival } = quietDuel();
  rival.volatiles.disabled = { key: 'splash', name: 'Splash', turns: 2 };
  residual(battle);
  assert.deepEqual(rival.volatiles.disabled, { key: 'splash', name: 'Splash', turns: 1 });
  assert.equal(indexOf(battle.events, 'volatileEnd'), -1);
  residual(battle);
  assert.equal(rival.volatiles.disabled, undefined);
  assert.deepEqual(battle.events.filter((event) => event.type === 'volatileEnd'), [{ type: 'volatileEnd', side: 1, name: rival.name, kind: 'disable', move: 'Splash' }]);
});

test('Throat Chop ends the uproar of its target at the end of the turn', () => {
  const { battle, user } = duel();
  Object.assign(user.volatiles, { locked: { kind: 'uproar', move: 0, turns: 3 }, uproar: true, throatChop: { turns: 2 } });
  const events = endTurn(battle);
  assert.ok(events.some((event) => event.type === 'volatileEnd' && event.side === 0 && event.kind === 'uproar'));
  assert.equal(user.volatiles.uproar, undefined);
  assert.equal(user.volatiles.locked, undefined);
});
