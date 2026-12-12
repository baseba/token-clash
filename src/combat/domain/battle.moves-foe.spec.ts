import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, STRUGGLE_MOVE, submit, validActions } from './battle.js';
import { rng } from '../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let nextFighterId = 0;
const mon = (finalID: number, moves: string[], extra: Record<string, unknown> = {}): any => ({ id: `m${nextFighterId++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });
const battle = (first: any, second: any, slots: 1 | 2 = 1) =>
  createBattle({ id: 'x', slots, random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [first].flat() }, { trainerId: 'b', name: 'B', entries: [second].flat() }] });
const active = (battleState: any, side: number) => battleState.sides[side].team[battleState.sides[side].slots[0].fighter];
const slotOf = (battleState: any, side: number, move: string) => active(battleState, side).moves.findIndex((known: any) => known.key === move);
const turn = (battleState: any, mine: string, theirs: string): any[] => {
  submit(battleState, 0, { type: 'move', move: slotOf(battleState, 0, mine) });
  return submit(battleState, 1, { type: 'move', move: slotOf(battleState, 1, theirs) }) ?? [];
};
const failed = (events: any[], side: number) => events.find((event) => event.type === 'nothing' && event.side === side);
const stopped = (events: any[], side: number) => events.find((event) => event.type === 'cant' && event.side === side);
const announced = (events: any[], side: number) => events.filter((event) => event.type === 'volatile' && event.side === side);
const choosable = (battleState: any, side: number) =>
  validActions(battleState, side).filter((action: any) => action.type === 'move').map((action: any) => (action.move === STRUGGLE_MOVE ? 'struggle' : active(battleState, side).moves[action.move].key));
const canSwitch = (battleState: any, side: number) => validActions(battleState, side).some((action: any) => action.type === 'switch');
const hurtBy = (events: any[], side: number, cause: string) => events.filter((event) => event.type === 'hurt' && event.side === side && event.cause === cause).map((event) => event.amount);
const damaged = (events: any[], side: number) => events.some((event) => event.type === 'damage' && event.side === side && event.amount > 0);
const used = (events: any[], side: number) => events.filter((event) => event.type === 'move' && event.side === side).map((event) => event.key);
const charizard = (moves: string[]) => mon(6, moves);
const snorlax = (moves: string[] = ['splash']) => mon(143, moves);
const gengar = (moves: string[]) => mon(94, moves);

test('Torment keeps the foe from using the same move twice in a row', () => {
  const battleState = battle(charizard(['torment', 'splash']), snorlax(['tackle', 'splash']));
  turn(battleState, 'torment', 'tackle');
  assert.deepEqual(choosable(battleState, 1), ['splash']);
  turn(battleState, 'splash', 'splash');
  assert.deepEqual(choosable(battleState, 1), ['tackle']);
});

for (const move of ['outrage', 'rollout', 'solar-beam']) {
  test(`Torment does not stop a foe that has to go on with ${move}`, () => {
    const battleState = battle(charizard(['torment', 'splash']), snorlax([move, 'splash']));
    battleState.random = () => 0.5;
    turn(battleState, 'torment', move);
    assert.deepEqual(choosable(battleState, 1), [move]);
    const events = turn(battleState, 'splash', move);
    assert.equal(stopped(events, 1), undefined);
    assert.ok(damaged(events, 0));
  });
}

for (const [move, limit, after] of [
  ['outrage', 'imprison', 'tackle'],
  ['outrage', 'disable', 'tackle'],
  ['rollout', 'imprison', 'tackle'],
  ['solar-beam', 'imprison', 'tackle'],
  ['geomancy', 'taunt', 'tackle'],
  ['uproar', 'imprison', 'uproar'],
]) {
  test(`${limit} stops a foe that has to go on with ${move}, which leaves it with ${after}`, () => {
    const battleState = battle(charizard([limit, move, 'splash']), snorlax([move, 'tackle']));
    battleState.random = () => 0.5;
    turn(battleState, 'splash', move);
    assert.deepEqual(choosable(battleState, 1), [move]);
    const events = turn(battleState, limit, move);
    assert.equal(stopped(events, 1).reason, limit);
    assert.deepEqual(choosable(battleState, 1), [after]);
  });
}

test('Torment that lands earlier in the turn does not stop the move the foe already chose', () => {
  const battleState = battle(charizard(['torment', 'splash']), snorlax(['tackle', 'splash']));
  turn(battleState, 'splash', 'tackle');
  const events = turn(battleState, 'torment', 'tackle');
  assert.equal(stopped(events, 1), undefined);
  assert.ok(damaged(events, 0));
  assert.deepEqual(choosable(battleState, 1), ['splash']);
});

test('Taunt bars status moves for three turns, counted from the next turn when the foe had already moved', () => {
  const turnsBarred = (battleState: any) =>
    [1, 2, 3, 4].filter(() => {
      const barred = !choosable(battleState, 1).includes('growl');
      turn(battleState, 'splash', 'tackle');
      return barred;
    }).length;
  const movedFirst = battle(snorlax(['taunt', 'splash']), charizard(['growl', 'tackle']));
  turn(movedFirst, 'taunt', 'growl');
  assert.equal(turnsBarred(movedFirst), 3);
  const movesLater = battle(charizard(['taunt', 'splash']), snorlax(['growl', 'tackle']));
  const events = turn(movesLater, 'taunt', 'growl');
  assert.equal(stopped(events, 1).reason, 'taunt');
  assert.equal(turnsBarred(movesLater), 2);
});

test('sleep counts down before Taunt stops a move, so only a foe that wakes up is stopped by the Taunt', () => {
  const tauntedAsleep = (turnsLeft: number) => {
    const battleState = battle(charizard(['taunt', 'splash']), snorlax(['growl', 'tackle']));
    active(battleState, 1).status = { kind: 'slp', turns: turnsLeft };
    return [stopped(turn(battleState, 'taunt', 'growl'), 1).reason, active(battleState, 1).status?.turns];
  };
  assert.deepEqual(tauntedAsleep(3), ['slp', 2]);
  assert.deepEqual(tauntedAsleep(1), ['taunt', undefined]);
});

test('Throat Chop that lands before the foe moves stops the sound move the foe had chosen', () => {
  const battleState = battle(charizard(['throat-chop', 'splash']), snorlax(['hyper-voice', 'tackle']));
  const events = turn(battleState, 'throat-chop', 'hyper-voice');
  assert.equal(stopped(events, 1).reason, 'throatChop');
  assert.deepEqual(used(events, 1), []);
});

test('Heal Block keeps the foe from healing for five turns', () => {
  const battleState = battle(charizard(['heal-block', 'splash']), snorlax(['recover', 'splash']));
  const events = turn(battleState, 'heal-block', 'splash');
  assert.deepEqual(announced(events, 1).map((event) => event.kind), ['healblock']);
  const blocked = [1, 2, 3, 4, 5].map(() => {
    const stillBlocked = !choosable(battleState, 1).includes('recover');
    turn(battleState, 'splash', 'splash');
    return stillBlocked;
  });
  assert.deepEqual(blocked, [true, true, true, true, false]);
});

test('Imprison fails when no foe knows a move the user knows', () => {
  const battleState = battle(charizard(['imprison', 'tackle']), snorlax(['growl', 'splash']));
  assert.ok(failed(turn(battleState, 'imprison', 'splash'), 0));
  assert.equal(active(battleState, 0).volatiles.imprison, undefined);
});

test('Imprison works when only one of the two foes shares a move with the user', () => {
  const battleState = battle([charizard(['imprison', 'tackle']), snorlax()], [snorlax(['tackle']), snorlax(['growl'])], 2);
  submit(battleState, 0, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  const events = submit(battleState, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  assert.ok(announced(events, 0).some((event) => event.kind === 'imprison'));
  assert.equal(battleState.sides[0].team[0].volatiles.imprison, true);
});

test('Encore fails on a foe that has not moved yet and on a foe whose last move was Encore', () => {
  const battleState = battle(snorlax(['encore', 'splash']), charizard(['encore', 'splash']));
  const events = turn(battleState, 'encore', 'encore');
  assert.ok(failed(events, 1));
  assert.ok(failed(events, 0));
  assert.equal(active(battleState, 0).volatiles.encore, undefined);
  assert.equal(active(battleState, 1).volatiles.encore, undefined);
});

test('Encore locks the foe into its last move, naming it, and fails while it lasts', () => {
  const battleState = battle(charizard(['encore', 'splash']), snorlax(['growl', 'tackle']));
  turn(battleState, 'splash', 'tackle');
  const events = turn(battleState, 'encore', 'tackle');
  assert.deepEqual(announced(events, 1).map((event) => [event.kind, event.move]), [['encore', 'Placaje']]);
  assert.deepEqual(choosable(battleState, 1), ['tackle']);
  assert.ok(failed(turn(battleState, 'encore', 'tackle'), 0));
});

test('Encore fails on a foe that spent the last PP of its last move', () => {
  const battleState = battle(charizard(['encore', 'splash']), snorlax(['growl', 'tackle']));
  active(battleState, 1).pp.tackle = 1;
  turn(battleState, 'splash', 'tackle');
  const events = turn(battleState, 'encore', 'growl');
  assert.ok(failed(events, 0));
  assert.deepEqual(announced(events, 1), []);
});

test('Encore holds a foe that already moved for the next three turns, and one that had not moved yet for the next two', () => {
  const turnsHeld = (battleState: any) =>
    [1, 2, 3, 4].filter(() => {
      const held = choosable(battleState, 1).join() === 'growl';
      turn(battleState, 'splash', 'growl');
      return held;
    }).length;
  const movedFirst = battle(snorlax(['encore', 'splash']), charizard(['growl', 'tackle']));
  turn(movedFirst, 'encore', 'growl');
  assert.equal(turnsHeld(movedFirst), 3);
  const movesLater = battle(charizard(['encore', 'splash']), snorlax(['growl', 'tackle']));
  turn(movesLater, 'splash', 'growl');
  turn(movesLater, 'encore', 'growl');
  assert.equal(turnsHeld(movesLater), 2);
});

test('Encore that lands before the foe moves makes it use the encored move that same turn', () => {
  const battleState = battle(charizard(['encore', 'splash']), snorlax(['tackle', 'growl']));
  turn(battleState, 'splash', 'tackle');
  const foe = active(battleState, 1);
  const growlLeft = foe.pp.growl;
  const events = turn(battleState, 'encore', 'growl');
  assert.deepEqual(used(events, 1), ['tackle']);
  assert.equal(foe.pp.growl, growlLeft);
});

test('a status move that Encore swaps in for a faster move is not taken for a Prankster move, so it works on a Dark type', () => {
  const battleState = battle(mon(197, ['encore', 'splash']), snorlax(['growl', 'quick-attack']));
  active(battleState, 0).ability = 'prankster';
  turn(battleState, 'splash', 'growl');
  const events = turn(battleState, 'encore', 'quick-attack');
  assert.deepEqual(used(events, 1), ['growl']);
  assert.equal(active(battleState, 0).boosts.atk, -2);
});

test('Encore that lands before the foe moves does not replace a Struggle', () => {
  const battleState = battle(charizard(['encore', 'torment']), snorlax(['tackle']));
  turn(battleState, 'torment', 'tackle');
  submit(battleState, 0, { type: 'move', move: slotOf(battleState, 0, 'encore') });
  const events = submit(battleState, 1, { type: 'move', move: STRUGGLE_MOVE }) ?? [];
  assert.equal(active(battleState, 1).volatiles.encore.key, 'tackle');
  assert.deepEqual(used(events, 1), ['struggle']);
});

test('Encore that lands first makes the foe use Gigaton Hammer twice in a row, and then leaves it only Struggle', () => {
  const battleState = battle(charizard(['encore', 'splash']), snorlax(['gigaton-hammer', 'tackle']));
  active(battleState, 0).hp = active(battleState, 0).stats.hp = 100_000;
  turn(battleState, 'splash', 'gigaton-hammer');
  const events = turn(battleState, 'encore', 'tackle');
  assert.deepEqual(used(events, 1), ['gigaton-hammer']);
  assert.ok(damaged(events, 0));
  assert.deepEqual(choosable(battleState, 1), ['struggle']);
});

for (const [limit, encored] of [['torment', 'tackle'], ['disable', 'tackle'], ['taunt', 'growl']]) {
  test(`Encore leaves only Struggle while ${limit} bars the encored move`, () => {
    const battleState = battle(charizard(['encore', limit, 'splash']), snorlax(['tackle', 'growl']));
    turn(battleState, 'splash', encored);
    turn(battleState, 'encore', encored);
    turn(battleState, limit, encored);
    assert.deepEqual(choosable(battleState, 1), ['struggle']);
  });
}

test('Disable bars the last move the foe used, naming it, and fails on a foe that has not moved', () => {
  const battleState = battle(charizard(['disable', 'splash']), snorlax(['growl', 'tackle']));
  assert.ok(failed(turn(battleState, 'disable', 'tackle'), 0));
  const events = turn(battleState, 'disable', 'growl');
  assert.deepEqual(announced(events, 1).map((event) => [event.kind, event.move]), [['disable', 'Placaje']]);
  assert.deepEqual(choosable(battleState, 1), ['growl']);
});

test('Disable that lands before the foe moves stops the move the foe had chosen', () => {
  const battleState = battle(charizard(['disable', 'splash']), snorlax(['growl', 'tackle']));
  turn(battleState, 'splash', 'tackle');
  const events = turn(battleState, 'disable', 'tackle');
  assert.deepEqual([stopped(events, 1).reason, stopped(events, 1).move], ['disable', 'Placaje']);
  assert.deepEqual(used(events, 1), []);
});

const turnsDisabled = (battleState: any, move: string) =>
  [1, 2, 3, 4, 5, 6].filter(() => {
    const barred = !choosable(battleState, 1).includes(move);
    turn(battleState, 'splash', 'growl');
    return barred;
  }).length;

test('Disable bars a move for four turns, counted from the next turn when the foe had already moved', () => {
  const movedFirst = battle(snorlax(['disable', 'splash']), charizard(['growl', 'tackle']));
  turn(movedFirst, 'disable', 'tackle');
  assert.equal(turnsDisabled(movedFirst, 'tackle'), 4);
  const movesLater = battle(charizard(['disable', 'splash']), snorlax(['growl', 'tackle']));
  turn(movesLater, 'splash', 'tackle');
  turn(movesLater, 'disable', 'tackle');
  assert.equal(turnsDisabled(movesLater, 'tackle'), 3);
});

test('Cursed Body bars the move that hit it for the three turns after that one', () => {
  const battleState = battle(mon(94, ['splash'], { abilityChoice: 'cursed-body' }), snorlax(['growl', 'bite']));
  battleState.random = () => 0;
  const events = turn(battleState, 'splash', 'bite');
  assert.deepEqual(announced(events, 1).map((event) => event.kind), ['disable']);
  assert.equal(turnsDisabled(battleState, 'bite'), 3);
});

test('Spite takes four PP from the last move the foe used', () => {
  const battleState = battle(charizard(['spite', 'splash']), snorlax(['growl', 'tackle']));
  const foe = active(battleState, 1);
  turn(battleState, 'splash', 'tackle');
  const events = turn(battleState, 'spite', 'growl');
  const spent = events.find((event) => event.type === 'pp');
  assert.deepEqual([spent.side, spent.name, spent.move, spent.lost], [1, foe.name, 'Placaje', 4]);
  assert.equal(foe.pp.tackle, 35 - 1 - 4);
});

test('Spite takes only the PP the move has left', () => {
  const battleState = battle(charizard(['spite', 'splash']), snorlax(['growl', 'tackle']));
  const foe = active(battleState, 1);
  turn(battleState, 'splash', 'tackle');
  foe.pp.tackle = 2;
  const events = turn(battleState, 'spite', 'growl');
  assert.equal(events.find((event) => event.type === 'pp').lost, 2);
  assert.equal(foe.pp.tackle, 0);
});

test('Spite fails on a foe that has not moved and on a move with no PP left', () => {
  const unmoved = battle(charizard(['spite']), snorlax(['tackle']));
  const early = turn(unmoved, 'spite', 'tackle');
  assert.ok(failed(early, 0));
  assert.ok(!early.some((event) => event.type === 'pp'));
  const drained = battle(charizard(['spite', 'splash']), snorlax(['growl', 'tackle']));
  turn(drained, 'splash', 'tackle');
  active(drained, 1).pp.tackle = 0;
  const events = turn(drained, 'spite', 'growl');
  assert.ok(failed(events, 0));
  assert.ok(!events.some((event) => event.type === 'pp'));
});

test('Yawn puts the foe to sleep at the end of the next turn, and fails on a drowsy foe', () => {
  const battleState = battle(charizard(['yawn', 'splash']), snorlax());
  assert.deepEqual(announced(turn(battleState, 'yawn', 'splash'), 1).map((event) => event.kind), ['yawn']);
  assert.ok(failed(turn(battleState, 'yawn', 'splash'), 0));
  assert.equal(active(battleState, 1).status?.kind, 'slp');
});

test('Yawn fails on a foe that already has a status and on a foe behind Safeguard', () => {
  const statused = battle(charizard(['yawn']), snorlax());
  active(statused, 1).status = { kind: 'par' };
  assert.ok(failed(turn(statused, 'yawn', 'splash'), 0));
  assert.equal(active(statused, 1).volatiles.yawn, undefined);
  const guarded = battle(charizard(['splash', 'yawn']), snorlax(['safeguard', 'splash']));
  turn(guarded, 'splash', 'safeguard');
  assert.ok(failed(turn(guarded, 'yawn', 'splash'), 0));
  assert.equal(active(guarded, 1).volatiles.yawn, undefined);
});

test('Nightmare fails on a foe that is awake', () => {
  const battleState = battle(charizard(['nightmare']), snorlax());
  assert.equal(failed(turn(battleState, 'nightmare', 'splash'), 0)?.reason, 'notAsleep');
  assert.equal(active(battleState, 1).volatiles.nightmare, undefined);
});

test('Curse from a non-Ghost user fails when none of its stats can move', () => {
  const battleState = battle(snorlax(['curse']), charizard(['splash']));
  active(battleState, 0).boosts = { atk: 6, def: 6, satk: 0, sdef: 0, spd: -6, acc: 0, eva: 0 };
  assert.ok(failed(turn(battleState, 'curse', 'splash'), 0));
});

test('Curse from a Ghost user spends half its max HP to make the foe lose a quarter every turn', () => {
  const battleState = battle(gengar(['curse']), snorlax());
  const [user, foe] = [active(battleState, 0), active(battleState, 1)];
  const events = turn(battleState, 'curse', 'splash');
  assert.deepEqual(hurtBy(events, 0, 'cost'), [Math.floor(user.stats.hp / 2)]);
  assert.deepEqual(announced(events, 1).map((event) => event.kind), ['curse']);
  assert.deepEqual(hurtBy(events, 1, 'curse'), [Math.floor(foe.stats.hp / 4)]);
  assert.deepEqual(user.boosts, { atk: 0, def: 0, satk: 0, sdef: 0, spd: 0, acc: 0, eva: 0 });
});

test('Curse from a Ghost user fails at no cost on a foe already cursed', () => {
  const battleState = battle(gengar(['curse']), snorlax());
  const user = active(battleState, 0);
  turn(battleState, 'curse', 'splash');
  const hpAfterFirst = user.hp;
  assert.ok(failed(turn(battleState, 'curse', 'splash'), 0));
  assert.equal(user.hp, hpAfterFirst);
});

test('Foresight and Odor Sleuth let Normal moves hit a Ghost, and Miracle Eye lets Psychic moves hit a Dark type', () => {
  for (const [setUp, attack, foeId, kind] of [['foresight', 'tackle', 94, 'foresight'], ['odor-sleuth', 'tackle', 94, 'foresight'], ['miracle-eye', 'confusion', 197, 'miracleeye']] as const) {
    const unseen = battle(charizard([setUp, attack]), mon(foeId, ['splash']));
    assert.equal(damaged(turn(unseen, attack, 'splash'), 1), false, setUp);
    const seen = battle(charizard([setUp, attack]), mon(foeId, ['splash']));
    assert.deepEqual(announced(turn(seen, setUp, 'splash'), 1).map((event) => event.kind), [kind], setUp);
    assert.equal(damaged(turn(seen, attack, 'splash'), 1), true, setUp);
  }
});

test('Mean Look, Block and Spider Web keep the foe from switching out, and fail on a foe already trapped', () => {
  for (const move of ['mean-look', 'block', 'spider-web']) {
    const battleState = battle(charizard([move]), [snorlax(), snorlax()]);
    assert.equal(canSwitch(battleState, 1), true, move);
    assert.deepEqual(announced(turn(battleState, move, 'splash'), 1).map((event) => event.kind), ['trapped'], move);
    assert.equal(canSwitch(battleState, 1), false, move);
    const again = turn(battleState, move, 'splash');
    assert.ok(failed(again, 0), move);
    assert.deepEqual(announced(again, 1), [], move);
  }
});

test('Octolock traps the foe and lowers its Defense and Special Defense every turn, and fails on a foe already locked', () => {
  const battleState = battle(charizard(['octolock']), [snorlax(), snorlax()]);
  const foe = active(battleState, 1);
  const events = turn(battleState, 'octolock', 'splash');
  assert.deepEqual(announced(events, 1).map((event) => event.kind), ['octolock']);
  assert.equal(canSwitch(battleState, 1), false);
  assert.deepEqual([foe.boosts.def, foe.boosts.sdef], [-1, -1]);
  assert.ok(failed(turn(battleState, 'octolock', 'splash'), 0));
  assert.deepEqual([foe.boosts.def, foe.boosts.sdef], [-2, -2]);
});

test('Electrify turns the next move of the foe into an Electric one, and fails on a foe that already moved', () => {
  const battleState = battle(mon(51, ['electrify', 'splash']), snorlax(['tackle']));
  assert.equal(damaged(turn(battleState, 'splash', 'tackle'), 0), true);
  const events = turn(battleState, 'electrify', 'tackle');
  assert.deepEqual(announced(events, 1).map((event) => event.kind), ['electrify']);
  assert.equal(damaged(events, 0), false);
  const late = battle(snorlax(['electrify']), charizard(['splash']));
  assert.ok(failed(turn(late, 'electrify', 'splash'), 0));
  assert.equal(active(late, 1).volatiles.electrify, undefined);
});

test('Gastro Acid lands on a foe that has no ability in battle', () => {
  const battleState = battle(charizard(['gastro-acid']), mon(493, ['splash']));
  assert.equal(active(battleState, 1).ability, null);
  assert.deepEqual(announced(turn(battleState, 'gastro-acid', 'splash'), 1).map((event) => event.kind), ['gastroacid']);
});

test('Destiny Bond takes down the foe that knocks the user out, and fails right after another Destiny Bond', () => {
  const bonded = battle([charizard(['destiny-bond']), snorlax()], snorlax(['tackle']));
  active(bonded, 0).hp = 1;
  const events = turn(bonded, 'destiny-bond', 'tackle');
  assert.deepEqual(announced(events, 0).map((event) => event.kind), ['destinybond']);
  assert.ok(events.some((event) => event.type === 'destinyBond'));
  assert.equal(bonded.sides[1].team[0].hp, 0);
  const twice = battle(charizard(['destiny-bond']), snorlax());
  turn(twice, 'destiny-bond', 'splash');
  assert.ok(failed(turn(twice, 'destiny-bond', 'splash'), 0));
});

test('Grudge empties the PP of the move that knocks the user out', () => {
  const battleState = battle([charizard(['grudge']), snorlax()], snorlax(['tackle']));
  active(battleState, 0).hp = 1;
  const events = turn(battleState, 'grudge', 'tackle');
  assert.deepEqual(announced(events, 0).map((event) => event.kind), ['grudge']);
  assert.ok(events.some((event) => event.type === 'grudge'));
  assert.equal(battleState.sides[1].team[0].pp.tackle, 0);
});

test('Perish Song fails when every fighter already hears it', () => {
  const battleState = battle(charizard(['perish-song']), snorlax());
  turn(battleState, 'perish-song', 'splash');
  assert.ok(failed(turn(battleState, 'perish-song', 'splash'), 0));
});

test('Snatch announces that the user waits to steal a move', () => {
  const battleState = battle(charizard(['snatch']), snorlax());
  assert.deepEqual(announced(turn(battleState, 'snatch', 'splash'), 0).map((event) => event.kind), ['snatch']);
});
