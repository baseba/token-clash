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
  forms: SpeciesForm[];
  cosmeticForms: CosmeticForm[];
}

export interface CosmeticForm {
  label: string;
  sprite: string;
  types: string[];
  withoutShiny?: boolean;
}

export interface SpeciesForm {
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

export interface Variety {
  key: string;
  name: string;
  caption: string;
  types: string[];
  sprite: string;
  withoutShiny?: boolean;
}

export function varietiesOf(entry: PokedexEntry): Variety[] {
  const [regularLook, ...looks] = entry.cosmeticForms;
  const regular = { key: String(entry.id), name: entry.name, caption: regularLook?.label ?? entry.name, types: entry.types, sprite: String(entry.id) };
  const forms = entry.forms.map((form) => ({ key: String(form.id), name: form.name, caption: form.name, types: form.types, sprite: form.sprite }));
  const cosmetic = looks.map((look) => ({ key: look.sprite, name: entry.name, caption: look.label, types: look.types, sprite: look.sprite, withoutShiny: look.withoutShiny }));
  return [regular, ...forms, ...cosmetic];
}

export function varietiesTip(entry: PokedexEntry): string {
  const others = varietiesOf(entry).slice(1).map((variety) => variety.caption);
  return `${entry.forms.length ? 'Otras formas' : 'Variantes'}: ${others.join(', ')}`;
}

export const ALL_GENERATIONS = -1;

export const OWNERSHIP = { all: 'Todos', have: 'Registrados', missing: 'Me faltan', shiny: 'Shiny' };
export type Ownership = keyof typeof OWNERSHIP;

export const GEN_LABELS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
export const DEX_STATS = ['PS', 'Ataque', 'Defensa', 'At. esp.', 'Def. esp.', 'Velocidad'];

export const dexNumber = (id: number): string => `N.º ${String(id).padStart(4, '0')}`;

export function genderText(rate: number | null): string {
  if (rate == null) return '—';
  if (rate === -1) return 'Sin género';
  const female = (rate / 8) * 100;
  return `♂ ${(100 - female).toLocaleString('es')}% · ♀ ${female.toLocaleString('es')}%`;
}

const range = ([first, last]: [number, number], total: number): number[] => Array.from({ length: Math.min(last, total) - first + 1 }, (_, i) => first + i);

export const generationRange = (dex: Pokedex, generation: number): [number, number] => (generation === ALL_GENERATIONS ? [1, dex.total] : dex.generations[generation]);

export function generationIds(dex: Pokedex, generation: number): number[] {
  return range(generationRange(dex, generation), dex.total);
}

export function startingGeneration(dex: Pokedex, saved: string | null): number {
  const generationOf = (id: number) => dex.generations.findIndex(([first, last]) => id >= first && id <= last);
  const generation = Number(saved ?? Math.max(0, generationOf(dex.entries[0]?.id ?? 1)));
  return generation >= ALL_GENERATIONS && generation < dex.generations.length ? generation : 0;
}

export function matchesFilter(id: number, entry: PokedexEntry | undefined, ownership: Ownership, query: string): boolean {
  if (ownership === 'have' && !entry) return false;
  if (ownership === 'missing' && entry) return false;
  if (ownership === 'shiny' && !entry?.shiny) return false;
  const words = query.trim().toLowerCase();
  if (words && !(String(id).includes(words.replace(/^#|^n\.?º?\s*/i, '')) || entry?.name.toLowerCase().includes(words))) return false;
  return true;
}
