import type { BattleFighter, BattleMove, BattleState } from '../battle-types.js';
import { foeOf } from './state.js';

export function resolveTargets(battle: BattleState, user: BattleFighter, move: BattleMove): BattleFighter[] {
  if (move.aimable && move.target === 'self') return [user];
  const foe = foeOf(battle, user);
  return foe ? [foe] : [];
}
