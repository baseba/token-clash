import { distinctSpecies, lineage, lineageLearnset, speciesData, type SpeciesData } from '../../catalog/domain/creatures.js';
import { MAX_LEVEL } from '../../catalog/domain/tower-cast.js';
import { MOVES_PER_FIGHTER } from '../../combat/domain/fighter.js';
import { moveData } from '../../combat/domain/moves.js';
import { alwaysDamages } from '../../combat/domain/random-party.js';

const FIRST_FAIR_LEVEL = 10;
const LEVELS_AFTER_PREVIOUS = 6;
const LAST_FAIR_LEVEL = 60;
const HIGHEST_SPECIES = 1025;
const TRAINER_BONUS = 1.5;
const CLIMB_BONUS = 4;
const BOSS_BONUS = 1.5;

export const expForLevel = (level: number): number => Math.min(level, MAX_LEVEL) ** 3;

export function levelForExp(exp: number): number {
  let level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(Math.cbrt(exp))));
  while (level > 1 && expForLevel(level) > exp) level--;
  return level;
}

export const baseStatTotal = (speciesId: number): number => speciesData(speciesId)?.stats.reduce((sum, stat) => sum + stat, 0) ?? 300;

export const baseExperience = (speciesId: number): number => Math.round(baseStatTotal(speciesId) ** 2 / 1300);

export function expYield({ speciesId, level }: { speciesId: number; level: number }, ownLevel: number, boss: boolean): number {
  const scaled = ((baseExperience(speciesId) * level) / 5) * ((2 * level + 10) / (level + ownLevel + 10)) ** 2.5;
  return Math.floor((Math.floor(scaled) + 1) * TRAINER_BONUS * CLIMB_BONUS * (boss ? BOSS_BONUS : 1));
}

export const evolutionPath = (finalId: number): number[] => lineage(finalId).reverse();

interface LevelFit {
  slope: number;
  base: number;
}

type EvolutionStage = 1 | 2;

const evolutionStage = (data: SpeciesData): EvolutionStage => (data.stage === 2 ? 2 : 1);

function fitOf(points: readonly [number, number][]): LevelFit {
  const meanX = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const meanY = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  const slope = points.reduce((sum, [x, y]) => sum + (x - meanX) * y, 0) / (points.reduce((sum, [x]) => sum + (x - meanX) ** 2, 0) || 1);
  return { slope, base: meanY - slope * meanX };
}

const LEVEL_FIT: Readonly<Record<EvolutionStage, LevelFit>> = (() => {
  const points: Record<EvolutionStage, [number, number][]> = { 1: [], 2: [] };
  for (let id = 1; id <= HIGHEST_SPECIES; id++) {
    const data = speciesData(id);
    if (data?.evolvesFrom && data.evolvesAt) points[evolutionStage(data)].push([baseStatTotal(id), data.evolvesAt]);
  }
  return { 1: fitOf(points[1]), 2: fitOf(points[2]) };
})();

function fairLevel(speciesId: number, data: SpeciesData, previous: number): number {
  const fit = LEVEL_FIT[evolutionStage(data)];
  const fitted = Math.round(fit.base + fit.slope * baseStatTotal(speciesId));
  return Math.min(LAST_FAIR_LEVEL, Math.max(previous ? previous + LEVELS_AFTER_PREVIOUS : FIRST_FAIR_LEVEL, fitted));
}

export function evolutionLevel(speciesId: number): number | null {
  const data = speciesData(speciesId);
  if (!data?.evolvesFrom) return null;
  if (data.evolvesAt) return data.evolvesAt;
  return fairLevel(speciesId, data, evolutionLevel(data.evolvesFrom) ?? 0);
}

export function formAtLevel(finalId: number, level: number): number {
  const path = evolutionPath(finalId);
  let form = path[0];
  for (const next of path.slice(1)) {
    if ((evolutionLevel(next) ?? Infinity) > level) break;
    form = next;
  }
  return form;
}

const learnable = (id: string): boolean => !!moveData(id)?.supported;

export function levelMovesUpTo(speciesId: number, level: number): string[] {
  return [...lineageLearnset(speciesId)]
    .filter(([id, learned]) => learnable(id) && learned.level <= level)
    .sort((a, b) => a[1].level - b[1].level || a[0].localeCompare(b[0]))
    .map(([id]) => id);
}

export function movesAtLevel(speciesId: number, level: number, chosen?: readonly string[]): string[] {
  const reached = levelMovesUpTo(speciesId, level);
  const kept = chosen?.filter((id) => reached.includes(id)) ?? [];
  const latest = reached.filter((id) => !kept.includes(id)).reverse();
  const moves = [...kept, ...latest].slice(0, MOVES_PER_FIGHTER);
  if (moves.some(alwaysDamages)) return moves;
  const attack = reached.find(alwaysDamages) ?? levelMovesUpTo(speciesId, MAX_LEVEL).find(alwaysDamages);
  if (!attack) return moves.length ? moves : ['tackle'];
  return [attack, ...moves].slice(0, MOVES_PER_FIGHTER);
}

export const lineOf = (speciesId: number): number => distinctSpecies(evolutionPath(speciesId)[0]);
