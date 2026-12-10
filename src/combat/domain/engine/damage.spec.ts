import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, submit } from '../battle.js';
import type { BattleEvent, BattleFighter, BattleState } from '../battle-types.js';
import { rng, type Random } from '../../../shared/domain/random.js';
import { activeOf } from './state.js';
import type { RosterEntry } from '../../../catalog/domain/roster-entry.js';

const IVS = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
let entries = 0;

const mon = (finalID: number, moves: string[], extra: Partial<RosterEntry> = {}): RosterEntry => ({
  id: `damage-${entries++}`, finalID, baseID: finalID, rarity: 'rare', shiny: false, level: 50, ivs: IVS, learned: moves, moveset: moves, ...extra,
});

const duel = (mine: RosterEntry | RosterEntry[], theirs: RosterEntry | RosterEntry[], random: Random = rng('damage')): BattleState =>
  createBattle({ id: 'damage', random, sides: [{ trainerId: 'a', name: 'Ana', entries: [mine].flat() }, { trainerId: 'b', name: 'Beto', entries: [theirs].flat() }] });

const moveIndex = (fighter: BattleFighter, move: string): number => fighter.moves.findIndex((known) => known.id === move);

function playTurn(battle: BattleState, mine: string, theirs: string): BattleEvent[] {
  submit(battle, 0, { type: 'move', move: moveIndex(activeOf(battle, 0), mine) });
  return submit(battle, 1, { type: 'move', move: moveIndex(activeOf(battle, 1), theirs) }) ?? [];
}

const damageTo = (events: BattleEvent[], side: number): number =>
  events.reduce((sum, event) => sum + (event.type === 'damage' && event.side === side ? event.amount : 0), 0);


test('Feint lifts Protect with a message and still hits, and against an unprotected foe it only hits', () => {
  const protectedFoe = duel(mon(68, ['feint']), snorlax(['protect']), () => 0.5);
  const broken = playTurn(protectedFoe, 'feint', 'protect');
  assert.ok(broken.some((event) => event.type === 'protectBroken' && event.side === 1));
  assert.ok(damageTo(broken, 1) > 0);
  const openFoe = duel(mon(68, ['feint']), snorlax(), () => 0.5);
  const plain = playTurn(openFoe, 'feint', 'splash');
  assert.ok(!plain.some((event) => event.type === 'protectBroken'));
  assert.ok(damageTo(plain, 1) > 0);
});

test('in a two-slot battle Feint lifts Protect and Wide Guard for the moves that come after it', () => {
  const battle = createBattle({
    id: 'feint',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(68, ['feint']), mon(76, ['rock-slide'])] },
      { trainerId: 'b', name: 'Beto', entries: [snorlax(['protect']), snorlax(['wide-guard'])] },
    ],
  });
  submit(battle, 0, { type: 'move', move: 0, aim: { side: 1, slot: 0 } }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  const struck = (slot: number) => events.filter((event) => event.type === 'damage' && event.side === 1 && event.slot === slot).length;
  assert.deepEqual([struck(0), struck(1)], [2, 1]);
  assert.ok(!events.some((event) => event.type === 'protected'));
});

test('in a two-slot battle Feint lifts a Wide Guard its target did not raise', () => {
  const battle = createBattle({
    id: 'feint-guard',
    slots: 2,
    random: () => 0.5,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: [mon(68, ['feint']), mon(76, ['rock-slide'])] },
      { trainerId: 'b', name: 'Beto', entries: [snorlax(), snorlax(['wide-guard'])] },
    ],
  });
  submit(battle, 0, { type: 'move', move: 0, aim: { side: 1, slot: 0 } }, { type: 'move', move: 0 });
  const events = submit(battle, 1, { type: 'move', move: 0 }, { type: 'move', move: 0 }) ?? [];
  const struck = (slot: number) => events.filter((event) => event.type === 'damage' && event.side === 1 && event.slot === slot).length;
  assert.ok(events.some((event) => event.type === 'protectBroken' && event.side === 1 && event.slot === 0));
  assert.deepEqual([struck(0), struck(1)], [2, 1]);
});

test('Feint lifts nothing when the target is immune to it or its Protect is from an earlier turn', () => {
  const ghost = duel(mon(68, ['feint']), mon(94, ['protect']), () => 0.5);
  const immune = playTurn(ghost, 'feint', 'protect');
  assert.ok(!immune.some((event) => event.type === 'protectBroken'));
  assert.ok(immune.some((event) => event.type === 'immune' && event.side === 1));
  const stale = duel(mon(68, ['feint']), snorlax(), () => 0.5);
  activeOf(stale, 1).volatiles.protect = { turn: stale.turn - 1, kind: 'protect' };
  const plain = playTurn(stale, 'feint', 'splash');
  assert.ok(!plain.some((event) => event.type === 'protectBroken'));
  assert.ok(damageTo(plain, 1) > 0);
});

test('a foe whose Protect Feint lifted can protect again the next turn without risking a failure', () => {
  const battle = duel(mon(68, ['feint']), snorlax(['protect']), () => 0.5);
  assert.ok(playTurn(battle, 'feint', 'protect').some((event) => event.type === 'protectBroken'));
  assert.ok(playTurn(battle, 'feint', 'protect').some((event) => event.type === 'protectBroken'));
});

test('Feint stopped by Psychic Terrain or a miss leaves Protect up', () => {
  const onTerrain = duel(mon(68, ['feint']), snorlax(['protect']), () => 0.5);
  onTerrain.field.terrain = 'psychic';
  onTerrain.field.terrainTurns = 5;
  const blocked = playTurn(onTerrain, 'feint', 'protect');
  assert.ok(blocked.some((event) => event.type === 'immune' && event.side === 1));
  assert.ok(!blocked.some((event) => event.type === 'protectBroken'));
  const evasive = duel(mon(68, ['feint']), snorlax(['protect']), () => 0.5);
  activeOf(evasive, 0).ability = null;
  activeOf(evasive, 1).boosts.eva = 6;
  const missed = playTurn(evasive, 'feint', 'protect');
  assert.ok(missed.some((event) => event.type === 'miss' && event.side === 0));
  assert.ok(!missed.some((event) => event.type === 'protectBroken'));
});
