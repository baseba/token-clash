import { abilityOptions, distinctSpecies, usableAbility, NATURE_KEYS } from '../../catalog/domain/creatures.js';
import { shuffled, type Random } from '../../shared/domain/random.js';
import { selectableMoves, usableMovepool, MOVES_PER_FIGHTER } from './fighter.js';
import { moveData } from './moves.js';
import { MOVE_RULES } from './rules/move-rules.js';
import type { Ivs, RosterEntry } from '../../catalog/domain/roster-entry.js';
import { MAX_EV, MAX_EV_TOTAL, STAT_KEYS } from '../../../shared/stat-formula.js';
import { conflict, invalid } from '../../shared/domain/errors.js';
import { PARTY_SIZE, type PreviewState } from './team-preview.js';

export const GUARANTEED_ATTACKS = 2;
const EV_STEP = 4;

const SITUATIONAL_ATTACKS = new Set([
  'dream-eater', 'snore', 'sucker-punch', 'thunderclap', 'focus-punch', 'shell-trap', 'last-resort', 'steel-roller', 'upper-hand', 'poltergeist',
  'synchronoise', 'spit-up', 'endeavor', 'counter', 'mirror-coat', 'metal-burst', 'comeuppance', 'bide',
]);

export function alwaysDamages(id: string): boolean {
  const move = moveData(id);
  if (!move || !move.supported) return false;
  if (SITUATIONAL_ATTACKS.has(id) || move.firstTurnOnly || move.losesType || move.selfCost) return false;
  const rule = MOVE_RULES[id];
  return move.power > 0 || move.fixedDamage !== undefined || !!rule?.damage || !!rule?.power;
}

export type SlotCount = 1 | 2;

export function randomMoveset(entry: RosterEntry, random: Random = Math.random, slots: SlotCount = 1): string[] {
  const pool = shuffled(slots === 2 ? selectableMoves(entry) : usableMovepool(entry), random);
  const sure = pool.filter(alwaysDamages).slice(0, GUARANTEED_ATTACKS);
  const rest = pool.filter((id) => !sure.includes(id)).slice(0, MOVES_PER_FIGHTER - sure.length);
  return shuffled([...sure, ...rest], random);
}

export function randomAbility(entry: RosterEntry, random: Random = Math.random): string | null {
  const options = abilityOptions(entry).filter((a) => usableAbility(a.key));
  return options.length ? options[Math.floor(random() * options.length)].key : null;
}

export function randomEvs(random: Random = Math.random): Ivs {
  const evs: Ivs = { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 };
  const keys = STAT_KEYS as (keyof Ivs)[];
  let left = MAX_EV_TOTAL;
  while (left > 0) {
    const step = Math.min(EV_STEP, left);
    const open = keys.filter((key) => evs[key] + step <= MAX_EV);
    const key = open[Math.floor(random() * open.length)];
    evs[key] += step;
    left -= step;
  }
  return evs;
}

export const randomNature = (random: Random = Math.random): string => NATURE_KEYS[Math.floor(random() * NATURE_KEYS.length)];

export function randomize(entry: RosterEntry, random: Random = Math.random, slots: SlotCount = 1): RosterEntry {
  return {
    ...entry,
    moveset: randomMoveset(entry, random, slots),
    abilityChoice: randomAbility(entry, random) ?? undefined,
    natureChoice: randomNature(random),
    evs: randomEvs(random),
  };
}

export function variantsBySpecies<T>(candidates: readonly T[], speciesOf: (candidate: T) => number): Map<number, T[]> {
  const variants = new Map<number, T[]>();
  for (const candidate of candidates) {
    const species = distinctSpecies(speciesOf(candidate));
    variants.set(species, [...(variants.get(species) ?? []), candidate]);
  }
  return variants;
}

export function drawSpecies<T>(candidates: readonly T[], speciesOf: (candidate: T) => number, random: Random): T[] {
  return shuffled([...variantsBySpecies(candidates, speciesOf).values()], random).map((unlocked) => unlocked[Math.floor(random() * unlocked.length)]);
}

const speciesOfEntry = (entry: RosterEntry): number => entry.finalID;

export const drawEntries = (roster: readonly RosterEntry[], random: Random): RosterEntry[] => drawSpecies(roster, speciesOfEntry, random);

export function randomParty(roster: RosterEntry[], random: Random = Math.random, slots: SlotCount = 1): RosterEntry[] {
  return drawEntries(roster, random)
    .slice(0, PARTY_SIZE)
    .map((e) => randomize(e, random, slots));
}

export function reroll(preview: PreviewState, sideIndex: number, index: number, candidates: RosterEntry[], random: Random = Math.random): void {
  const side = preview.sides[sideIndex];
  if (preview.mode !== 'random') throw conflict('Solo se puede cambiar un Pokémon en las batallas aleatorias.');
  if (side.rerolled !== undefined) throw conflict('Ya usaste tu cambio de dados.');
  if (side.picks) throw conflict('Ya elegiste tu equipo.');
  if (!Number.isInteger(index) || index < 0 || index >= side.entries.length) throw invalid('Ese Pokémon no está en tu equipo.');
  const taken = new Set(side.entries.map((entry) => distinctSpecies(entry.finalID)));
  const [fresh] = drawEntries(candidates.filter((entry) => !taken.has(distinctSpecies(entry.finalID))), random);
  side.entries = side.entries.map((entry, i) => (i === index ? randomize(fresh ?? entry, random, preview.slots) : entry));
  side.draft = side.draft?.filter((i) => i !== index);
  side.rerolled = index;
}
