import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleEvent, BattleState } from '../battle-types.js';
import { createBattle, submit } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';
import { ALL_MOVE_IDS, effectiveness } from '../../../catalog/domain/creatures.js';
import { moveData } from '../moves.js';
import { fighterAt } from './state.js';
import { makeMoveApi } from './move-rule-api.js';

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

test('Lunar Dance with a fighter on the bench knocks out its user without failing', () => {
  const battle = duel([mon('dancer', ['lunar-dance']), mon('bench')]);
  const events = playTurn(battle, 'lunar-dance');
  assert.equal(battle.sides[0].team[0].fainted, true);
  assert.equal(events.some((event) => event.type === 'nothing' && event.side === 0), false);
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

const match = (mine: any[], theirs: any[]) => createBattle({ id: 'move-rule-api', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: mine }, { trainerId: 'b', name: 'B', entries: theirs }] });
const sideActive = (battle: BattleState, sideIndex: number) => fighterAt(battle, { side: sideIndex, slot: 0 });
const choice = (battle: BattleState, sideIndex: number, pick: string | number) => {
  if (typeof pick === 'number') return { type: 'switch' as const, to: pick };
  const index = sideActive(battle, sideIndex).moves.findIndex((move) => move.key === pick);
  assert.notEqual(index, -1, pick);
  return { type: 'move' as const, move: index };
};
const both = (battle: BattleState, mine: string | number, theirs: string | number): BattleEvent[] => {
  const first = choice(battle, 0, mine);
  const second = choice(battle, 1, theirs);
  submit(battle, 0, first);
  return submit(battle, 1, second) ?? [];
};
const eventsOf = (events: BattleEvent[], type: string) => events.filter((event) => event.type === type);
const failedOn = (events: BattleEvent[], sideIndex: number) => events.some((event) => event.type === 'nothing' && event.side === sideIndex);
const api = (battle: BattleState) => makeMoveApi(battle, () => undefined as any);

test('Conversion 2 turns its user into a type that resists the last move of the foe', () => {
  const battle = match([mon('converter', ['conversion-2'])], [mon('rival', ['ember'])]);
  const converter = sideActive(battle, 0);
  sideActive(battle, 1).stats.spd = 999;
  assert.equal(failedOn(both(battle, 'conversion-2', 'ember'), 0), false);
  assert.ok(effectiveness('fire', converter.types) < 1, converter.types.join());
});

test('Gastro Acid fails against an ability that cannot be suppressed', () => {
  const plain = match([mon('acid', ['gastro-acid'])], [mon('rival')]);
  assert.equal(failedOn(both(plain, 'gastro-acid', 'splash'), 0), false);
  const gassed = match([mon('acid', ['gastro-acid'])], [mon('rival')]);
  sideActive(gassed, 1).ability = 'neutralizing-gas';
  assert.ok(failedOn(both(gassed, 'gastro-acid', 'splash'), 0));
});

test('the move API knows the weight and base Attack of a species, and falls back for an unknown one', () => {
  const battle = match([mon('snorlax'), { ...mon('missingno'), finalID: 4999, baseID: 4999 }], [mon('rival')]);
  const [snorlax, unknown] = battle.sides[0].team;
  const moves = api(battle);
  assert.ok(moves.weight(snorlax) > 400);
  assert.equal(moves.baseAttack(snorlax), 110);
  assert.equal(moves.weight(unknown), 50);
  assert.equal(moves.baseAttack(unknown), undefined);
});

test('Metronome only picks supported moves it is allowed to call, each once and none that charge first', () => {
  const pool = api(match([mon('snorlax')], [mon('rival')])).metronomePool();
  assert.ok(pool.length > 100);
  assert.equal(new Set(pool).size, pool.length);
  for (const id of pool) {
    const move = moveData(id);
    assert.ok(move.supported && move.flags.includes('metronome') && !move.flags.includes('charge'), id);
  }
  assert.ok(!pool.includes('solar-beam'));
  assert.ok(pool.includes('tackle') && pool.includes('spikes'));
  assert.ok(!pool.includes('protect'));
});

test('Ally Switch called by Metronome fails in a battle with one fighter a side', () => {
  const battle = match([mon('caller', ['metronome'])], [mon('rival')]);
  const pool = api(battle).metronomePool();
  battle.random = () => (pool.indexOf('ally-switch') + 0.5) / pool.length;
  const events = both(battle, 'metronome', 'splash');
  assert.ok(events.some((event) => event.type === 'move' && event.key === 'ally-switch' && event.called));
  assert.ok(failedOn(events, 0));
  assert.equal(events.some((event) => event.type === 'allySwitch'), false);
});

test('Ally Switch swaps the user and its partner without failing', () => {
  const battle = createBattle({
    id: 'move-rule-api-doubles',
    slots: 2,
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'A', entries: [mon('switcher', ['ally-switch']), mon('partner', ['tackle'])] },
      { trainerId: 'b', name: 'B', entries: [mon('left'), mon('right')] },
    ],
  });
  const [switcher, partner] = [fighterAt(battle, { side: 0, slot: 0 }), fighterAt(battle, { side: 0, slot: 1 })];
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0, aim: { side: 1, slot: 0 } });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.deepEqual([fighterAt(battle, { side: 0, slot: 0 }), fighterAt(battle, { side: 0, slot: 1 })], [partner, switcher]);
  assert.ok(events.some((event) => event.type === 'allySwitch' && event.team === 0));
  assert.equal(failedOn(events, 0), false);
});

test('Quash and Electrify fail on a foe that already moved', () => {
  for (const move of ['quash', 'electrify']) {
    const battle = match([mon('slow', [move])], [mon('quick', ['splash'])]);
    sideActive(battle, 1).stats.spd = 999;
    assert.ok(failedOn(both(battle, move, 'splash'), 0), move);
  }
});

test('Tailwind, Trick Room and Gravity announce what they start, and Trick Room used again ends it', () => {
  const battle = match([mon('setter', ['tailwind', 'trick-room', 'gravity'])], [mon('rival')]);
  assert.ok(both(battle, 'tailwind', 'splash').some((event) => event.type === 'sideStart' && event.side === 0 && event.kind === 'tailwind'));
  assert.ok(both(battle, 'trick-room', 'splash').some((event) => event.type === 'fieldStart' && event.kind === 'trickroom'));
  assert.ok(both(battle, 'trick-room', 'splash').some((event) => event.type === 'fieldEnd' && event.kind === 'trickroom'));
  assert.ok(both(battle, 'gravity', 'splash').some((event) => event.type === 'fieldStart' && event.kind === 'gravity'));
});

test('Psych Up copies the foe boosts and shows them', () => {
  const battle = match([mon('copier', ['psych-up'])], [mon('rival')]);
  sideActive(battle, 1).boosts.atk = 2;
  const [shown] = eventsOf(both(battle, 'psych-up', 'splash'), 'boosts');
  assert.equal(sideActive(battle, 0).boosts.atk, 2);
  assert.ok(shown?.type === 'boosts' && shown.side === 0 && shown.boosts.atk === 2 && shown.boosts.def === 0);
});

test('Heart Swap trades boosts with the foe and shows both sides', () => {
  const battle = match([mon('swapper', ['heart-swap'])], [mon('rival')]);
  const [user, foe] = [sideActive(battle, 0), sideActive(battle, 1)];
  user.boosts.def = 1;
  foe.boosts.atk = 2;
  const events = both(battle, 'heart-swap', 'splash');
  assert.deepEqual([user.boosts.atk, user.boosts.def, foe.boosts.atk, foe.boosts.def], [2, 0, 0, 1]);
  assert.equal(eventsOf(events, 'boosts').length, 2);
  assert.equal(failedOn(events, 0), false);
});

test('Power Split gives both fighters the average of their attacks, and Speed Swap trades Speed, showing the new stats', () => {
  const split = match([mon('splitter', ['power-split'])], [{ ...mon('pikachu'), finalID: 25, baseID: 25 }]);
  const [user, foe] = [sideActive(split, 0), sideActive(split, 1)];
  const atk = Math.floor((user.stats.atk + foe.stats.atk) / 2);
  const satk = Math.floor((user.stats.satk + foe.stats.satk) / 2);
  const events = both(split, 'power-split', 'splash');
  assert.deepEqual([user.stats.atk, user.stats.satk, foe.stats.atk, foe.stats.satk], [atk, satk, atk, satk]);
  assert.ok(eventsOf(events, 'stats').some((event) => event.type === 'stats' && event.side === 1 && event.stats.atk === atk));
  const swap = match([mon('swapper', ['speed-swap'])], [{ ...mon('pikachu'), finalID: 25, baseID: 25 }]);
  const [slow, quick] = [sideActive(swap, 0), sideActive(swap, 1)];
  const [slowSpeed, quickSpeed] = [slow.stats.spd, quick.stats.spd];
  both(swap, 'speed-swap', 'splash');
  assert.deepEqual([slow.stats.spd, quick.stats.spd], [quickSpeed, slowSpeed]);
});

test('Protect used again fails when the roll lands exactly on its odds', () => {
  const battle = match([mon('guard', ['protect'])], [mon('rival')]);
  both(battle, 'protect', 'splash');
  battle.random = () => 1 / 3;
  assert.ok(failedOn(both(battle, 'protect', 'splash'), 0));
});

test('Endure leaves its user at 1 HP against a knockout blow', () => {
  const battle = match([mon('endurer', ['endure'])], [mon('rival', ['tackle'])]);
  const endurer = sideActive(battle, 0);
  endurer.hp = 5;
  both(battle, 'endure', 'tackle');
  assert.equal(endurer.hp, 1);
});

test('Quick Guard, Wide Guard and Crafty Shield are announced and never fail when used in a row', () => {
  for (const [move, kind] of [['quick-guard', 'quickguard'], ['wide-guard', 'wideguard'], ['crafty-shield', 'craftyshield']] as const) {
    const battle = match([mon('guard', [move])], [mon('rival')]);
    assert.ok(both(battle, move, 'splash').some((event) => event.type === 'sideStart' && event.side === 0 && event.kind === kind), move);
    battle.random = () => 0.99;
    assert.equal(failedOn(both(battle, move, 'splash'), 0), false, move);
  }
});

test('Protect right after Quick Guard or Wide Guard can fail, but not right after Crafty Shield', () => {
  for (const [move, fails] of [['quick-guard', true], ['wide-guard', true], ['crafty-shield', false]] as const) {
    const battle = match([mon('guard', [move, 'protect'])], [mon('rival')]);
    both(battle, move, 'splash');
    battle.random = () => 0.99;
    assert.equal(failedOn(both(battle, 'protect', 'splash'), 0), fails, move);
  }
});

test('Quick Guard used again through Instruct in the same turn fails, since it is already up', () => {
  const battle = createBattle({
    id: 'move-rule-api',
    random: () => 0,
    sides: [
      { trainerId: 'a', name: 'A', entries: [{ ...mon('instructor', ['instruct']), finalID: 6, baseID: 6 }] },
      { trainerId: 'b', name: 'B', entries: [mon('guard', ['quick-guard'])] },
    ],
  });
  const events = both(battle, 'instruct', 'quick-guard');
  const raised = events.filter((event) => event.type === 'sideStart' && event.side === 1 && event.kind === 'quickguard');
  assert.equal(raised.length, 1);
  assert.ok(failedOn(events, 1));
});

test('the second of two allies raising Wide Guard in the same turn fails', () => {
  const battle = createBattle({
    id: 'move-rule-api-doubles',
    slots: 2,
    random: rng(1),
    sides: [
      { trainerId: 'a', name: 'A', entries: [mon('first', ['wide-guard']), mon('second', ['wide-guard'])] },
      { trainerId: 'b', name: 'B', entries: [mon('left'), mon('right')] },
    ],
  });
  submit(battle, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.equal(events.filter((event) => event.type === 'sideStart' && event.kind === 'wideguard').length, 1);
  assert.equal(events.filter((event) => event.type === 'nothing' && event.side === 0).length, 1);
});

test('Spikes stack up to three layers, announced with the count, and a fourth fails', () => {
  const battle = match([mon('setter', ['spikes'])], [mon('rival')]);
  for (const layers of [1, 2, 3]) {
    const events = both(battle, 'spikes', 'splash');
    assert.ok(events.some((event) => event.type === 'sideStart' && event.side === 1 && event.kind === 'spikes' && event.layers === layers), `${layers}`);
  }
  assert.ok(failedOn(both(battle, 'spikes', 'splash'), 0));
  assert.equal(battle.sides[1].hazards.spikes, 3);
});

test('Stealth Rock is set once, announced without layers, and fails a second time', () => {
  const battle = match([mon('setter', ['stealth-rock'])], [mon('rival')]);
  const [started] = eventsOf(both(battle, 'stealth-rock', 'splash'), 'sideStart');
  assert.deepEqual(started, { type: 'sideStart', side: 1, kind: 'stealthrock' });
  assert.ok(failedOn(both(battle, 'stealth-rock', 'splash'), 0));
});

test('Toxic Spikes stack up to two layers on the foe side and fail after that', () => {
  const battle = match([mon('setter', ['toxic-spikes'])], [mon('rival')]);
  assert.equal(failedOn(both(battle, 'toxic-spikes', 'splash'), 0), false);
  assert.equal(battle.sides[1].toxicSpikes, 1);
  assert.equal(failedOn(both(battle, 'toxic-spikes', 'splash'), 0), false);
  assert.ok(failedOn(both(battle, 'toxic-spikes', 'splash'), 0));
  assert.equal(battle.sides[1].toxicSpikes, 2);
});

test('Court Change swaps the hazards and conditions of both sides', () => {
  const battle = match([mon('swapper', ['court-change'])], [mon('rival')]);
  battle.sides[0].hazards.stealthrock = true;
  battle.sides[1].conds.tailwind = 3;
  const events = both(battle, 'court-change', 'splash');
  assert.deepEqual([battle.sides[0].hazards.stealthrock, battle.sides[1].hazards.stealthrock], [false, true]);
  assert.ok(battle.sides[0].conds.tailwind);
  assert.equal(eventsOf(events, 'courtChange').length, 1);
});

test('Heal Bell cures every standing teammate, on the field or not, and fails when nobody needs it', () => {
  const battle = match([mon('healer', ['heal-bell']), mon('bench'), mon('fallen')], [mon('rival')]);
  const [healer, bench, fallen] = battle.sides[0].team;
  healer.status = { kind: 'par', turns: 0 };
  bench.status = { kind: 'psn', turns: 0 };
  Object.assign(fallen, { hp: 0, fainted: true, status: { kind: 'brn', turns: 0 } });
  const events = both(battle, 'heal-bell', 'splash');
  assert.deepEqual([healer.status, bench.status, fallen.status?.kind], [null, null, 'brn']);
  assert.ok(events.some((event) => event.type === 'teamCured' && event.side === 0));
  assert.equal(eventsOf(events, 'cure').length, 1);
  assert.equal(failedOn(events, 0), false);
  const again = both(battle, 'heal-bell', 'splash');
  assert.ok(failedOn(again, 0));
  assert.equal(eventsOf(again, 'teamCured').length, 0);
});

test('Heal Bell with only a benched teammate to cure still works', () => {
  const battle = match([mon('healer', ['heal-bell']), mon('bench')], [mon('rival')]);
  battle.sides[0].team[1].status = { kind: 'psn', turns: 0 };
  assert.equal(failedOn(both(battle, 'heal-bell', 'splash'), 0), false);
  assert.equal(battle.sides[0].team[1].status, null);
});

test('Baton Pass hands over boosts and the substitute, while Shed Tail hands over only a new substitute', () => {
  const passing = match([mon('passer', ['baton-pass']), mon('bench')], [mon('rival')]);
  const passer = passing.sides[0].team[0];
  passer.boosts.atk = 2;
  passer.volatiles.substitute = 40;
  both(passing, 'baton-pass', 'splash');
  assert.deepEqual([passing.sides[0].team[1].boosts.atk, passing.sides[0].team[1].volatiles.substitute], [2, 40]);
  const shedding = match([mon('shedder', ['shed-tail']), mon('bench')], [mon('rival')]);
  const shedder = shedding.sides[0].team[0];
  shedder.boosts.atk = 2;
  shedder.volatiles.aquaRing = true;
  both(shedding, 'shed-tail', 'splash');
  const bench = shedding.sides[0].team[1];
  assert.deepEqual([bench.boosts.atk, bench.volatiles.aquaRing, bench.volatiles.substitute], [0, undefined, Math.floor(shedder.stats.hp / 4)]);
});

test('Future Sight still lands on the foe slot after the foe fainted earlier in the turn', () => {
  const battle = match([mon('seer', ['future-sight'])], [mon('bomber', ['explosion']), mon('bench')]);
  const seer = sideActive(battle, 0);
  Object.assign(seer, { hp: 10_000, stats: { ...seer.stats, hp: 10_000 } });
  sideActive(battle, 1).stats.spd = 999;
  both(battle, 'future-sight', 'explosion');
  assert.ok(battle.sides[1].slots[0].future);
  assert.equal(battle.sides[0].slots[0].future, undefined);
});

test('Future Sight lands on the foe at the end of the second turn after it was used', () => {
  const battle = match([mon('seer', ['future-sight', 'splash'])], [mon('rival')]);
  const landed = (events: BattleEvent[]) => events.some((event) => event.type === 'futureHit' && event.side === 1);
  assert.equal(landed(both(battle, 'future-sight', 'splash')), false);
  assert.equal(landed(both(battle, 'splash', 'splash')), false);
  assert.ok(landed(both(battle, 'splash', 'splash')));
});

const copyAfterTackle = (move: string, setUp: (battle: BattleState) => void = () => {}) => {
  const battle = match([mon('copier', [move, 'splash']), mon('bench')], [mon('rival', ['tackle', 'splash'])]);
  sideActive(battle, 1).stats.spd = 999;
  setUp(battle);
  return { battle, copier: battle.sides[0].team[0], events: both(battle, move, 'tackle') };
};
const keys = (fighter: any) => fighter.moves.map((move: any) => move.key);

test('Mimic learns the last move of the foe with at most 5 PP, and forgets it on leaving the field', () => {
  const { battle, copier, events } = copyAfterTackle('mimic');
  assert.deepEqual(keys(copier), ['tackle', 'splash']);
  assert.equal(copier.pp.tackle, 5);
  assert.ok(events.some((event) => event.type === 'learned' && event.side === 0 && event.move === moveData('tackle').name));
  both(battle, 1, 'splash');
  assert.deepEqual(keys(copier), ['mimic', 'splash']);
});

test('Sketch learns the last move of the foe for good, with its full PP', () => {
  const { battle, copier } = copyAfterTackle('sketch');
  assert.deepEqual(keys(copier), ['tackle', 'splash']);
  assert.equal(copier.pp.tackle, moveData('tackle').pp);
  both(battle, 1, 'splash');
  assert.deepEqual(keys(copier), ['tackle', 'splash']);
});

const UNSUPPORTED = ALL_MOVE_IDS.find((id) => moveData(id)?.supported === false && !moveData(id)?.flags.includes('failmimic'));
const copyLast = (move: string, last: string | undefined) => {
  const battle = match([mon('copier', [move, 'splash'])], [mon('rival', ['splash'])]);
  sideActive(battle, 0).stats.spd = 999;
  sideActive(battle, 1).volatiles.lastMove = last;
  return failedOn(both(battle, move, 'splash'), 0);
};

test('Mimic and Sketch fail when the foe has not moved or the user knows the move already', () => {
  assert.ok(copyLast('mimic', undefined));
  assert.ok(copyLast('sketch', undefined));
  assert.ok(copyLast('mimic', 'splash'));
});

test('Mimic cannot copy the moves that refuse it, and Sketch the moves that refuse Sketch', () => {
  assert.ok(copyLast('mimic', 'chatter'));
  assert.equal(copyLast('sketch', 'chatter'), false);
  assert.ok(copyLast('sketch', 'dark-void'));
  assert.equal(copyLast('mimic', 'dark-void'), false);
});

test('Mimic cannot copy a move the battle does not support', () => {
  assert.ok(UNSUPPORTED);
  assert.ok(copyLast('mimic', UNSUPPORTED));
});

test('Mimic with no move slot of its own to fill fails', () => {
  const battle = match([mon('copier', ['mimic'])], [mon('rival', ['tackle'])]);
  const [copier, foe] = [sideActive(battle, 0), sideActive(battle, 1)];
  foe.volatiles.lastMove = 'tackle';
  battle.events = [];
  api(battle).copyMove(copier, foe, { ...moveData('mimic'), slot: null } as any, { permanent: false });
  assert.ok(failedOn(battle.events, 0));
  assert.deepEqual(keys(copier), ['mimic']);
});
