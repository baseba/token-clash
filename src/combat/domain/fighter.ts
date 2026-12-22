import { abilityInfo } from '../../catalog/domain/abilities.js';
import { abilityFor, genderFor, natureFor, PERFECT_IVS, natureInfo, learnedMoves, moveOrigins, species, statsFor, type EntryLike } from '../../catalog/domain/creatures.js';
import { rng, shuffled } from '../../shared/domain/random.js';
import type { Ivs, RosterEntry } from '../../catalog/domain/roster-entry.js';
import { isHeldItem } from '../../catalog/domain/held-items.js';
import { moveData, moveFor, onlyInDoubles } from './moves.js';
import type { Fighter, MoveData } from './battle-types.js';

export type { Fighter };

export const MOVES_PER_FIGHTER = 4;
export const BATTLE_LEVEL = 100;
const NO_EVS: Ivs = { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 };

export function movepool(entry: EntryLike): MoveData[] {
  const owner = { speciesId: entry.finalID, nature: natureFor(entry), types: species(entry).types };
  return learnedMoves(entry).map((id) => moveFor(id, owner));
}

export function selectableMoves(entry: EntryLike): string[] {
  return learnedMoves(entry).filter((id) => (moveData(id) as MoveData).supported);
}

export function usableMovepool(entry: EntryLike): string[] {
  return selectableMoves(entry).filter((id) => !onlyInDoubles(id));
}

export function defaultMoveset(entry: EntryLike): string[] {
  const usable = usableMovepool(entry);
  const reached = [...moveOrigins(entry)].flatMap(([id, { origin }]) => (origin === 'level' && usable.includes(id) ? [id] : []));
  if (reached.length) return reached.slice(-MOVES_PER_FIGHTER);
  if (usable.length) return usable.slice(0, MOVES_PER_FIGHTER);
  return ['tackle'];
}

export function validMoveset(entry: EntryLike, ids: unknown): ids is string[] {
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MOVES_PER_FIGHTER || new Set(ids).size !== ids.length) return false;
  const pool = new Set(learnedMoves(entry));
  return ids.every((id) => typeof id === 'string' && pool.has(id) && (moveData(id) as MoveData).supported);
}

export function movesetFor(entry: EntryLike): string[] {
  const saved = [...new Set(entry.moveset ?? [])].slice(0, MOVES_PER_FIGHTER);
  const pool = new Set(selectableMoves(entry));
  const spares = shuffled(usableMovepool(entry).filter((id) => !saved.includes(id)), rng(`mv:${entry.id ?? entry.finalID}:${saved}`));
  const moves = saved.map((id) => (pool.has(id) ? id : spares.shift())).filter(Boolean) as string[];
  return moves.length ? moves : defaultMoveset(entry);
}

export function buildFighter(entry: RosterEntry): Fighter {
  const sp = species(entry);
  const level = entry.battleLevel ?? BATTLE_LEVEL;
  const iv = entry.battleIvs ?? PERFECT_IVS;
  const evs = entry.evs ?? NO_EVS;
  const ability = abilityFor(entry);
  const { hp, atk, def, satk, sdef, spd } = sp.stats;
  const nature = natureFor(entry);
  const stats = statsFor([hp, atk, def, satk, sdef, spd], iv, level, nature, evs);
  return {
    uid: entry.id,
    name: entry.nickname || sp.name,
    speciesName: sp.name,
    speciesId: sp.id,
    types: sp.types,
    rarity: entry.rarity,
    shiny: entry.shiny,
    level,
    stats,
    moves: movesetFor(entry).map((id) => moveFor(id, { speciesId: sp.id, nature, types: sp.types })),
    sprite: sp.sprite,
    floats: sp.floats,
    ability,
    abilityInfo: abilityInfo(ability),
    gender: genderFor(entry),
    nature,
    natureInfo: nature ? natureInfo(nature) : null,
    ivs: iv,
    evs,
    speciesBase: sp.stats,
    ...(isHeldItem(entry.heldItem) ? { item: entry.heldItem } : {}),
  };
}
