import type { Rarity, RosterEntry } from '../../catalog/domain/roster-entry.js';
import { dexNumber } from '../../catalog/domain/creatures.js';
import { fnv1a } from '../../shared/domain/random.js';

const ETERNATUS = 890;
const ETERNAMAX = 10190;
const ETERNAMAX_FORM = 'eternamax';

export const SUCCESSOR_LEGENDARIES: readonly number[] = [
  144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251, 377, 378, 379, 380, 381, 382, 383, 384, 385, 386,
  480, 481, 482, 483, 484, 485, 486, 487, 488, 491, 492, 493, 494, 638, 639, 640, 641, 642, 643, 644, 645, 646, 647, 648, 649,
  716, 717, 718, 719, 720, 721, 785, 786, 787, 788, 800, 801, 802, 807,
  888, 889, 893, 894, 895, 896, 897, 898, 905,
  1001, 1002, 1003, 1004, 1007, 1008, 1014, 1015, 1016, 1017, 1024, 1025,
];

interface Owned {
  id: string;
  finalID: number;
  rarity: Rarity;
}

export const isEternamax = ({ finalID }: { finalID: number }): boolean => finalID === ETERNAMAX;

export const savedAsEternamax = (dex: unknown, form: string | null): boolean => dex === ETERNATUS && form === ETERNAMAX_FORM;

export const asEternamax = (entry: RosterEntry): RosterEntry => ({ ...entry, finalID: ETERNAMAX, baseID: ETERNAMAX });

export function eternamaxSuccessor(owned: readonly Owned[]): number {
  const seed = owned.filter(isEternamax).map(({ id }) => id).sort()[0];
  const species = new Set(owned.map(({ finalID }) => dexNumber(finalID)));
  if (!species.has(ETERNATUS)) return ETERNATUS;
  const order = (legendary: number) => fnv1a(`${legendary}:${seed}`);
  return SUCCESSOR_LEGENDARIES.filter((legendary) => !species.has(legendary)).sort((a, b) => order(a) - order(b) || a - b)[0] ?? ETERNATUS;
}

export function succeeded(entry: RosterEntry, successor: number): RosterEntry {
  if (!isEternamax(entry)) return entry;
  const { ability, abilitySlot, abilityChoice, learned, moveset, gender, ...individual } = entry;
  const kept = successor === ETERNATUS ? entry : individual;
  return { ...kept, finalID: successor, baseID: successor };
}
