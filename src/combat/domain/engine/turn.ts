import { moveAt } from '../moves.js';
import type { BattleEvent, BattleSide, BattleState, Mover, PausedTurn, Position, SwitchAction } from '../battle-types.js';
import { useMove } from './use-move.js';
import { residual } from './residual.js';
import { doSwitch, entryOrder, runEntry, settle, wakeAbilities } from './switching.js';
import { activeFighters, benchFor, emit, fighterAt, hasBench, nameOf, positionOf, positions, samePosition, slotAt, whereAt } from './state.js';
import { chain, run, speedOf } from './ability-engine.js';
import { movePriority } from './effects.js';
import { conflict } from '../../../shared/domain/errors.js';

export const TURN_LIMIT = 100;
const FOCUS_MOVES = new Set(['focus-punch', 'shell-trap', 'beak-blast']);

function alive(side: BattleSide): boolean {
  return side.team.some((f) => f.hp > 0);
}

function clearActions(battle: BattleState): void {
  for (const at of positions(battle)) slotAt(battle, at).action = null;
}

function finish(battle: BattleState, winner: number | null, reason: 'limit' | 'forfeit' | null = null): void {
  battle.status = 'finished';
  battle.winner = winner;
  emit(battle, { type: 'end', winner, ...(reason ? { reason } : {}) });
}

export function forfeit(battle: BattleState, sideIndex: number): BattleEvent[] {
  if (battle.status !== 'active') throw conflict('La pelea ya terminó.');
  const events: BattleEvent[] = [];
  battle.events = events;
  clearActions(battle);
  finish(battle, 1 - sideIndex, 'forfeit');
  return events;
}

function checkEnd(battle: BattleState): boolean {
  const lost = battle.sides.map((side) => !alive(side));
  if (!lost[0] && !lost[1]) return false;
  finish(battle, lost[0] && lost[1] ? null : lost[0] ? 1 : 0);
  return true;
}

function hpShare(side: BattleSide): number {
  return side.team.reduce((sum, f) => sum + f.hp / f.stats.hp, 0);
}

export function resolveTurn(battle: BattleState): BattleEvent[] {
  const events: BattleEvent[] = [{ type: 'turn', turn: battle.turn }];
  battle.events = events;
  battle.moved = new Set();
  for (const fighter of activeFighters(battle)) fighter.activeTurns += 1;
  const acts = positions(battle).flatMap((at) => {
    const { action } = slotAt(battle, at);
    return action ? [{ at, ...action }] : [];
  });
  battle.chosen = new Map(positions(battle).map((at) => {
    const fighter = fighterAt(battle, at);
    const { action } = slotAt(battle, at);
    return [fighter, action?.type === 'move' ? moveAt(fighter, action.move) : null];
  }));
  clearActions(battle);
  for (const side of battle.sides) for (const fighter of side.team) delete fighter.turnHit;

  const entered: Position[] = [];
  for (const action of acts) {
    if (action.type !== 'switch') continue;
    if (doSwitch(battle, action.at, action.to)) wakeAbilities(battle, fighterAt(battle, action.at));
    entered.push(action.at);
  }
  for (const at of entryOrder(battle, entered)) runEntry(battle, at);
  settle(battle);
  if (checkEnd(battle)) return done(battle, events);

  const movers: Mover[] = acts
    .filter((a) => a.type === 'move')
    .map((action) => {
      const fighter = fighterAt(battle, action.at);
      const move = moveAt(fighter, action.move);
      const frac = run(battle, fighter, 'onFractionalPriority', move);
      return {
        ...action,
        fighter,
        prio: chain(battle, fighter, 'onModifyPriority', movePriority(battle, fighter, move), move),
        frac: frac ?? 0,
        spd: speedOf(battle, fighter),
        tie: battle.random(),
      };
    })
    .sort((x, y) => y.prio - x.prio || y.frac - x.frac || (battle.field.rooms.trickroom ? x.spd - y.spd : y.spd - x.spd) || y.tie - x.tie);

  const why = movers.length === 2 ? (movers[0].prio !== movers[1].prio || movers[0].frac !== movers[1].frac ? 'priority' : movers[0].spd !== movers[1].spd ? 'speed' : 'tie') : null;
  movers.forEach((a, i) => (a.why = i === 0 ? why : null));

  for (const mover of movers) {
    const move = moveAt(mover.fighter, mover.move);
    if (FOCUS_MOVES.has(move.id) && mover.fighter.hp > 0) {
      mover.fighter.volatiles.focusing = move.id;
      emit(battle, { type: 'focus', ...whereAt(battle, mover.at), name: nameOf(mover.fighter), move: move.name, key: move.id });
    }
  }

  return continueTurn(battle, events, movers, 0);
}

function continueTurn(battle: BattleState, events: BattleEvent[], movers: Mover[], from: number): BattleEvent[] {
  for (let i = from; i < movers.length; i++) {
    const mover = movers[i];
    const at = positionOf(battle, mover.fighter);
    if (!at) continue;
    mover.at = at;
    useMove(battle, mover.fighter, mover, mover.prio, mover.why);
    reorderRest(movers, i + 1);
    settle(battle);
    if (checkEnd(battle)) return done(battle, events);
    const others = positions(battle).filter((at) => !samePosition(at, mover.at));
    if (pauseForSwitch(battle, [mover.at, ...others], movers, i + 1)) return done(battle, events);
  }
  residual(battle);
  settle(battle);
  if (checkEnd(battle)) return done(battle, events);
  battle.turn += 1;
  if (battle.turn > TURN_LIMIT) {
    const [h0, h1] = battle.sides.map(hpShare);
    finish(battle, h0 === h1 ? null : h0 > h1 ? 0 : 1, 'limit');
    return done(battle, events);
  }
  afterTurn(battle);
  return done(battle, events);
}

function reorderRest(movers: Mover[], from: number): void {
  for (const order of ['last', 'next'] as const) {
    const at = movers.findIndex((mover, i) => i >= from && mover.fighter.volatiles.turnOrder === order);
    if (at === -1) continue;
    const [mover] = movers.splice(at, 1);
    delete mover.fighter.volatiles.turnOrder;
    movers.splice(order === 'next' ? from : movers.length, 0, mover);
  }
}

function pauseForSwitch(battle: BattleState, order: Position[], movers: Mover[], next: number): boolean {
  for (const at of order) {
    if (switchNow(battle, at)) {
      battle.pending = { movers, next };
      battle.phase = 'switchout';
      return true;
    }
  }
  return false;
}

function switchNow(battle: BattleState, at: Position): boolean {
  const slot = slotAt(battle, at);
  const fighter = fighterAt(battle, at);
  if (!fighter.volatiles.switchNow) return false;
  delete fighter.volatiles.switchNow;
  const options = benchFor(battle, at);
  if (fighter.hp <= 0 || !options.length) {
    delete slot.pass;
    return false;
  }
  emit(battle, { type: 'switchOut', ...whereAt(battle, at), name: nameOf(fighter) });
  if (options.length === 1) {
    selfSwitch(battle, at, options[0]);
    return false;
  }
  slot.mustSwitch = true;
  return true;
}

function selfSwitch(battle: BattleState, at: Position, to: number): void {
  if (doSwitch(battle, at, to)) wakeAbilities(battle, fighterAt(battle, at));
  runEntry(battle, at);
  settle(battle);
}

export function resolveSwitchOut(battle: BattleState, paused: PausedTurn): BattleEvent[] {
  const events: BattleEvent[] = [];
  battle.events = events;
  const [at] = positions(battle).filter((held) => slotAt(battle, held).mustSwitch);
  const slot = slotAt(battle, at);
  const to = (slot.action as SwitchAction).to;
  clearActions(battle);
  slot.mustSwitch = false;
  const { movers, next } = paused;
  delete battle.pending;
  battle.phase = 'choose';
  selfSwitch(battle, at, to);
  if (checkEnd(battle)) return done(battle, events);
  if (pauseForSwitch(battle, positions(battle), movers, next)) return done(battle, events);
  return continueTurn(battle, events, movers, next);
}

function done(battle: BattleState, events: BattleEvent[]): BattleEvent[] {
  battle.events = [];
  return events;
}

function afterTurn(battle: BattleState): void {
  let anyReplace = false;
  const claimed = new Map<number, number>();
  for (const at of positions(battle)) {
    const slot = slotAt(battle, at);
    const fighter = fighterAt(battle, at);
    const escaping = fighter.hp > 0 && !!fighter.volatiles.switchNow && hasBench(battle, fighter);
    delete fighter.volatiles.switchNow;
    const taken = claimed.get(slot.seat) ?? 0;
    slot.mustSwitch = (fighter.hp <= 0 || escaping) && benchFor(battle, at).length > taken;
    if (slot.mustSwitch) {
      claimed.set(slot.seat, taken + 1);
      anyReplace = true;
      emit(battle, { type: 'replace', ...whereAt(battle, at) });
    }
  }
  battle.phase = anyReplace ? 'replace' : 'choose';
}

export function resolveReplacements(battle: BattleState): BattleEvent[] {
  const events: BattleEvent[] = [];
  battle.events = events;
  const entered: Position[] = [];
  for (const at of positions(battle)) {
    const slot = slotAt(battle, at);
    if (slot.mustSwitch && slot.action?.type === 'switch') {
      if (doSwitch(battle, at, slot.action.to)) wakeAbilities(battle, fighterAt(battle, at));
      entered.push(at);
    }
    slot.action = null;
    slot.mustSwitch = false;
  }
  for (const at of entryOrder(battle, entered)) runEntry(battle, at);
  settle(battle);
  battle.phase = 'choose';
  if (!checkEnd(battle)) {
    const pending = positions(battle).some((at) => fighterAt(battle, at).hp <= 0);
    if (pending) afterTurn(battle);
  }
  return done(battle, events);
}
