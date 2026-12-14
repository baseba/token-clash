import { z } from 'zod';
import { dexNumber, lineage, family, speciesData, spriteOf } from './creatures.js';
import { readCatalog } from './data-file.js';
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
  forms: RegionalForm[];
  cosmeticForms: CosmeticForm[];
}

export interface CosmeticForm {
  label: string;
  sprite: string;
}

export interface RegionalForm {
  id: number;
  name: string;
  types: string[];
  sprite: string;
}

export interface Pokedex {
  total: number;
  generations: [number, number][];
  registered: number;
  shinies: number;
  entries: PokedexEntry[];
}

const COSMETIC_FORMS = z.record(z.string(), z.strictObject({ regular: z.string(), forms: z.record(z.string(), z.string()) })).parse(readCatalog('cosmetic-forms.json'));

function cosmeticFormsOf(id: number): CosmeticForm[] {
  const cosmetic = COSMETIC_FORMS[id];
  if (!cosmetic) return [];
  return [{ label: cosmetic.regular, sprite: String(id) }, ...Object.entries(cosmetic.forms).map(([sprite, label]) => ({ label, sprite }))];
}

const abilityName = (key: string) => abilityInfo(key)?.name ?? key;
function dexFamily(id: number): { id: number; stage: number }[] {
  const byDex = new Map<number, { id: number; stage: number }>();
  for (const member of family(id)) if (!byDex.has(dexNumber(member.id))) byDex.set(dexNumber(member.id), { id: dexNumber(member.id), stage: member.stage });
  return [...byDex.values()];
}

function regionalForm(id: number): RegionalForm | null {
  const variety = speciesData(id);
  return variety ? { id, name: variety.name, types: variety.types, sprite: spriteOf(id) } : null;
}

export function pokedexOf(roster: RosterEntry[]): Pokedex {
  const rows = new Map<number, Omit<PokedexEntry, 'family'>>();
  for (const entry of roster) {
    lineage(entry.finalID).forEach((variety, depth) => {
      const id = dexNumber(variety);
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
          forms: [],
          cosmeticForms: cosmeticFormsOf(id),
        };
        rows.set(id, row);
      }
      if (depth === 0) {
        row.owned += 1;
        row.levels.push(entry.level);
      }
      if (entry.shiny) row.shiny = true;
      const form = variety === id ? null : regionalForm(variety);
      if (form && !row.forms.some((seen) => seen.id === form.id)) row.forms.push(form);
    });
  }
  const entries = [...rows.values()]
    .sort((a, b) => a.id - b.id)
    .map((row) => ({ ...row, levels: row.levels.sort((a, b) => b - a), forms: row.forms.sort((a, b) => a.id - b.id), family: dexFamily(row.id).map(({ id, stage }) => ({ id, stage, name: rows.get(id)?.name ?? null })) }));
  return { total: DEX_LIMIT, generations: GENERATIONS, registered: entries.length, shinies: entries.filter((e) => e.shiny).length, entries };
}
