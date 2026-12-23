import { finalForms, genderFor, lineage, NATURE_NAMES, ofRegularLine, speciesData, speciesInForm, speciesOfGender, type SpeciesData } from '../../catalog/domain/creatures.js';
import { standsAlone } from '../../catalog/domain/pokedex.js';
import { fnv1a } from '../../shared/domain/random.js';
import { uniqueSpecies, variantKey } from '../../catalog/domain/variant.js';
import type { Gender, Ivs, Rarity, RosterEntry } from '../../catalog/domain/roster-entry.js';
import { toDuplicate, type Duplicate } from './recycling.js';
import { invalid } from '../../shared/domain/errors.js';

const RARITIES = new Set(['common', 'uncommon', 'rare', 'legendary']);
const UUID = /^[0-9a-fA-F-]{8,40}$/;
const MAX_DUPLICATES = 1000;
const ABILITY_KEY = /^[a-z0-9-]{1,40}$/;
const MOVE_KEY = /^[a-z0-9-]{1,40}$/;
const FORM_KEY = /^[a-z0-9-]{1,40}$/;
const HIGHEST_DEX = 5000;
const MAX_LEARNED = 120;
const GRADUATED_LEVEL = 100;

export interface ParsedSave {
  roster: RosterEntry[];
  duplicates: Duplicate[];
  totalTokens: number;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => !!value && typeof value === 'object';
const abilitySlotOf = (value: unknown): 1 | 2 | 3 | null => (value === 1 || value === 2 || value === 3 ? value : null);
const genderOf = (value: unknown): Gender | null => (value === 'male' || value === 'female' ? value : null);
const natureOf = (value: unknown): string | null => (typeof value === 'string' && NATURE_NAMES.has(value) ? value : null);

const formOf = (value: unknown): string | null => (typeof value === 'string' && FORM_KEY.test(value) ? value : null);
const inForm = (id: unknown, form: string | null): unknown => (Number.isInteger(id) ? speciesInForm(id as number, form) : id);
const chainInForm = (chain: unknown, form: string | null): unknown => (Array.isArray(chain) ? chain.map((id) => inForm(id, form)) : chain);

const int = (value: unknown, lo: number, hi: number, fallback: number) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(number)));
};

function ivsFrom(profile: Json | null, seedKey: string): Ivs {
  const iv = profile && isObject(profile.ivs) ? profile.ivs : null;
  const fb = 8 + (fnv1a(seedKey) % 16);
  if (!iv) return { hp: fb, atk: fb, def: fb, satk: fb, sdef: fb, spd: fb };
  const ivFor = (key: string) => int(iv[key], 0, 31, fb);
  return {
    hp: ivFor('hp'),
    atk: ivFor('attack'),
    def: ivFor('defense'),
    satk: ivFor('specialAttack'),
    sdef: ivFor('specialDefense'),
    spd: ivFor('speed'),
  };
}

function chainInfo(chain: unknown, finalID: number, stageHint?: number): { stage?: number; chainLen?: number } {
  if (!Array.isArray(chain) || chain.length > 10 || !chain.every(Number.isInteger)) return {};
  const stage = Number.isInteger(stageHint) ? (stageHint as number) : chain.indexOf(finalID);
  if (stage < 0) return {};
  return { stage, chainLen: chain.length };
}

function currentMovesOf(profile: Json | null): string[] {
  const list = Array.isArray(profile?.currentMoves) ? profile.currentMoves.filter((n): n is string => typeof n === 'string' && MOVE_KEY.test(n)) : [];
  return [...new Set(list)].slice(0, 4);
}

interface EntryHints {
  finalID: unknown;
  baseID: unknown;
  defaultLevel: number;
  fallbackId: string;
  chain: unknown;
  stageHint?: number;
}

const readableId = (id: unknown): id is number => Number.isInteger(id) && (id as number) >= 1 && ((id as number) <= HIGHEST_DEX || !!speciesData(id as number)?.dex);

function entryFrom(raw: Json, { finalID, baseID, defaultLevel, fallbackId, chain, stageHint }: EntryHints): RosterEntry | null {
  if (!readableId(finalID)) return null;
  const profile = isObject(raw.profile) ? raw.profile : null;
  const gender = genderOf(profile?.gender);
  const species = speciesOfGender(finalID, gender);
  const base = speciesOfGender(readableId(baseID) ? baseID : finalID, gender);
  const givenId = typeof raw.id === 'string' ? raw.id : profile?.instanceID;
  const id = typeof givenId === 'string' && UUID.test(givenId) ? givenId : fallbackId;
  const moves = Array.isArray(profile?.moves) ? profile.moves.map((m: unknown) => (isObject(m) ? m.name : undefined)) : [];
  const current = currentMovesOf(profile);
  return {
    id: id.toLowerCase(),
    finalID: species,
    baseID: base,
    rarity: RARITIES.has(raw.rarity as string) ? (raw.rarity as Rarity) : 'common',
    shiny: raw.isShiny === true,
    level: int(profile?.level, 1, 100, defaultLevel),
    ivs: ivsFrom(profile, id),
    ability: typeof profile?.abilityName === 'string' && ABILITY_KEY.test(profile.abilityName) ? profile.abilityName : null,
    abilitySlot: abilitySlotOf(profile?.abilitySlot),
    gender,
    nature: natureOf(raw.nature) ?? natureOf(profile?.nature),
    learned: [...new Set([...moves, ...current])].filter((n): n is string => typeof n === 'string' && MOVE_KEY.test(n)).slice(0, MAX_LEARNED),
    ...(current.length ? { moveset: current } : {}),
    ...chainInfo(chain, finalID, stageHint),
  };
}

export function evolvedGraduate(entry: RosterEntry, chain: unknown): RosterEntry {
  const endOfSavedChain = Array.isArray(chain) && chain[chain.length - 1] === entry.finalID;
  if (entry.level !== GRADUATED_LEVEL || !endOfSavedChain) return entry;
  const evolved = finalForms(entry.finalID).filter((id) => id !== entry.finalID && ofRegularLine(id) === ofRegularLine(entry.finalID));
  const later = uniqueSpecies(evolved.map((finalID) => ({ finalID })));
  if (!later.length) return entry;
  const finalID = speciesOfGender(later[fnv1a(entry.id) % later.length].finalID, entry.gender);
  const species = speciesData(finalID);
  return { ...entry, finalID, stage: species?.stage, chainLen: species?.chainLen };
}

export function stagesThatStandAlone(entry: RosterEntry): RosterEntry[] {
  const { moveset, active, ...individual } = entry;
  return lineage(entry.finalID).slice(1).filter(standsAlone).map((finalID) => {
    const { stage, chainLen } = speciesData(finalID) as SpeciesData;
    return { ...individual, id: `${entry.id}-${finalID}`, finalID, gender: genderFor(entry), ability: null, learned: [], stage, chainLen };
  });
}

export interface CaughtCandidate {
  entry: RosterEntry;
  caught: number;
}

export function firstOfEachSpecies(candidates: CaughtCandidate[]): RosterEntry[] {
  const first = new Map<string, CaughtCandidate>();
  for (const candidate of candidates) {
    const key = variantKey(candidate.entry);
    const prev = first.get(key);
    if (!prev || candidate.caught < prev.caught) first.set(key, candidate);
  }
  return [...first.values()]
    .sort((x, y) => x.entry.finalID - y.entry.finalID || Number(!!x.entry.shiny) - Number(!!y.entry.shiny))
    .map((c) => c.entry);
}

export function carryChosen(chosen: string[], before: RosterEntry[], after: RosterEntry[]): string[] {
  const kept = new Map(after.map((e) => [e.id, e]));
  const keptByVariant = new Map<string | undefined, RosterEntry>(after.map((e) => [variantKey(e), e]));
  const variantOf = new Map(before.map((e) => [e.id, variantKey(e)]));
  const carried = chosen.map((id) => kept.get(id) ?? keptByVariant.get(variantOf.get(id))).filter((e): e is RosterEntry => !!e);
  return uniqueSpecies(carried).map((e) => e.id);
}

export function parseSave(text: string): ParsedSave {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw invalid('El archivo no es JSON válido.');
  }
  if (!isObject(json)) throw invalid('El archivo no es un save de PokeTokenBar.');
  if ('format' in json && json.format !== 'poketokenbar.save') throw invalid('Formato de archivo desconocido.');
  const state = json.format === 'poketokenbar.save' ? json.state : json;
  if (!isObject(state) || (!Array.isArray(state.dex) && !state.active)) {
    throw invalid('No encontré tu colección. Exporta desde PokeTokenBar → Ajustes → Backup & Transfer.');
  }

  const candidates: CaughtCandidate[] = [];
  const seenIds = new Set<string>();
  const add = (entry: RosterEntry | null, caughtAt: unknown) => {
    if (!entry || seenIds.has(entry.id)) return;
    seenIds.add(entry.id);
    const time = Date.parse(caughtAt as string);
    candidates.push({ entry, caught: Number.isFinite(time) ? time : Infinity });
  };

  if (Array.isArray(state.dex)) state.dex.forEach((seen: unknown, i: number) => {
    if (!isObject(seen) || seen.releasedAt) return;
    const form = formOf(seen.form);
    const chain = chainInForm(seen.chainOrder, form);
    const entry = entryFrom(seen, {
      finalID: inForm(seen.finalID, form),
      baseID: inForm(seen.baseID, form),
      defaultLevel: 100,
      fallbackId: `dex-${i}-${seen.finalID}`,
      chain,
    });
    add(entry && evolvedGraduate(entry, chain), seen.caughtAt);
  });

  const active = state.active;
  if (isObject(active) && Array.isArray(active.pathIDs)) {
    const form = formOf(active.form);
    const stage = int(active.stageIndex, 0, active.pathIDs.length - 1, 0);
    const current = active.pathIDs[stage];
    const planned = Array.isArray(active.plannedPathIDs) && active.plannedPathIDs.length >= active.pathIDs.length
      ? active.plannedPathIDs
      : active.pathIDs;
    const entry = entryFrom(active, {
      finalID: inForm(current, form),
      baseID: inForm(active.baseID, form),
      defaultLevel: 30,
      fallbackId: `active-${active.baseID}`,
      chain: chainInForm(planned, form),
      stageHint: stage,
    });
    if (entry) {
      entry.active = true;
      add(entry, null);
    }
  }

  const caught = firstOfEachSpecies(candidates);
  const kept = new Set(caught.map((entry) => entry.id));
  const duplicates = candidates
    .filter(({ entry }) => !kept.has(entry.id) && !entry.active)
    .map(({ entry }) => toDuplicate(entry))
    .slice(0, MAX_DUPLICATES);

  if (caught.length === 0) throw invalid('Tu save no tiene Pokémon todavía (¿solo un huevo?). Vuelve cuando nazca el primero.');

  const roster = firstOfEachSpecies([
    ...caught.map((entry) => ({ entry, caught: -Infinity })),
    ...candidates.flatMap(({ entry, caught: at }) => stagesThatStandAlone(entry).map((stage) => ({ entry: stage, caught: at }))),
  ]);

  const used = Number(state.usedSinceInstall);
  return {
    roster,
    duplicates,
    totalTokens: Number.isFinite(used) ? Math.min(Math.max(used, 0), 1e15) : 0,
  };
}
