import type { BoostKey } from '../../../catalog/domain/creatures.js';
import type { BattleEvent, BattleFighter, BattleState, FieldSlot, Look, Position, Seat, SideAction, Where } from '../battle-types.js';

export const freshBoosts = (): Record<BoostKey, number> => ({ atk: 0, def: 0, satk: 0, sdef: 0, spd: 0, acc: 0, eva: 0 });
export const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

export const emit = (battle: BattleState, event: BattleEvent): number => battle.events.push(event);
export const sideIndexOf = (battle: BattleState, fighter: BattleFighter): number => battle.sides.findIndex((side) => side.team.includes(fighter));

export const positionsOn = (battle: BattleState, sideIndex: number): Position[] => battle.sides[sideIndex].slots.map((_, slot) => ({ side: sideIndex, slot }));
export const positions = (battle: BattleState): Position[] => battle.sides.flatMap((_, sideIndex) => positionsOn(battle, sideIndex));
export const samePosition = (a: Position, b: Position): boolean => a.side === b.side && a.slot === b.slot;
export const across = (at: Position): Position => ({ side: 1 - at.side, slot: at.slot });
export const slotAt = (battle: BattleState, at: Position): FieldSlot => battle.sides[at.side].slots[at.slot];
export const fighterAt = (battle: BattleState, at: Position): BattleFighter => battle.sides[at.side].team[slotAt(battle, at).fighter];
export const captainOf = (battle: BattleState, sideIndex: number): Seat => battle.seats[sideIndex];
export const slotsOf = (battle: BattleState, seat: number): Position[] => positions(battle).filter((at) => slotAt(battle, at).seat === seat);
export const actionsOf = (battle: BattleState, seat: number): SideAction[] => slotsOf(battle, seat).flatMap((at) => slotAt(battle, at).action ?? []);

export const positionOf = (battle: BattleState, fighter: BattleFighter): Position | null => {
  const sideIndex = sideIndexOf(battle, fighter);
  const { team, slots } = battle.sides[sideIndex];
  const slot = slots.findIndex((held) => team[held.fighter] === fighter);
  return slot === -1 ? null : { side: sideIndex, slot };
};

export const whereAt = (battle: BattleState, at: Position): Where => (battle.slots === 1 ? { side: at.side } : { side: at.side, slot: at.slot });
export const where = (battle: BattleState, fighter: BattleFighter): Where => {
  const at = positionOf(battle, fighter);
  return at ? whereAt(battle, at) : { side: sideIndexOf(battle, fighter) };
};

export const activeOf = (battle: BattleState, sideIndex: number): BattleFighter => fighterAt(battle, { side: sideIndex, slot: 0 });
export const onField = (battle: BattleState, fighter: BattleFighter): boolean => fighter.hp > 0 && positionOf(battle, fighter) !== null;

function livingOn(battle: BattleState, sideIndex: number, living: BattleFighter[] = []): BattleFighter[] {
  const { team, slots } = battle.sides[sideIndex];
  for (const slot of slots) if (team[slot.fighter].hp > 0) living.push(team[slot.fighter]);
  return living;
}

export function activeFighters(battle: BattleState): BattleFighter[] {
  const living: BattleFighter[] = [];
  for (let sideIndex = 0; sideIndex < battle.sides.length; sideIndex++) livingOn(battle, sideIndex, living);
  return living;
}

export const foesOf = (battle: BattleState, fighter: BattleFighter): BattleFighter[] => livingOn(battle, 1 - sideIndexOf(battle, fighter));
export const foeOf = (battle: BattleState, fighter: BattleFighter): BattleFighter | null => foesOf(battle, fighter)[0] ?? null;
export const allyOf = (battle: BattleState, fighter: BattleFighter): BattleFighter | null =>
  livingOn(battle, sideIndexOf(battle, fighter)).find((other) => other !== fighter) ?? null;

export const benchFor = (battle: BattleState, at: Position): number[] => {
  const { team, slots } = battle.sides[at.side];
  const { seat } = slotAt(battle, at);
  return team.flatMap((fighter, index) => (fighter.seat === seat && fighter.hp > 0 && !slots.some((slot) => slot.fighter === index) ? [index] : []));
};

export const nameOf = (fighter: BattleFighter): string => fighter.volatiles.illusion?.name ?? fighter.name;
export const hasBench = (battle: BattleState, fighter: BattleFighter): boolean => {
  const at = positionOf(battle, fighter);
  return at !== null && benchFor(battle, at).length > 0;
};

export function lookOf(fighter: BattleFighter): Look {
  return {
    name: fighter.name,
    speciesName: fighter.speciesName,
    gender: fighter.gender,
    sprite: fighter.sprite,
    floats: fighter.floats,
    types: fighter.types,
    shiny: fighter.shiny,
    rarity: fighter.rarity,
  };
}
