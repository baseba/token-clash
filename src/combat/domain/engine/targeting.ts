import { moveReach, type MoveReach } from '../../../catalog/domain/creatures.js';
import type { BattleFighter, BattleMove, BattleState, MoveData, Position } from '../battle-types.js';
import { activeFighters, allyOf, fighterAt, foeOf, foesOf, onField, positionOf, positionsOn, sideIndexOf } from './state.js';
import { abilityKey, flag } from './abilities.js';
import { speedOf } from './ability-engine.js';

type ReachRule =
  | { hits: 'nobody' }
  | { hits: 'one'; foes: boolean; ally: boolean; self: boolean }
  | { hits: 'every'; foes: boolean; ally: boolean; self: boolean }
  | { hits: 'randomFoe' }
  | { hits: 'lastAttacker' };

const NOBODY: ReachRule = { hits: 'nobody' };
const ANY_ADJACENT: ReachRule = { hits: 'one', foes: true, ally: true, self: false };

const REACH: Record<MoveReach, ReachRule> = {
  normal: ANY_ADJACENT,
  any: ANY_ADJACENT,
  adjacentFoe: { hits: 'one', foes: true, ally: false, self: false },
  adjacentAlly: { hits: 'one', foes: false, ally: true, self: false },
  adjacentAllyOrSelf: { hits: 'one', foes: false, ally: true, self: true },
  allAdjacentFoes: { hits: 'every', foes: true, ally: false, self: false },
  allAdjacent: { hits: 'every', foes: true, ally: true, self: false },
  allies: { hits: 'every', foes: false, ally: true, self: true },
  allySide: NOBODY,
  allyTeam: NOBODY,
  foeSide: NOBODY,
  all: NOBODY,
  self: NOBODY,
  randomNormal: { hits: 'randomFoe' },
  scripted: { hits: 'lastAttacker' },
};

const REDIRECTING: Record<string, string> = { electric: 'lightning-rod', water: 'storm-drain' };

export interface Aimed {
  targets: BattleFighter[];
  drawnBy: BattleFighter | null;
}

const reachRule = (move: MoveData): ReachRule => REACH[moveReach(move.id) ?? (move.kind === 'attack' || move.target === 'foe' ? 'normal' : 'self')];

export type Reach = ReachRule['hits'];

export const reachOf = (move: MoveData): Reach => reachRule(move).hits;

export const hitsFighters = (move: MoveData): boolean => reachOf(move) !== 'nobody';

export const coversWholeField = (move: MoveData): boolean => moveReach(move.id) === 'all';

export const splitsItsHits = (move: MoveData): boolean => move.id === 'dragon-darts';

export const sharedWithAllies = (move: MoveData): boolean => {
  const rule = reachRule(move);
  return rule.hits === 'every' && rule.self;
};

const sameSide = (battle: BattleState, one: BattleFighter, other: BattleFighter): boolean => sideIndexOf(battle, one) === sideIndexOf(battle, other);

const livingOn = (battle: BattleState, sideIndex: number): Position[] => positionsOn(battle, sideIndex).filter((at) => fighterAt(battle, at).hp > 0);

export function targetOptions(battle: BattleState, user: BattleFighter, move: MoveData): Position[] {
  const rule = reachRule(move);
  const mine = positionOf(battle, user);
  if (battle.slots === 1 || rule.hits !== 'one' || !mine) return [];
  const allies = livingOn(battle, mine.side).filter((at) => at.slot !== mine.slot);
  return [...(rule.foes ? livingOn(battle, 1 - mine.side) : []), ...(rule.ally ? allies : []), ...(rule.self ? [mine] : [])];
}

function singleTargets(battle: BattleState, user: BattleFighter, move: BattleMove): BattleFighter[] {
  if (move.aimable && move.target === 'self') return [user];
  if (move.kind === 'status' && move.target !== 'foe') return [];
  const foe = foeOf(battle, user);
  return foe ? [foe] : [];
}

function pickOne(battle: BattleState, candidates: BattleFighter[]): BattleFighter[] {
  return candidates.length > 1 ? [candidates[Math.floor(battle.random() * candidates.length)]] : candidates;
}

function ignoresRedirection(battle: BattleState, user: BattleFighter, move: BattleMove): boolean {
  return move.id === 'snipe-shot' || !!move.ignoresAbility || flag(battle, user, 'moldBreaker');
}

function redirector(battle: BattleState, user: BattleFighter, move: BattleMove, target: BattleFighter): BattleFighter | null {
  const ability = move.type ? REDIRECTING[move.type] : undefined;
  if (!ability || ignoresRedirection(battle, user, move)) return null;
  const drawing = activeFighters(battle).filter((fighter) => fighter !== user && abilityKey(battle, fighter) === ability);
  const foremost = drawing.reduce<BattleFighter | null>((first, fighter) => (first && drawsFirst(battle, first, fighter) ? first : fighter), null);
  return foremost === target ? null : foremost;
}

const drawsFirst = (battle: BattleState, one: BattleFighter, other: BattleFighter): boolean =>
  battle.field.rooms.trickroom ? speedOf(battle, one) <= speedOf(battle, other) : speedOf(battle, one) >= speedOf(battle, other);

const livingAllies = (battle: BattleState, user: BattleFighter): BattleFighter[] =>
  activeFighters(battle).filter((fighter) => fighter !== user && sameSide(battle, fighter, user));

export function spreadTargets(battle: BattleState, user: BattleFighter, move: MoveData): BattleFighter[] {
  const rule = reachRule(move);
  if (rule.hits !== 'every') return [];
  const team = activeFighters(battle).filter((fighter) => sameSide(battle, fighter, user) && (fighter === user ? rule.self : rule.ally));
  return [...(rule.foes ? foesOf(battle, user) : []), ...team];
}

function chosen(battle: BattleState, user: BattleFighter, rule: Extract<ReachRule, { hits: 'one' }>, aim: Position | null): BattleFighter | null {
  const aimed = aim ? fighterAt(battle, aim) : null;
  if (aimed && sameSide(battle, aimed, user)) return aimed.hp > 0 ? aimed : null;
  if (!rule.foes) return [...livingAllies(battle, user), ...(rule.self ? [user] : [])][0] ?? null;
  if (aimed && aimed.hp > 0) return aimed;
  return pickOne(battle, foesOf(battle, user))[0] ?? null;
}

const POWDER_PROOF = new Set(['overcoat']);
const IGNORES_ATTENTION = new Set(['stalwart', 'propeller-tail']);

function attentionHolder(battle: BattleState, user: BattleFighter, move: BattleMove, target: BattleFighter): BattleFighter | null {
  if (sameSide(battle, target, user) || move.id === 'snipe-shot' || IGNORES_ATTENTION.has(abilityKey(battle, user) ?? '')) return null;
  const holder = foesOf(battle, user).find((foe) => foe.volatiles.attention?.turn === battle.turn);
  if (!holder || holder === target) return null;
  const powder = holder.volatiles.attention?.powder;
  return powder && (user.types.includes('grass') || POWDER_PROOF.has(abilityKey(battle, user) ?? '')) ? null : holder;
}

function chosenTarget(battle: BattleState, user: BattleFighter, move: BattleMove, rule: Extract<ReachRule, { hits: 'one' }>, aim: Position | null): Aimed {
  const target = chosen(battle, user, rule, aim);
  if (!target) return { targets: [], drawnBy: null };
  const drawnBy = drawer(battle, user, move, target);
  const partner = !drawnBy && splitsItsHits(move) ? allyOf(battle, target) : null;
  if (partner && partner !== user && !drawer(battle, user, move, partner)) return { targets: [target, partner], drawnBy: null };
  return { targets: [drawnBy ?? target], drawnBy };
}
function drawer(battle: BattleState, user: BattleFighter, move: BattleMove, target: BattleFighter): BattleFighter | null {
  return attentionHolder(battle, user, move, target) ?? redirector(battle, user, move, target);
}

export function resolveTargets(battle: BattleState, user: BattleFighter, move: BattleMove, aim: Position | null): Aimed {
  if (battle.slots === 1) return { targets: singleTargets(battle, user, move), drawnBy: null };
  const rule = reachRule(move);
  switch (rule.hits) {
    case 'nobody':
      return { targets: [], drawnBy: null };
    case 'one':
      return chosenTarget(battle, user, move, rule, aim);
    case 'every':
      return { targets: spreadTargets(battle, user, move), drawnBy: null };
    case 'randomFoe':
      return { targets: pickOne(battle, foesOf(battle, user)), drawnBy: null };
    case 'lastAttacker': {
      const attacker = user.turnHit?.by;
      return { targets: attacker && onField(battle, attacker) && !sameSide(battle, attacker, user) ? [attacker] : [], drawnBy: null };
    }
  }
}

export const ruleTarget = (battle: BattleState, user: BattleFighter, targets: BattleFighter[]): BattleFighter | null =>
  targets[0] ?? (battle.slots === 1 ? foeOf(battle, user) : null);
