import { z } from 'zod';
import { readCatalog } from './data-file.js';
import { effectiveness } from './type-chart.js';
import { knownAbility, INERT } from './abilities.js';
import type { Gender, Ivs, RosterEntry } from './roster-entry.js';
import { statValue } from '../../../shared/stat-formula.js';
import { fnv1a, rng, type Random } from '../../shared/domain/random.js';

export { effectiveness };

export type StatKey = 'hp' | 'atk' | 'def' | 'satk' | 'sdef' | 'spd';
export type Stats = Record<StatKey, number>;
const BOOST_KEYS = ['atk', 'def', 'satk', 'sdef', 'spd', 'acc', 'eva'] as const;
export type BoostKey = (typeof BOOST_KEYS)[number];
export type Boosts = Partial<Record<BoostKey, number>>;
export type MoveCategory = 'physical' | 'special' | 'status';
export const MAJOR_STATUSES = ['brn', 'par', 'psn', 'tox', 'slp', 'frz'] as const;
export type MajorStatus = (typeof MAJOR_STATUSES)[number];
const WEATHERS = ['sun', 'rain', 'sand', 'hail', 'snow', 'harshsun', 'heavyrain', 'winds'] as const;
export type Weather = (typeof WEATHERS)[number];

type Guard<T> = (value: unknown) => value is T;
const isNumber: Guard<number> = (value) => typeof value === 'number';
const isString: Guard<string> = (value) => typeof value === 'string';
const tupleOf = <T extends unknown[]>(...items: { [K in keyof T]: Guard<T[K]> }) => {
  const guards: Guard<unknown>[] = items;
  return z.custom<T>((value) => Array.isArray(value) && value.length === guards.length && guards.every((matches, i) => matches(value[i])));
};

const BOOSTS = z.partialRecord(z.enum(BOOST_KEYS), z.number());
const HIT_RANGE = tupleOf(isNumber, isNumber);
const MAJOR_STATUS = z.enum(MAJOR_STATUSES);

const MOVE_SECONDARY = z.union([
  z.strictObject({ chance: z.number(), boosts: BOOSTS }),
  z.strictObject({ chance: z.number(), self: BOOSTS }),
  z.strictObject({ chance: z.number(), status: MAJOR_STATUS }),
  z.strictObject({ chance: z.number(), flinch: z.literal(true) }),
  z.strictObject({ chance: z.number(), confuse: z.literal(true) }),
]);

export type MoveSecondary = z.infer<typeof MOVE_SECONDARY>;

const MOVE_BASICS = {
  name: z.string(),
  desc: z.string(),
  type: z.string().nullable(),
  power: z.number(),
  accuracy: z.number().nullable(),
  pp: z.number(),
  priority: z.number(),
  target: z.string(),
  flags: z.array(z.string()),
  spread: z.boolean().optional(),
  volatile: z.string().optional(),
  selfSwitchKind: z.string().optional(),
  pseudoWeather: z.string().optional(),
  sleepUsable: z.boolean().optional(),
};

const ATTACK_ENTRY = z.strictObject({
  ...MOVE_BASICS,
  category: z.enum(['physical', 'special']),
  drain: z.number().optional(),
  secondary: z.array(MOVE_SECONDARY).optional(),
  crit: z.number().optional(),
  multihit: HIT_RANGE.optional(),
  self: BOOSTS.optional(),
  ignoresImmunity: z.boolean().optional(),
  recoil: z.number().optional(),
  fixedDamage: z.union([z.number(), z.string()]).optional(),
  selfDestruct: z.boolean().optional(),
  breaksProtect: z.boolean().optional(),
  ohko: z.boolean().optional(),
});

const STATUS_ENTRY = z.strictObject({
  ...MOVE_BASICS,
  category: z.literal('status'),
  boosts: BOOSTS.optional(),
  status: MAJOR_STATUS.optional(),
  heal: z.number().optional(),
  weather: z.enum(WEATHERS).optional(),
  terrain: z.string().optional(),
  sideCondition: z.string().optional(),
  stalling: z.boolean().optional(),
});

export type AttackEntry = z.infer<typeof ATTACK_ENTRY>;
export type StatusEntry = z.infer<typeof STATUS_ENTRY>;
export type MoveEntry = AttackEntry | StatusEntry;

type StatLine = [hp: number, attack: number, defense: number, spAttack: number, spDefense: number, speed: number];
const STAT_LINE = tupleOf<StatLine>(isNumber, isNumber, isNumber, isNumber, isNumber, isNumber);
const LEARNED_AT = tupleOf(isString, isNumber);

const RAW_SPECIES = z.strictObject({
  name: z.string(),
  types: z.array(z.string()),
  stats: STAT_LINE,
  abilities: z.array(z.string()),
  hiddenAbility: z.string().nullable(),
  learnset: z.array(LEARNED_AT),
  teachable: z.partialRecord(z.string(), z.array(z.string())),
  genderRate: z.number().optional(),
  weight: z.number().optional(),
  height: z.number().optional(),
  genus: z.string().nullable().optional(),
  dexEntry: z.string().nullable().optional(),
  stage: z.number(),
  chainLen: z.number(),
  evolvesFrom: z.number().optional(),
  evolvesAt: z.number().optional(),
  dex: z.number().optional(),
  form: z.string().optional(),
  sprite: z.string().optional(),
});

type RawSpecies = z.infer<typeof RAW_SPECIES>;

const POKEAPI_FILE_SCHEMA = z.object({
  species: z.record(z.string(), RAW_SPECIES),
  forms: z.record(z.string(), z.strictObject({ types: z.array(z.string()), stats: STAT_LINE, sprite: z.string() })).optional(),
});

const COSMETIC_FORM = z.strictObject({ id: z.number(), form: z.string(), label: z.string(), types: z.array(z.string()).optional() });
const COSMETIC_FORMS_SCHEMA = z.record(z.string(), z.strictObject({ regular: z.string(), forms: z.record(z.string(), COSMETIC_FORM) }));

const AIRBORNE_FILE_SCHEMA = z.object({ coversUpTo: z.number(), airborne: z.array(z.number()) });

const MOVEDEX_SCHEMA = z.record(z.string(), z.discriminatedUnion('category', [ATTACK_ENTRY, STATUS_ENTRY]));

export interface BaseStats {
  hp: number;
  attack: number;
  defense: number;
  spAttack: number;
  spDefense: number;
  speed: number;
}

export interface SpeciesData extends RawSpecies {
  base: BaseStats;
}

export interface FormData {
  types: string[];
  base: RawSpecies['stats'];
  sprite: string;
}

export interface SpeciesView {
  id: number;
  name: string;
  sprite: string;
  types: string[];
  stats: Stats;
  floats: boolean;
}

export type MoveOrigin = { origin: 'level'; level: number } | { origin: 'machine' | 'tutor' | 'egg' | 'other'; level: null };

export interface AbilityOption {
  key: string;
  hidden: boolean;
}

const POKEAPI_FILE = POKEAPI_FILE_SCHEMA.parse(readCatalog('pokeapi.json'));
const COSMETIC_FORMS = COSMETIC_FORMS_SCHEMA.parse(readCatalog('cosmetic-forms.json'));
const EVOLVED_FORMS: Record<number, Record<string, string>> = { 745: { 'own-tempo': 'dusk' } };
const POKEAPI: Record<string, RawSpecies> = { ...POKEAPI_FILE.species, ...cosmeticSpecies(POKEAPI_FILE.species) };
const FORMS = POKEAPI_FILE.forms ?? {};
const AIRBORNE = AIRBORNE_FILE_SCHEMA.parse(readCatalog('airborne.json'));
const AIRBORNE_IDS = new Set(AIRBORNE.airborne);

function cosmeticSpecies(species: Record<string, RawSpecies>): Record<string, RawSpecies> {
  const looks = Object.entries(COSMETIC_FORMS).flatMap(([dex, { forms }]) => Object.entries(forms).map(([sprite, look]) => ({ ...look, sprite, dex: Number(dex) })));
  return Object.fromEntries(looks.map(({ id, form, label, types, sprite, dex }) => {
    const regular = species[dex];
    const evolvesFrom = looks.find((before) => before.dex === regular.evolvesFrom && before.form === form)?.id ?? regular.evolvesFrom;
    const name = label.startsWith(regular.name) ? label : `${regular.name} ${label}`;
    return [id, { ...regular, name, types: types ?? regular.types, dex, form, sprite, ...(evolvesFrom ? { evolvesFrom } : {}) }];
  }));
}

export interface CosmeticLook {
  label: string;
  sprite: string;
  types: string[];
  withoutShiny?: boolean;
}

const WITHOUT_SHINY = new Set(['pikachu-rock-star', 'pikachu-belle', 'pikachu-pop-star', 'pikachu-phd', 'pikachu-libre', 'pikachu-cosplay']);

export const hasShiny = (id: number): boolean => !WITHOUT_SHINY.has(spriteOf(id));

export function cosmeticLooks(dex: number): CosmeticLook[] {
  const cosmetic = COSMETIC_FORMS[dex];
  if (!cosmetic) return [];
  const { types } = POKEAPI[dex];
  return [{ label: cosmetic.regular, sprite: String(dex), types }, ...Object.entries(cosmetic.forms).map(([sprite, look]) => ({ label: look.label, sprite, types: look.types ?? types, ...(WITHOUT_SHINY.has(sprite) ? { withoutShiny: true } : {}) }))];
}

export const isCosmetic = (id: number): boolean => POKEAPI_FILE.species[id] === undefined && POKEAPI[id] !== undefined;

export function floats(id: number): boolean {
  if (isCosmetic(id)) return floats(dexNumber(id));
  if (id <= AIRBORNE.coversUpTo) return AIRBORNE_IDS.has(id);
  const species = POKEAPI[id];
  if (!species) return false;
  return species.types.includes('flying') || [...species.abilities, species.hiddenAbility].includes('levitate');
}

export function speciesData(id: number): SpeciesData | null {
  const species = POKEAPI[id];
  if (!species) return null;
  const [hp, attack, defense, spAttack, spDefense, speed] = species.stats;
  return { ...species, base: { hp, attack, defense, spAttack, spDefense, speed } };
}

export const SPECIES_IDS: readonly number[] = Object.keys(POKEAPI_FILE.species).map(Number);

export const dexNumber = (id: number): number => POKEAPI[id]?.dex ?? id;

export const spriteOf = (id: number): string => POKEAPI[id]?.sprite ?? String(id);

const SPECIES_BY_FORM = new Map(Object.entries(POKEAPI).map(([id, data]) => [`${data.dex}:${data.form}`, Number(id)]));

const ROTOM = 479;
const ARCEUS = 493;
const GENESECT = 649;
const ORICORIO = 741;
const SILVALLY = 773;
const OGERPON = 1017;
const TYPE_CHANGERS = new Set([ROTOM, ARCEUS, GENESECT, ORICORIO, SILVALLY, OGERPON]);

export function swappableForms(id: number): number[] {
  const dex = dexNumber(id);
  if (!TYPE_CHANGERS.has(dex)) return [];
  return Object.keys(POKEAPI).map(Number).filter((form) => dexNumber(form) === dex);
}

const REGIONS = ['alola', 'galar', 'hisui', 'paldea'] as const;

function regionOf(id: number): string | undefined {
  const form = POKEAPI[id]?.form;
  return isCosmetic(id) ? undefined : REGIONS.find((region) => form === region || form?.startsWith(`${region}-`));
}

const FIRST_OF_REGION = new Map<string, number>();
for (const id of Object.keys(POKEAPI).map(Number)) {
  const region = regionOf(id);
  const key = `${dexNumber(id)}:${region}`;
  if (region && !FIRST_OF_REGION.has(key)) FIRST_OF_REGION.set(key, id);
}

export const distinctSpecies = (id: number): number => FIRST_OF_REGION.get(`${dexNumber(id)}:${regionOf(id)}`) ?? dexNumber(id);

export const ofRegularLine = (id: number): boolean => lineage(id).every((member) => dexNumber(member) === member);

export const speciesInForm = (dex: number, form: string | null | undefined): number => (form ? SPECIES_BY_FORM.get(`${dex}:${EVOLVED_FORMS[dex]?.[form] ?? form}`) : undefined) ?? dex;

export const speciesOfGender = (id: number, gender: Gender | null | undefined): number => (gender === 'female' ? speciesInForm(id, 'female') : id);

const SPECIES_BY_NAME = new Map(Object.entries(POKEAPI).map(([id, data]) => [data.name, Number(id)]));

export const speciesIdByName = (name: string): number | null => SPECIES_BY_NAME.get(name) ?? null;

export function formData(name: string): FormData | null {
  const form = FORMS[name];
  return form ? { types: form.types, base: form.stats, sprite: form.sprite } : null;
}

const between = (random: Random, lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));

const MOVEDEX: Record<string, MoveEntry> = MOVEDEX_SCHEMA.parse(readCatalog('movedex.json'));

export const ALL_MOVE_IDS: readonly string[] = Object.keys(MOVEDEX);
export const moveEntry = (id: string): MoveEntry | null => MOVEDEX[id] ?? null;

export const MOVE_REACHES = [
  'normal', 'any', 'adjacentFoe', 'adjacentAlly', 'adjacentAllyOrSelf', 'allAdjacentFoes', 'allAdjacent',
  'allies', 'allySide', 'allyTeam', 'foeSide', 'all', 'self', 'randomNormal', 'scripted',
] as const;
export type MoveReach = (typeof MOVE_REACHES)[number];

const MOVE_REACH_SCHEMA = z.record(z.string(), z.enum(MOVE_REACHES));
const MOVE_REACH_BY_ID: Record<string, MoveReach> = { struggle: 'randomNormal', ...MOVE_REACH_SCHEMA.parse(readCatalog('move-reach.json')) };

export const moveReach = (id: string): MoveReach | null => MOVE_REACH_BY_ID[id] ?? null;

export function lineage(id: number): number[] {
  const chain: number[] = [];
  for (let cur: number | undefined = id; cur && POKEAPI[cur] && !chain.includes(cur); cur = POKEAPI[cur].evolvesFrom) chain.push(cur);
  return chain;
}

const CHILDREN = new Map<number, number[]>();
for (const [id, species] of Object.entries(POKEAPI))
  if (species.evolvesFrom) CHILDREN.set(species.evolvesFrom, [...childrenOf(species.evolvesFrom), Number(id)]);

function childrenOf(id: number): number[] {
  return CHILDREN.get(id) ?? [];
}

export function family(id: number): { id: number; stage: number }[] {
  const root = lineage(id).at(-1) ?? id;
  const out: { id: number; stage: number }[] = [];
  const visit = (cur: number, stage: number) => {
    out.push({ id: cur, stage });
    for (const next of childrenOf(cur)) visit(next, stage + 1);
  };
  visit(root, 0);
  return out;
}

export function finalForms(id: number): number[] {
  const finals: number[] = [];
  const visit = (cur: number) => {
    const next = childrenOf(cur);
    if (!next.length) finals.push(cur);
    next.forEach(visit);
  };
  visit(id);
  return finals;
}

export function evolutionsOf(id: number): number[] {
  const { dex, form } = POKEAPI[id] ?? {};
  return dex && form ? [...childrenOf(id), ...childrenOf(dex).filter((evolution) => POKEAPI[evolution].form === form)] : childrenOf(id);
}

export function lineageLearnset(id: number): Map<string, { level: number; from: number }> {
  const best = new Map<string, { level: number; from: number }>();
  for (const speciesId of lineage(id)) {
    for (const [move, level] of POKEAPI[speciesId].learnset) {
      const known = best.get(move);
      if (!known) best.set(move, { level, from: speciesId });
      else known.level = Math.min(known.level, level);
    }
  }
  return best;
}

const TEACH_ORIGINS = ['machine', 'tutor', 'egg', 'other'] as const;

export type EntryLike = Pick<RosterEntry, 'finalID'> & Partial<RosterEntry>;

export function moveOrigins(entry: EntryLike): Map<string, MoveOrigin> {
  const out = new Map<string, MoveOrigin>();
  const byLevel = [...lineageLearnset(entry.finalID)].sort((a, b) => a[1].level - b[1].level || a[0].localeCompare(b[0]));
  for (const [id, learned] of byLevel) out.set(id, { origin: 'level', level: learned.level });
  const line = lineage(entry.finalID);
  for (const origin of TEACH_ORIGINS) {
    const ids = new Set(line.flatMap((speciesId) => POKEAPI[speciesId].teachable[origin] ?? []));
    for (const id of [...ids].sort()) if (!out.has(id)) out.set(id, { origin, level: null });
  }
  entry.learned?.forEach((id) => {
    if (!out.has(id)) out.set(id, { origin: 'other', level: null });
  });
  for (const id of out.keys()) if (!MOVEDEX[id]) out.delete(id);
  return out;
}

export function learnedMoves(entry: EntryLike): string[] {
  return [...moveOrigins(entry).keys()];
}

export const usableAbility = (key: string): boolean => knownAbility(key) && !INERT[key];

export function abilityOptions(entry: EntryLike): AbilityOption[] {
  const data = speciesData(entry.finalID);
  if (!data) return [];
  return [...data.abilities.map((key) => ({ key, hidden: false })), ...(data.hiddenAbility ? [{ key: data.hiddenAbility, hidden: true }] : [])];
}

const NATURES: Record<string, [StatKey, StatKey]> = {
  lonely: ['atk', 'def'], brave: ['atk', 'spd'], adamant: ['atk', 'satk'], naughty: ['atk', 'sdef'],
  bold: ['def', 'atk'], relaxed: ['def', 'spd'], impish: ['def', 'satk'], lax: ['def', 'sdef'],
  timid: ['spd', 'atk'], hasty: ['spd', 'def'], jolly: ['spd', 'satk'], naive: ['spd', 'sdef'],
  modest: ['satk', 'atk'], mild: ['satk', 'def'], quiet: ['satk', 'spd'], rash: ['satk', 'sdef'],
  calm: ['sdef', 'atk'], gentle: ['sdef', 'def'], sassy: ['sdef', 'spd'], careful: ['sdef', 'satk'],
};
export const NATURE_KEYS = ['hardy', 'lonely', 'brave', 'adamant', 'naughty', 'bold', 'docile', 'relaxed', 'impish', 'lax', 'timid', 'hasty', 'serious', 'jolly', 'naive', 'modest', 'mild', 'quiet', 'bashful', 'rash', 'calm', 'gentle', 'sassy', 'careful', 'quirky'] as const;
export const NATURE_NAMES = new Set<string>(NATURE_KEYS);
const NATURE_LABELS: Record<string, string> = {
  hardy: 'Fuerte', lonely: 'Huraña', brave: 'Audaz', adamant: 'Firme', naughty: 'Pícara', bold: 'Osada', docile: 'Dócil', relaxed: 'Plácida',
  impish: 'Agitada', lax: 'Floja', timid: 'Miedosa', hasty: 'Activa', serious: 'Seria', jolly: 'Alegre', naive: 'Ingenua', modest: 'Modesta',
  mild: 'Afable', quiet: 'Mansa', bashful: 'Tímida', rash: 'Alocada', calm: 'Serena', gentle: 'Amable', sassy: 'Grosera', careful: 'Cauta', quirky: 'Rara',
};

export interface NatureInfo {
  key: string;
  name: string;
  up: StatKey | null;
  down: StatKey | null;
}

export const natureInfo = (key: string): NatureInfo => ({ key, name: NATURE_LABELS[key] ?? key, up: NATURES[key]?.[0] ?? null, down: NATURES[key]?.[1] ?? null });

export function natureFor(entry: Pick<RosterEntry, 'nature' | 'natureChoice'>): string | null {
  if (entry.natureChoice && NATURE_NAMES.has(entry.natureChoice)) return entry.natureChoice;
  return entry.nature ?? null;
}

const RARITY_BASE: Record<string, number> = { common: 55, uncommon: 65, rare: 75, legendary: 90 };

export function species(entry: EntryLike): SpeciesView {
  const { finalID, rarity } = entry;
  const data = speciesData(finalID);
  const random = rng(`sp:${finalID}`);
  const types = data ? data.types : ['normal'];

  let stats: Stats;
  if (data) {
    const base = data.base;
    stats = { hp: base.hp, atk: base.attack, def: base.defense, satk: base.spAttack, sdef: base.spDefense, spd: base.speed };
  } else {
    const base = RARITY_BASE[rarity as string] ?? RARITY_BASE.common;
    stats = {
      hp: base + between(random, -14, 14),
      atk: base + between(random, -16, 16),
      def: base + between(random, -16, 16),
      satk: base + between(random, -16, 16),
      sdef: base + between(random, -16, 16),
      spd: base + between(random, -18, 18),
    };
  }
  return { id: finalID, name: data ? data.name : `#${finalID}`, sprite: spriteOf(finalID), types, stats, floats: floats(finalID) };
}

function savedAbility(entry: EntryLike, data: SpeciesData): string {
  const regular = data.abilities;
  const all = data.hiddenAbility ? [...regular, data.hiddenAbility] : regular;
  if (entry.abilityChoice && all.includes(entry.abilityChoice) && knownAbility(entry.abilityChoice)) return entry.abilityChoice;
  if (entry.ability && all.includes(entry.ability) && knownAbility(entry.ability)) return entry.ability;
  if (entry.abilitySlot === 3 && data.hiddenAbility) return data.hiddenAbility;
  if (entry.abilitySlot === 1 || entry.abilitySlot === 2) return regular[entry.abilitySlot - 1] ?? regular[0];
  return regular[fnv1a(`ab:${entry.id ?? entry.finalID}`) % regular.length];
}

export function abilityFor(entry: EntryLike): string | null {
  const data = speciesData(entry.finalID);
  if (!data?.abilities.length) return null;
  const saved = savedAbility(entry, data);
  if (usableAbility(saved)) return saved;
  const others = abilityOptions(entry).map((a) => a.key).filter(usableAbility);
  if (!others.length) return null;
  return others[Math.floor(rng(`ab:${entry.id ?? entry.finalID}:${saved}`)() * others.length)];
}

export function genderFor(entry: EntryLike): Gender | null {
  const rate = speciesData(entry.finalID)?.genderRate;
  if (rate == null) return entry.gender ?? null;
  if (rate === -1) return null;
  if (rate === 0) return 'male';
  if (rate === 8) return 'female';
  if (speciesOfGender(entry.finalID, 'female') !== entry.finalID) return 'male';
  if (entry.gender === 'male' || entry.gender === 'female') return entry.gender;
  return fnv1a(`gender:${entry.id ?? entry.finalID}`) % 8 < rate ? 'female' : 'male';
}

type IvsLike = Pick<Ivs, 'hp' | 'atk' | 'def' | 'spd'> & Partial<Pick<Ivs, 'satk' | 'sdef'>>;

export function statsFor(bases: readonly number[], iv: IvsLike, level: number, nature: string | null = null, evs: Partial<Ivs> = {}): Stats {
  const { up, down } = natureInfo(nature as string);
  const ivOf: Record<StatKey, number> = { hp: iv.hp, atk: iv.atk, def: iv.def, satk: iv.satk ?? iv.atk, sdef: iv.sdef ?? iv.def, spd: iv.spd };
  const stat = (key: StatKey, index: number) => statValue(key, bases[index], ivOf[key], evs[key] ?? 0, level, key === up ? 1.1 : key === down ? 0.9 : 1);
  return { hp: stat('hp', 0), atk: stat('atk', 1), def: stat('def', 2), satk: stat('satk', 3), sdef: stat('sdef', 4), spd: stat('spd', 5) };
}

export const PERFECT_IVS: Ivs = { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 };

