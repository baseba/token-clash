import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT } from '../../shared/paths.js';
import { ALL_MOVE_IDS, moveReach } from '../../catalog/domain/creatures.js';
import { type Action, choices, createBattle, submit, validActions } from './battle.js';
import { moveData, STRUGGLE, worksInDoubles } from './moves.js';
import { doublesCut } from './rules/doubles.js';
import { MOVE_RULES } from './rules/move-rules.js';
import { fighterAt } from './engine/state.js';

const SNAPSHOT = join(PROJECT_ROOT, 'src', 'combat', 'domain', 'doubles-cut.snapshot.txt');
const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let counter = 0;
const mon = (finalID: number, moves: string[] = ['splash']): any => ({ id: `cut${counter++}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: moves, moveset: moves });

function battleWith(slots: 1 | 2, moves: string[]) {
  const party = slots === 2 ? [mon(143, moves), mon(143), mon(143), mon(143)] : [mon(143, moves), mon(143)];
  return createBattle({
    id: 'cut',
    slots,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: party },
      { trainerId: 'b', name: 'Beto', entries: slots === 2 ? [mon(143), mon(143), mon(143), mon(143)] : [mon(143), mon(143)] },
    ],
  });
}

test('every move playable in singles but cut from doubles is listed with its reason', () => {
  const lines = ALL_MOVE_IDS.flatMap((id) => {
    const move = moveData(id);
    if (!move?.supported || worksInDoubles(move)) return [];
    return [`${id} ${doublesCut(id, moveReach(id)) ?? ''}`];
  });
  const actual = lines.join('\n') + '\n';
  if (process.env.UPDATE_SNAPSHOTS) writeFileSync(SNAPSHOT, actual);
  assert.equal(actual, readFileSync(SNAPSHOT, 'utf8'), 'The doubles cut list changed. If on purpose, run UPDATE_SNAPSHOTS=1 npm test.');
});

test('a move cut from doubles is offered in singles and not in doubles', () => {
  const movesOf = (actions: Action[]) => actions.flatMap((action) => (action.type === 'move' ? [action.move] : []));
  assert.deepEqual(movesOf(validActions(battleWith(1, ['metronome', 'tackle']), 0)), [0, 1]);
  assert.deepEqual(movesOf(choices(battleWith(2, ['metronome', 'tackle']), 0)[0].actions), [1]);
});

test('a fighter whose every move is cut from doubles falls back on Struggle', () => {
  assert.deepEqual(choices(battleWith(2, ['metronome', 'counter']), 0)[0].actions.filter((action) => action.type === 'move'), [{ type: 'move', move: -1 }]);
});

test('Future Sight lands on the slot it was aimed at', () => {
  const battle = battleWith(2, ['future-sight']);
  submit(battle, 0, { type: 'move', move: 0, aim: { side: 1, slot: 1 } }, { type: 'move', move: 0 });
  submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 });
  assert.ok(battle.sides[1].slots[1].future);
  assert.equal(battle.sides[1].slots[0].future, undefined);
  assert.equal(fighterAt(battle, { side: 1, slot: 1 }).hp, fighterAt(battle, { side: 1, slot: 1 }).stats.hp);
});

test('every move with a rule that doubles allows plays a turn of a two-slot battle', () => {
  const ruled = ALL_MOVE_IDS.filter((id) => MOVE_RULES[id] && moveData(id)?.supported && worksInDoubles(moveData(id) ?? STRUGGLE));
  assert.ok(ruled.length > 100);
  for (const id of ruled) {
    const battle = battleWith(2, [id]);
    for (const seat of [0, 1]) submit(battle, seat, ...choices(battle, seat).map((choice) => choice.actions[0]));
    for (const side of battle.sides) for (const fighter of side.team) assert.ok(fighter.hp >= 0 && fighter.hp <= fighter.stats.hp, id);
  }
});

test('a move whose rule hooks into the move and that nobody checked for doubles is cut as unaudited', () => {
  MOVE_RULES['unchecked-move'] = { fail: () => null };
  try {
    assert.equal(doublesCut('unchecked-move', null), 'unaudited');
  } finally {
    delete MOVE_RULES['unchecked-move'];
  }
});
