import { effectiveness } from '../../catalog/domain/creatures.js';
import { buildFighter } from './fighter.js';
import { moveAt, type MoveData, STRUGGLE_MOVE, worksInDoubles } from './moves.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { invalid } from '../../shared/domain/errors.js';
import type { Action, AnyMove, BattleEvent, BattleFighter, BattleSide, BattleSideInput, BattleState, MoveAction, Position, Seat, SeatInput, SlotChoice, SlotCount, SwitchAction } from './battle-types.js';
import { resolveReplacements, resolveSwitchOut, resolveTurn } from './engine/turn.js';
import { failReason, lastResortReady, moveBlocked } from './engine/use-move.js';
import { entryOrder, prepareEntry, runEntry, settle } from './engine/switching.js';
import { asleep } from './engine/effects.js';
import { activeOf, benchFor, fighterAt, foeOf, foesOf, freshBoosts, onField, positions, samePosition, slotAt, slotsOf } from './engine/state.js';
import { targetOptions } from './engine/targeting.js';
import { run } from './engine/ability-engine.js';
import { abilityKey } from './engine/abilities.js';

export type * from './battle-types.js';
export { STRUGGLE_MOVE } from './moves.js';
export { forfeit, TURN_LIMIT } from './engine/turn.js';
export { type EventView, viewEvents, publicState } from './battle-view.js';
export { shownTarget } from './engine/fighter-view.js';
export { actionsOf, captainOf } from './engine/state.js';

export const BATTLE_SIZE = 3;
export const DOUBLES_SIZE = 4;

function prepare(entry: RosterEntry, seat: number): BattleFighter {
  const fighter = buildFighter(entry);
  return {
    ...fighter,
    seat,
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

function seatOf(input: SeatInput, sideIndex: number): Seat {
  return { trainerId: input.trainerId, name: input.name, avatar: input.avatar ?? null, frame: input.frame ?? null, ball: input.ball ?? 'pb', side: sideIndex };
}

function seatSize(slots: SlotCount, partnered: boolean): number {
  if (slots === 1) return BATTLE_SIZE;
  return partnered ? DOUBLES_SIZE / 2 : DOUBLES_SIZE;
}

function buildSide(input: BattleSideInput, sideIndex: number, slots: SlotCount, partnerSeat: number): BattleSide {
  const { partner } = input;
  const size = seatSize(slots, !!partner);
  const captainTeam = input.entries.slice(0, size).map((entry) => prepare(entry, sideIndex));
  const partnerTeam = partner ? partner.entries.slice(0, size).map((entry) => prepare(entry, partnerSeat)) : [];
  const leads = slots === 1 ? [{ seat: sideIndex, fighter: 0 }] : [{ seat: sideIndex, fighter: 0 }, partner ? { seat: partnerSeat, fighter: captainTeam.length } : { seat: sideIndex, fighter: 1 }];
  return {
    team: [...captainTeam, ...partnerTeam],
    slots: leads.map((lead) => ({ ...lead, action: null, mustSwitch: false })),
    toxicSpikes: 0,
    screens: {},
    hazards: { spikes: 0, stealthrock: false, stickyweb: false },
    conds: {},
    guards: new Set(),
  };
}

export function createBattle({ id, slots = 1, sides, random = Math.random }: { id: string; slots?: SlotCount; sides: BattleSideInput[]; random?: () => number }): BattleState {
  const partners = sides.flatMap((input, sideIndex) => (input.partner ? [seatOf(input.partner, sideIndex)] : []));
  const partnerSeat = (sideIndex: number) => sides.length + partners.findIndex((seat) => seat.side === sideIndex);
  const init: Omit<BattleState, 'intro'> = {
    id,
    random,
    status: 'active',
    phase: 'choose',
    turn: 1,
    winner: null,
    field: { weather: null, weatherTurns: 0, weatherSetter: null, terrain: null, terrainTurns: 0, rooms: {} },
    slots,
    seats: [...sides.map(seatOf), ...partners],
    sides: sides.map((input, sideIndex) => buildSide(input, sideIndex, slots, partnerSeat(sideIndex))),
    events: [],
    moved: new Set(),
    moldBreaker: null,
    chosen: new Map(),
    memory: { echo: { turn: -1, count: 0 } },
  };
  const battle = init as BattleState;
  battle.intro = withEvents(battle, () => {
    const leads = entryOrder(battle, positions(battle));
    for (const at of leads) prepareEntry(battle, at);
    for (const at of leads) runEntry(battle, at);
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

function owed(battle: BattleState, seat: number): Position[] {
  if (battle.status !== 'active') return [];
  return slotsOf(battle, seat).filter((at) => {
    const slot = slotAt(battle, at);
    if (slot.action) return false;
    return battle.phase === 'choose' ? fighterAt(battle, at).hp > 0 : slot.mustSwitch;
  });
}

export function needsAction(battle: BattleState, seat: number): boolean {
  return owed(battle, seat).length > 0;
}

function trapped(battle: BattleState, me: BattleFighter): boolean {
  const foes = foesOf(battle, me);
  if (!foes.length || me.types.includes('ghost')) return false;
  if (me.volatiles.noRetreat || me.volatiles.bound || me.volatiles.ingrain || battle.field.rooms.fairylock) return true;
  if (me.volatiles.trappedBy && onField(battle, me.volatiles.trappedBy)) return true;
  return foes.some((foe) => run(battle, foe, 'onTrapFoe', me) === true);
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
      (battle.slots === 1 || worksInDoubles(move))
        && (fighter.pp[move.key] ?? 0) > 0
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

export function forcedAction(battle: BattleState, seat: number): Action | null {
  const at = owed(battle, seat).at(0);
  if (!at || battle.phase !== 'choose') return null;
  const forced = lockedInMove(fighterAt(battle, at));
  return forced == null ? null : { type: 'move', move: forced };
}

export function forcedOrder(battle: BattleState, seat: number): Action[] | null {
  const slots = owed(battle, seat);
  if (!slots.length || battle.phase !== 'choose') return null;
  const order: Action[] = [];
  for (const at of slots) {
    const forced = lockedInMove(fighterAt(battle, at));
    if (forced == null) return null;
    order.push({ type: 'move', move: forced });
  }
  return order;
}

export function validActions(battle: BattleState, seat: number): Action[] {
  const at = owed(battle, seat).at(0);
  return at ? actionsAt(battle, at) : [];
}

export function choices(battle: BattleState, seat: number): SlotChoice[] {
  return owed(battle, seat).map((at) => {
    const actions = actionsAt(battle, at);
    const aims = actions.flatMap((action) => {
      if (action.type !== 'move') return [];
      const options = aimsAt(battle, at, action.move);
      return options.length > 1 ? [{ move: action.move, options }] : [];
    });
    return { at, actions, aims };
  });
}

const aimsAt = (battle: BattleState, at: Position, move: number): Position[] => {
  const fighter = fighterAt(battle, at);
  return fighter.volatiles.charging === move ? [] : targetOptions(battle, fighter, moveAt(fighter, move));
};

function actionsAt(battle: BattleState, at: Position): Action[] {
  const switches = benchFor(battle, at).map((to): SwitchAction => ({ type: 'switch', to }));
  if (battle.phase === 'replace' || battle.phase === 'switchout') return switches;
  const fighter = fighterAt(battle, at);
  const forced = lockedInMove(fighter);
  if (forced != null) return [{ type: 'move', move: forced }];
  const encored = encoreMove(fighter);
  const usable: Action[] = encored != null
    ? [{ type: 'move', move: encored }]
    : usableMoves(battle, fighter).map(({ slot }): Action => ({ type: 'move', move: slot }));
  const moves: Action[] = usable.length ? usable : [{ type: 'move', move: STRUGGLE_MOVE }];
  return moves.concat(trapped(battle, fighter) ? [] : switches);
}

const sameAction = (a: Action, b: Action): boolean => (a.type === 'move' ? b.type === 'move' && a.move === b.move : b.type === 'switch' && a.to === b.to);

function moveAction(battle: BattleState, at: Position, action: MoveAction): MoveAction {
  const aimable = moveAt(fighterAt(battle, at), action.move).aimable;
  if (battle.slots === 2) return aimedAction(battle, at, action, !!aimable);
  return aimable && (action.target === 'self' || action.target === 'foe') ? { type: 'move', move: action.move, target: action.target } : { type: 'move', move: action.move };
}

function aimedAction(battle: BattleState, at: Position, action: MoveAction, aimable: boolean): MoveAction {
  const options = aimsAt(battle, at, action.move);
  const asked = action.aim;
  if (!options.length && asked && lockedInMove(fighterAt(battle, at)) == null) throw invalid('Acción inválida');
  if (!options.length) return { type: 'move', move: action.move };
  const aim = asked ? options.find((option) => samePosition(option, asked)) : options[0];
  if (!aim) throw invalid('Acción inválida');
  return { type: 'move', move: action.move, ...(aimable ? { target: aim.side === at.side ? 'self' : 'foe' } : {}), aim };
}

export function submit(battle: BattleState, seat: number, ...actions: (Action | null | undefined)[]): BattleEvent[] | null {
  const slots = owed(battle, seat);
  if (!slots.length || actions.length !== slots.length) throw invalid('Acción inválida');
  const orders = slots.map((at, i) => {
    const action = actions[i];
    if (!action || !actionsAt(battle, at).some((v) => sameAction(v, action))) throw invalid('Acción inválida');
    return { at, action: action.type === 'move' ? moveAction(battle, at, action) : ({ type: 'switch', to: action.to } satisfies SwitchAction) };
  });
  const incoming = orders.flatMap(({ action }) => (action.type === 'switch' ? [action.to] : []));
  if (new Set(incoming).size < incoming.length) throw invalid('Acción inválida');
  for (const { at, action } of orders) slotAt(battle, at).action = action;
  if (battle.seats.some((_, i) => needsAction(battle, i))) return null;
  if (battle.pending) return resolveSwitchOut(battle, battle.pending);
  return battle.phase === 'choose' ? resolveTurn(battle) : resolveReplacements(battle);
}

export function autoAction(battle: BattleState, seat: number): Action | null {
  const at = owed(battle, seat).at(0);
  return at ? autoActionAt(battle, at, new Set()) : null;
}

export function autoOrder(battle: BattleState, seat: number): Action[] {
  const taken = new Set<number>();
  return owed(battle, seat).flatMap((at) => {
    const action = autoActionAt(battle, at, taken);
    if (action?.type === 'switch') taken.add(action.to);
    return action ? [action] : [];
  });
}

export function timeOut(battle: BattleState): BattleEvent[] {
  const late = battle.seats.flatMap((_, seat) => (needsAction(battle, seat) ? [seat] : []));
  const events: BattleEvent[] = [];
  for (const seat of late) {
    if (!needsAction(battle, seat)) continue;
    const order = autoOrder(battle, seat);
    if (order.length) events.push(...(submit(battle, seat, ...order) ?? []));
  }
  return events;
}

function autoActionAt(battle: BattleState, at: Position, taken: ReadonlySet<number>): Action | null {
  const opts = actionsAt(battle, at).filter((option) => option.type !== 'switch' || !taken.has(option.to));
  if (!opts.length) return null;
  const moves = opts.filter((o) => o.type === 'move');
  if (moves.length) {
    const me = fighterAt(battle, at);
    const foe = foeOf(battle, me) ?? activeOf(battle, 1 - at.side);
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

export function moveWillFail(battle: BattleState, me: BattleFighter, idx: number, foe: BattleFighter | null): boolean {
  if (idx === STRUGGLE_MOVE) return false;
  const move = me.moves[idx];
  if (!move || move.id === 'sucker-punch' || move.id === 'thunderclap' || move.id === 'focus-punch' || move.id === 'shell-trap') return false;
  return failReason(battle, me, foe, move, !me.volatiles.acted) !== null;
}
