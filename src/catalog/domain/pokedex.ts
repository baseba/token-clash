import { dexNumber, lineage, family, speciesData } from './creatures.js';
import { abilityInfo } from './abilities.js';
import type { RosterEntry } from './roster-entry.js';

export const GENERATIONS: [number, number][] = [
  [1, 151],
  [152, 251],
  [252, 386],
  [387, 493],
  [494, 649],
  [650, 721],
  [722, 809],
  [810, 905],
  [906, 1025],
];

export const DEX_LIMIT = GENERATIONS[GENERATIONS.length - 1][1];

export interface PokedexEntry {
  id: number;
  name: string;
  types: string[];
  stats: [number, number, number, number, number, number];
  genus: string | null;
  entry: string | null;
  height: number | null;
  weight: number | null;
  genderRate: number | null;
  abilities: { name: string; hidden: boolean }[];
  owned: number;
  shiny: boolean;
  levels: number[];
  family: { id: number; stage: number; name: string | null }[];
}

export interface Pokedex {
  total: number;
  generations: [number, number][];
  registered: number;
  shinies: number;
  entries: PokedexEntry[];
}

const abilityName = (key: string) => abilityInfo(key)?.name ?? key;
function dexFamily(id: number): { id: number; stage: number }[] {
  const byDex = new Map<number, { id: number; stage: number }>();
  for (const member of family(id)) if (!byDex.has(dexNumber(member.id))) byDex.set(dexNumber(member.id), { id: dexNumber(member.id), stage: member.stage });
  return [...byDex.values()];
}

export function pokedexOf(roster: RosterEntry[]): Pokedex {
  const rows = new Map<number, Omit<PokedexEntry, 'family'>>();
  for (const entry of roster) {
    lineage(entry.finalID).map(dexNumber).forEach((id, depth) => {
      const species = speciesData(id);
      if (!species) return;
      let row = rows.get(id);
      if (!row) {
        row = {
          id,
          name: species.name,
          types: species.types,
          stats: species.stats,
          genus: species.genus ?? null,
          entry: species.dexEntry ?? null,
          height: species.height ?? null,
          weight: species.weight ?? null,
          genderRate: species.genderRate ?? null,
          abilities: [
            ...species.abilities.map((key) => ({ name: abilityName(key), hidden: false })),
            ...(species.hiddenAbility && !species.abilities.includes(species.hiddenAbility)
              ? [{ name: abilityName(species.hiddenAbility), hidden: true }]
              : []),
          ],
          owned: 0,
          shiny: false,
          levels: [],
        };
        rows.set(id, row);
      }
      if (depth === 0) {
        row.owned += 1;
        row.levels.push(entry.level);
      }
      if (entry.shiny) row.shiny = true;
    });
  }
  const entries = [...rows.values()]
    .sort((a, b) => a.id - b.id)
    .map((row) => ({ ...row, levels: row.levels.sort((a, b) => b - a), family: dexFamily(row.id).map(({ id, stage }) => ({ id, stage, name: rows.get(id)?.name ?? null })) }));
  return { total: DEX_LIMIT, generations: GENERATIONS, registered: entries.length, shinies: entries.filter((e) => e.shiny).length, entries };
}
