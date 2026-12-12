import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Action, createBattle, submit } from '../battle.js';
import type { BattleEvent, BattleState, Position } from '../battle-types.js';
import { fighterAt } from './state.js';
import type { RosterEntry } from '../../../catalog/domain/roster-entry.js';

const IVS = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let entries = 0;

const mon = (finalID: number, moves: string[] = ['splash']): RosterEntry => ({
  id: `darts-${entries++}`, finalID, baseID: finalID, rarity: 'rare', shiny: false, level: 50, ivs: IVS, learned: moves, moveset: moves,
});

const USER: Position = { side: 0, slot: 0 };
const ALLY: Position = { side: 0, slot: 1 };
const LEFT: Position = { side: 1, slot: 0 };
const RIGHT: Position = { side: 1, slot: 1 };
const CLEFAIRY = 35;

function pair(left: RosterEntry = mon(143), right: RosterEntry = mon(143)): BattleState {
  const battle = createBattle({
    id: 'darts',
    slots: 2,
    random: () => 0.5,
    sides: [{ trainerId: 'a', name: 'Ana', entries: [mon(149, ['dragon-darts']), mon(143)] }, { trainerId: 'b', name: 'Beto', entries: [left, right] }],
  });
  for (const side of battle.sides) for (const fighter of side.team) fighter.ability = null;
  return battle;
}

function throwDarts(battle: BattleState, aim: Position = LEFT): BattleEvent[] {
  submit(battle, 0, { type: 'move', move: 0, aim }, { type: 'move', move: 0 });
  const foes = [LEFT, RIGHT].filter((at) => fighterAt(battle, at).hp > 0);
  return submit(battle, 1, ...foes.map((): Action => ({ type: 'move', move: 0 }))) ?? [];
}

const NAMES = [['user', 'ally'], ['left', 'right']];
const dartsOn = (events: BattleEvent[]): string[] => events.flatMap((event) => (event.type === 'damage' ? [NAMES[event.side][event.slot ?? 0]] : []));
const count = (events: BattleEvent[], type: BattleEvent['type']): number => events.filter((event) => event.type === type).length;

test('Dragon Darts throws one dart at each foe, the first at the foe it was aimed at', () => {
  assert.deepEqual(dartsOn(throwDarts(pair(), LEFT)), ['left', 'right']);
  assert.deepEqual(dartsOn(throwDarts(pair(), RIGHT)), ['right', 'left']);
});

test('a dart thrown at each foe is as strong as two darts thrown at one', () => {
  const amounts = (events: BattleEvent[]) => events.flatMap((event) => (event.type === 'damage' ? [event.amount] : []));
  const alone = pair();
  fighterAt(alone, RIGHT).hp = 0;
  assert.deepEqual(amounts(throwDarts(pair())), amounts(throwDarts(alone)));
});

test('Dragon Darts throws both darts at one foe when the other is protected, and does not mention the protection', () => {
  const events = throwDarts(pair(mon(143, ['protect']), mon(143)));
  assert.deepEqual(dartsOn(events), ['right', 'right']);
  assert.equal(count(events, 'protected'), 0);
});

test('Dragon Darts throws both darts at one foe when the other is immune, and does not mention the immunity', () => {
  const events = throwDarts(pair(mon(CLEFAIRY), mon(143)));
  assert.deepEqual(dartsOn(events), ['right', 'right']);
  assert.equal(count(events, 'immune'), 0);
});

test('Dragon Darts throws both darts at one foe when it would miss the other, and does not mention the miss', () => {
  const battle = pair();
  fighterAt(battle, RIGHT).boosts.eva = 6;
  const events = throwDarts(battle);
  assert.deepEqual(dartsOn(events), ['left', 'left']);
  assert.equal(count(events, 'miss'), 0);
});

test('Dragon Darts says why it failed when neither foe can be hit', () => {
  const events = throwDarts(pair(mon(143, ['protect']), mon(143, ['protect'])));
  assert.deepEqual(dartsOn(events), []);
  assert.equal(count(events, 'protected'), 1);

  const alone = pair(mon(143, ['protect']));
  fighterAt(alone, RIGHT).hp = 0;
  assert.equal(count(throwDarts(alone), 'protected'), 1);
});

test('Dragon Darts throws both darts at the only foe left, and shows no hit count', () => {
  const battle = pair();
  fighterAt(battle, RIGHT).hp = 0;
  const events = throwDarts(battle);
  assert.deepEqual(dartsOn(events), ['left', 'left']);
  assert.equal(count(events, 'hits'), 0);
});

test('Dragon Darts still throws its second dart when the first one knocks its foe out', () => {
  const battle = pair();
  fighterAt(battle, LEFT).hp = 1;
  const events = throwDarts(battle);
  assert.deepEqual(dartsOn(events), ['left', 'right']);
  assert.equal(count(events, 'faint'), 1);
});

test('Dragon Darts aimed at the ally throws both darts at it', () => {
  assert.deepEqual(dartsOn(throwDarts(pair(), ALLY)), ['ally', 'ally']);
});

test('Dragon Darts throws both darts at the foe that draws it with Follow Me, also when it was aimed at that foe', () => {
  assert.deepEqual(dartsOn(throwDarts(pair(mon(143), mon(143, ['follow-me'])), LEFT)), ['right', 'right']);

  const aimedAtIt = throwDarts(pair(mon(143), mon(143, ['follow-me'])), RIGHT);
  assert.deepEqual(dartsOn(aimedAtIt), ['right', 'right']);
  assert.equal(count(aimedAtIt, 'redirected'), 0);
});

test('Dragon Darts drawn by an ability goes whole to the foe that draws it, also when aimed at that foe', () => {
  for (const aim of [LEFT, RIGHT]) {
    const battle = pair();
    fighterAt(battle, USER).volatiles.electrify = battle.turn;
    fighterAt(battle, RIGHT).ability = 'lightning-rod';
    assert.deepEqual(dartsOn(throwDarts(battle, aim)), []);
    assert.equal(fighterAt(battle, RIGHT).boosts.satk, 1);
  }
});

test('a Life Orb costs its holder once for a dart thrown at each foe', () => {
  const battle = pair();
  fighterAt(battle, USER).item = 'life-orb';
  const events = throwDarts(battle);
  assert.deepEqual(dartsOn(events), ['left', 'right']);
  assert.equal(count(events, 'hurt'), 1);
});

test('an ability that takes Dragon Darts in still goes off, and both darts go to the other foe', () => {
  const battle = pair();
  fighterAt(battle, USER).volatiles.electrify = battle.turn;
  fighterAt(battle, RIGHT).ability = 'motor-drive';
  assert.deepEqual(dartsOn(throwDarts(battle)), ['left', 'left']);
  assert.equal(fighterAt(battle, RIGHT).boosts.spd, 1);
});
