import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_MOVE_IDS, moveReach } from '../../catalog/domain/creatures.js';
import { type Action, type BattleEvent, type BattleSideInput, type BattleState, choices, createBattle, submit, validActions } from './battle.js';
import { aimedTarget, moveData, onlyInDoubles, worksInDoubles, worksInFormat } from './moves.js';
import { fighterAt, slotAt } from './engine/state.js';
import { resolveTargets, targetOptions } from './engine/targeting.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[] = ['splash'], extra: object = {}): any => ({ id: `ds${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves, ...extra });

const SNORLAX = 143;
const ELECTRODE = 101;
const PIKACHU = 25;
const BULBASAUR = 1;
const DRAGONITE = 149;

const USER = { side: 0, slot: 0 };
const ALLY = { side: 0, slot: 1 };
const LEFT = { side: 1, slot: 0 };
const RIGHT = { side: 1, slot: 1 };
const FIRST: Action = { type: 'move', move: 0 };
const aimAt = (aim: { side: number; slot: number }): Action => ({ type: 'move', move: 0, aim });
const RESTING = () => [mon(SNORLAX), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)];

function duel(ours: BattleSideInput['entries'], theirs: BattleSideInput['entries'] = RESTING()): BattleState {
  return createBattle({ id: 'support', slots: 2, random: () => 0.5, sides: [{ trainerId: 'a', name: 'Ana', entries: ours }, { trainerId: 'b', name: 'Beto', entries: theirs }] });
}

function play(battle: BattleState, ours: Action[], theirs: Action[] = [FIRST, FIRST]): BattleEvent[] {
  submit(battle, 0, ...ours);
  return submit(battle, 1, ...theirs) ?? [];
}

const lost = (battle: BattleState, at: { side: number; slot: number }) => fighterAt(battle, at).stats.hp - fighterAt(battle, at).hp;

const movedOrder = (events: BattleEvent[]): string[] =>
  events.flatMap((event) => (event.type === 'move' && 'side' in event && 'slot' in event ? [`${event.side}:${event.slot}`] : []));

test('Helping Hand makes the partner hit harder that turn', () => {
  const helped = duel([mon(SNORLAX, ['helping-hand']), mon(SNORLAX, ['tackle']), mon(SNORLAX), mon(SNORLAX)]);
  play(helped, [aimAt(ALLY), aimAt(LEFT)]);
  const alone = duel([mon(SNORLAX, ['splash']), mon(SNORLAX, ['tackle']), mon(SNORLAX), mon(SNORLAX)]);
  play(alone, [FIRST, aimAt(LEFT)]);
  assert.ok(lost(helped, LEFT) > lost(alone, LEFT), `${lost(helped, LEFT)} > ${lost(alone, LEFT)}`);
});

test('Follow Me draws the attacks aimed at the partner', () => {
  const battle = duel([mon(SNORLAX, ['follow-me']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)], [mon(SNORLAX, ['tackle']), mon(SNORLAX, ['tackle']), mon(SNORLAX), mon(SNORLAX)]);
  play(battle, [FIRST, FIRST], [aimAt(ALLY), aimAt(ALLY)]);
  assert.equal(lost(battle, ALLY), 0);
  assert.ok(lost(battle, USER) > 0);
});

test('Rage Powder does not draw a grass-type attacker', () => {
  const battle = duel([mon(SNORLAX, ['rage-powder']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)], [mon(BULBASAUR, ['tackle']), mon(SNORLAX, ['splash']), mon(SNORLAX), mon(SNORLAX)]);
  play(battle, [FIRST, FIRST], [aimAt(ALLY), FIRST]);
  assert.ok(lost(battle, ALLY) > 0);
  assert.equal(lost(battle, USER), 0);
});

test('After You lets the slow partner move right after the user, ahead of faster foes', () => {
  const battle = duel([mon(ELECTRODE, ['after-you']), mon(SNORLAX, ['tackle']), mon(SNORLAX), mon(SNORLAX)], [mon(PIKACHU, ['tackle']), mon(PIKACHU, ['tackle']), mon(SNORLAX), mon(SNORLAX)]);
  const events = play(battle, [aimAt(ALLY), aimAt(LEFT)], [aimAt(USER), aimAt(USER)]);
  assert.deepEqual(movedOrder(events).slice(0, 2), ['0:0', '0:1']);
});

test('Quash sends a foe to the back of the turn', () => {
  const battle = duel([mon(ELECTRODE, ['quash']), mon(SNORLAX, ['tackle']), mon(SNORLAX), mon(SNORLAX)], [mon(PIKACHU, ['tackle']), mon(SNORLAX, ['splash']), mon(SNORLAX), mon(SNORLAX)]);
  const events = play(battle, [aimAt(LEFT), aimAt(RIGHT)], [aimAt(ALLY), FIRST]);
  assert.equal(movedOrder(events).at(-1), '1:0');
});

test('Ally Switch swaps places, so an attack aimed at the user lands on the partner', () => {
  const battle = duel([mon(SNORLAX, ['ally-switch']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)], [mon(SNORLAX, ['tackle']), mon(SNORLAX, ['splash']), mon(SNORLAX), mon(SNORLAX)]);
  const user = fighterAt(battle, USER);
  const partner = fighterAt(battle, ALLY);
  const events = play(battle, [FIRST, FIRST], [aimAt(USER), FIRST]);
  assert.ok(events.some((event) => event.type === 'allySwitch'));
  assert.equal(fighterAt(battle, ALLY), user);
  assert.equal(fighterAt(battle, USER), partner);
  assert.ok(partner.hp < partner.stats.hp);
  assert.equal(user.hp, user.stats.hp);
});

test('in 2 vs 2 each player keeps commanding their own fighter after Ally Switch', () => {
  const battle = createBattle({
    id: 'duo-switch',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(SNORLAX, ['ally-switch'])], partner: { trainerId: 'c', name: 'Carla', entries: [mon(SNORLAX)] } },
      { trainerId: 'b', name: 'Beto', entries: [mon(SNORLAX)], partner: { trainerId: 'd', name: 'Dani', entries: [mon(SNORLAX)] } },
    ],
  });
  const anas = fighterAt(battle, USER);
  for (const seat of [0, 1, 2, 3]) submit(battle, seat, FIRST);
  assert.equal(fighterAt(battle, ALLY), anas);
  assert.equal(slotAt(battle, ALLY).seat, 0);
  assert.equal(slotAt(battle, USER).seat, 2);
});

test('Dragon Cheer raises the critical-hit odds of the partner, more for a dragon', () => {
  const plain = duel([mon(SNORLAX, ['dragon-cheer']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)]);
  play(plain, [aimAt(ALLY), FIRST]);
  assert.equal(fighterAt(plain, ALLY).volatiles.dragonCheer, 1);
  const dragon = duel([mon(SNORLAX, ['dragon-cheer']), mon(DRAGONITE), mon(SNORLAX), mon(SNORLAX)]);
  play(dragon, [aimAt(ALLY), FIRST]);
  assert.equal(fighterAt(dragon, ALLY).volatiles.dragonCheer, 2);
});

const failedAt = (events: BattleEvent[], at: { side: number; slot: number }) =>
  events.some((event) => event.type === 'nothing' && event.side === at.side && event.slot === at.slot);
const volatileOn = (events: BattleEvent[], at: { side: number; slot: number }, kind: string) =>
  events.some((event) => event.type === 'volatile' && event.side === at.side && event.slot === at.slot && event.kind === kind);

test('Helping Hand and After You tell the partner what they did', () => {
  const helped = duel([mon(SNORLAX, ['helping-hand']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)]);
  assert.ok(volatileOn(play(helped, [aimAt(ALLY), FIRST]), ALLY, 'helpinghand'));
  const hurried = duel([mon(SNORLAX, ['after-you']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)]);
  assert.ok(volatileOn(play(hurried, [aimAt(ALLY), FIRST]), ALLY, 'afteryou'));
});

test('Follow Me draws a grass-type attacker too, and Rage Powder draws one that is not', () => {
  const follow = duel([mon(SNORLAX, ['follow-me']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)], [mon(BULBASAUR, ['tackle']), mon(SNORLAX, ['splash']), mon(SNORLAX), mon(SNORLAX)]);
  play(follow, [FIRST, FIRST], [aimAt(ALLY), FIRST]);
  assert.equal(lost(follow, ALLY), 0);
  assert.ok(lost(follow, USER) > 0);
  const powder = duel([mon(SNORLAX, ['rage-powder']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)], [mon(SNORLAX, ['tackle']), mon(SNORLAX, ['splash']), mon(SNORLAX), mon(SNORLAX)]);
  play(powder, [FIRST, FIRST], [aimAt(ALLY), FIRST]);
  assert.equal(lost(powder, ALLY), 0);
  assert.ok(lost(powder, USER) > 0);
});

test('Ally Switch does not report a failure when it swaps', () => {
  const battle = duel([mon(SNORLAX, ['ally-switch']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)]);
  const switcher = fighterAt(battle, USER);
  const events = play(battle, [FIRST, FIRST]);
  assert.equal(fighterAt(battle, ALLY), switcher);
  assert.ok(!failedAt(events, ALLY));
});

test('Dragon Cheer fails on a partner already cheered and on its own user moved into the aimed spot', () => {
  const battle = duel([mon(SNORLAX, ['dragon-cheer']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)]);
  const cheered = play(battle, [aimAt(ALLY), FIRST]);
  assert.ok(volatileOn(cheered, ALLY, 'dragoncheer'));
  assert.ok(!failedAt(cheered, USER));
  assert.ok(failedAt(play(battle, [aimAt(ALLY), FIRST]), USER));

  const swapped = duel([mon(SNORLAX, ['dragon-cheer']), mon(SNORLAX, ['ally-switch']), mon(SNORLAX), mon(SNORLAX)]);
  const cheerer = fighterAt(swapped, USER);
  const events = play(swapped, [aimAt(ALLY), FIRST]);
  assert.equal(fighterAt(swapped, ALLY), cheerer);
  assert.ok(failedAt(events, ALLY));
  assert.equal(cheerer.volatiles.dragonCheer, undefined);
});

test('a move that only works with a partner cannot be used in singles but can in doubles', () => {
  for (const id of ['helping-hand', 'follow-me', 'rage-powder', 'ally-switch', 'after-you', 'dragon-cheer']) {
    const move = moveData(id);
    assert.ok(move?.supported, id);
    assert.ok(onlyInDoubles(id), id);
    assert.equal(worksInFormat(move, 1), false, id);
    assert.equal(worksInFormat(move, 2), true, id);
  }
  const singles = createBattle({ id: 'singles', random: () => 0.5, sides: [{ trainerId: 'a', name: 'Ana', entries: [mon(SNORLAX, ['helping-hand', 'tackle'])] }, { trainerId: 'b', name: 'Beto', entries: [mon(SNORLAX)] }] });
  assert.deepEqual(validActions(singles, 0), [{ type: 'move', move: 1 }]);
});

const AIMED_AT_ONE = new Set(['normal', 'any', 'adjacentAllyOrSelf', 'adjacentAlly']);
const REACHES_ALLY = new Set(['normal', 'any', 'adjacentAllyOrSelf', 'adjacentAlly']);
const REACHES_FOES = new Set(['normal', 'any']);

const inUse = (id: string, aim: 'self' | 'foe' | null): any => {
  const base = moveData(id);
  return { ...base, flags: [...(base?.flags ?? [])], effectivePriority: base?.priority, slot: 0, lock: { move: 0 }, target: base ? aimedTarget(base, aim) : 'foe' };
};

test('every move that in the original games aims at one ally or foe can aim at the partner and at both foes', () => {
  const battle = duel(RESTING(), RESTING());
  const user = fighterAt(battle, USER);
  const ally = fighterAt(battle, ALLY);
  const wrong = ALL_MOVE_IDS.flatMap((id) => {
    const reach = moveReach(id);
    const move = moveData(id);
    if (!move || !reach || !AIMED_AT_ONE.has(reach) || !worksInDoubles(move)) return [];
    const options = targetOptions(battle, user, move).map((at) => `${at.side}:${at.slot}`).sort();
    const expected = [...(REACHES_FOES.has(reach) ? ['1:0', '1:1'] : []), ...(REACHES_ALLY.has(reach) ? ['0:1'] : []), ...(reach === 'adjacentAllyOrSelf' ? ['0:0'] : [])].sort();
    const atAlly = resolveTargets(battle, user, inUse(id, 'self'), ALLY).targets;
    return JSON.stringify(options) === JSON.stringify(expected) && atAlly.length === 1 && atAlly[0] === ally ? [] : [`${id} (${reach}): ${options.join(',')}`];
  });
  assert.deepEqual(wrong, []);
});

test('the doubles chooser offers the partner as a target for a move aimed at one fighter', () => {
  const battle = duel([mon(SNORLAX, ['heal-pulse']), mon(SNORLAX), mon(SNORLAX), mon(SNORLAX)]);
  const [first] = choices(battle, 0);
  const aims = first.aims.find((aim) => aim.move === 0)?.options.map((at) => `${at.side}:${at.slot}`);
  assert.deepEqual(aims?.sort(), ['0:1', '1:0', '1:1']);
});
