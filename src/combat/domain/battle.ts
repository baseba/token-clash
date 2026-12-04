import { effectiveness } from '../../catalog/domain/creatures.js';
import { buildFighter } from './fighter.js';
import { moveAt, type MoveData, STRUGGLE_MOVE } from './moves.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { invalid } from '../../shared/domain/errors.js';
import type { Action, AnyMove, BattleEvent, BattleFighter, BattleSideInput, BattleState, MoveAction, SwitchAction } from './battle-types.js';
import { resolveReplacements, resolveSwitchOut, resolveTurn } from './engine/turn.js';
import { failReason, lastResortReady, moveBlocked } from './engine/use-move.js';
import { entryOrder, prepareEntry, runEntry, settle } from './engine/switching.js';
import { asleep } from './engine/effects.js';
import { activeOf, benchSlots, foeOf, freshBoosts, onField } from './engine/state.js';
import { run } from './engine/ability-engine.js';
import { abilityKey } from './engine/abilities.js';

export type * from './battle-types.js';
export { STRUGGLE_MOVE } from './moves.js';
export { forfeit, TURN_LIMIT } from './engine/turn.js';
export { type EventView, viewEvents, publicState } from './battle-view.js';
export { shownTarget } from './engine/fighter-view.js';

export const BATTLE_SIZE = 3;

function prepare(entry: RosterEntry): BattleFighter {
  const fighter = buildFighter(entry);
  return {
    ...fighter,
    hp: fighter.stats.hp,
    boosts: freshBoosts(),
    status: null,
    volatiles: {},
    activeTurns: 0,
    form: null,
    baseTypes: [...fighter.types],
    baseStats: { ...fighter.stats },
    baseSprite: fighter.sprite,
    speciesStats: { ...fighter.stats },
    speciesTypes: [...fighter.types],
    seen: false,
    seenAs: null,
    baseAbility: fighter.ability,
    revealedAbilities: new Set(),
    revealedMoves: new Set(),
    pp: Object.fromEntries(fighter.moves.map((m) => [m.key, m.pp])),
  };
}

export function createBattle({ id, sides, random = Math.random }: { id: string; sides: BattleSideInput[]; random?: () => number }): BattleState {
  const init: Omit<BattleState, 'intro'> = {
    id,
    random,
    status: 'active',
    phase: 'choose',
    turn: 1,
    winner: null,
    field: { weather: null, weatherTurns: 0, weatherSetter: null, terrain: null, terrainTurns: 0, rooms: {} },
    sides: sides.map((s) => ({
      trainerId: s.trainerId,
      name: s.name,
      avatar: s.avatar ?? null,
      frame: s.frame ?? null,
      ball: s.ball ?? 'pb',
      team: s.entries.slice(0, BATTLE_SIZE).map((e) => prepare(e)),
      active: 0,
      action: null,
      mustSwitch: false,
      toxicSpikes: 0,
      screens: {},
      hazards: { spikes: 0, stealthrock: false, stickyweb: false },
      conds: {},
      guards: new Set(),
    })),
    events: [],
    moved: new Set(),
    moldBreaker: null,
    chosen: [],
    memory: { echo: { turn: -1, count: 0 } },
  };
  const battle = init as BattleState;
  battle.intro = withEvents(battle, () => {
    const leads = entryOrder(battle, [0, 1]);
    for (const sideIndex of leads) prepareEntry(battle, sideIndex);
    for (const sideIndex of leads) runEntry(battle, sideIndex);
    settle(battle);
  });
  return battle;
}

function withEvents(battle: BattleState, fn: () => void): BattleEvent[] {
  const events: BattleEvent[] = [];
  battle.events = events;
  fn();
  battle.events = [];
  return events;
}

export function needsAction(battle: BattleState, sideIndex: number): boolean {
  if (battle.status !== 'active') return false;
  const side = battle.sides[sideIndex];
  if (side.action) return false;
  return battle.phase === 'choose' ? true : side.mustSwitch;
}

function trapped(battle: BattleState, sideIndex: number): boolean {
  const me = activeOf(battle, sideIndex);
  const foe = foeOf(battle, me);
  if (!foe || me.types.includes('ghost')) return false;
  if (me.volatiles.noRetreat || me.volatiles.bound || me.volatiles.ingrain || battle.field.rooms.fairylock) return true;
  if (me.volatiles.trappedBy && onField(battle, me.volatiles.trappedBy)) return true;
  return run(battle, foe, 'onTrapFoe', me) === true;
}

function userCantUse(battle: BattleState, fighter: BattleFighter, move: AnyMove): boolean {
  if (move.id === 'last-resort') return !lastResortReady(fighter);
  if (move.id === 'snore' || move.id === 'sleep-talk') return !asleep(battle, fighter);
  if (move.id === 'spit-up' || move.id === 'swallow') return !fighter.volatiles.stockpile?.count;
  if (move.firstTurnOnly) return !!fighter.volatiles.acted;
  if (move.losesType) return !fighter.types.includes(move.losesType);
  if (move.selfCost) return fighter.hp <= Math.floor(fighter.stats.hp * move.selfCost);
  return false;
}

function usableMoves(battle: BattleState, fighter: BattleFighter): { move: MoveData; slot: number }[] {
  const ok = fighter.moves
    .map((move, slot) => ({ move, slot }))
    .filter(({ move }) =>
      (fighter.pp[move.key] ?? 0) > 0
        && fighter.volatiles.disabled?.key !== move.key
        && !moveBlocked(battle, fighter, move)
        && !userCantUse(battle, fighter, move));
  const lock = fighter.volatiles.lockedMove;
  if (lock != null && abilityKey(battle, fighter) === 'gorilla-tactics') {
    const locked = ok.filter(({ move }) => move.key === lock);
    if (locked.length) return locked;
  }
  return ok;
}

function encoreMove(fighter: BattleFighter): number | undefined {
  const { encore } = fighter.volatiles;
  if (!encore) return undefined;
  const slot = fighter.moves.findIndex((m) => m.key === encore.key);
  return slot >= 0 && (fighter.pp[encore.key] ?? 0) > 0 ? slot : undefined;
}

function lockedInMove(fighter: BattleFighter): number | null | undefined {
  return fighter.volatiles.mustRecharge ?? fighter.volatiles.charging ?? fighter.volatiles.rampage?.move ?? fighter.volatiles.locked?.move;
}

export function forcedAction(battle: BattleState, sideIndex: number): Action | null {
  if (!needsAction(battle, sideIndex) || battle.phase !== 'choose') return null;
  const forced = lockedInMove(activeOf(battle, sideIndex));
  return forced == null ? null : { type: 'move', move: forced };
}

export function validActions(battle: BattleState, sideIndex: number): Action[] {
  if (!needsAction(battle, sideIndex)) return [];
  const side = battle.sides[sideIndex];
  const switches = benchSlots(side).map((to): SwitchAction => ({ type: 'switch', to }));
  if (battle.phase === 'replace' || battle.phase === 'switchout') return switches;
  const fighter = side.team[side.active];
  const forced = lockedInMove(fighter);
  if (forced != null) return [{ type: 'move', move: forced }];
  const encored = encoreMove(fighter);
  const usable: Action[] = encored != null
    ? [{ type: 'move', move: encored }]
    : usableMoves(battle, fighter).map(({ slot }): Action => ({ type: 'move', move: slot }));
  const moves: Action[] = usable.length ? usable : [{ type: 'move', move: STRUGGLE_MOVE }];
  return moves.concat(trapped(battle, sideIndex) ? [] : switches);
}

const sameAction = (a: Action, b: Action): boolean => (a.type === 'move' ? b.type === 'move' && a.move === b.move : b.type === 'switch' && a.to === b.to);

function moveAction(battle: BattleState, sideIndex: number, action: MoveAction): MoveAction {
  const aimable = moveAt(activeOf(battle, sideIndex), action.move).aimable;
  return aimable && (action.target === 'self' || action.target === 'foe') ? { type: 'move', move: action.move, target: action.target } : { type: 'move', move: action.move };
}

export function submit(battle: BattleState, sideIndex: number, action: Action | null | undefined): BattleEvent[] | null {
  if (!action || !validActions(battle, sideIndex).some((v) => sameAction(v, action))) throw invalid('Acción inválida');
  battle.sides[sideIndex].action = action.type === 'move' ? moveAction(battle, sideIndex, action) : { type: 'switch', to: action.to };
  if (battle.sides.some((_, i) => needsAction(battle, i))) return null;
  if (battle.pending) return resolveSwitchOut(battle, battle.pending);
  return battle.phase === 'choose' ? resolveTurn(battle) : resolveReplacements(battle);
}

export function autoAction(battle: BattleState, sideIndex: number): Action | null {
  const opts = validActions(battle, sideIndex);
  if (!opts.length) return null;
  const moves = opts.filter((o) => o.type === 'move');
  if (moves.length) {
    const side = battle.sides[sideIndex];
    const me = side.team[side.active];
    const foe = battle.sides[1 - sideIndex].team[battle.sides[1 - sideIndex].active];
    let best = moves[0];
    let bestScore = -1;
    for (const action of moves) {
      const move = moveAt(me, action.move);
      const score = move.kind === 'status'
        ? 15 + battle.random() * 30
        : (move.power || 60)
          * effectiveness(move.type, foe.types)
          * ((move.accuracy ?? 100) / 100)
          * (move.type && me.types.includes(move.type) ? 1.5 : 1)
          + battle.random() * 10;
      if (score > bestScore) [best, bestScore] = [action, score];
    }
    return best;
  }
  return opts[Math.floor(battle.random() * opts.length)];
}

export function moveWillFail(battle: BattleState, sideIndex: number, idx: number): boolean {
  if (idx === STRUGGLE_MOVE) return false;
  const me = activeOf(battle, sideIndex);
  const move = me.moves[idx];
  if (!move || move.id === 'sucker-punch' || move.id === 'thunderclap' || move.id === 'focus-punch' || move.id === 'shell-trap') return false;
  return failReason(battle, me, foeOf(battle, me), move, !me.volatiles.acted) !== null;
}
