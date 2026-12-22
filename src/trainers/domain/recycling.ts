import type { Gender, Rarity, RosterEntry } from '../../catalog/domain/roster-entry.js';

export type Duplicate = Pick<RosterEntry, 'id' | 'finalID' | 'rarity' | 'shiny' | 'level' | 'gender'>;

export interface RecycledRecord {
  id: string;
  finalID: number;
  rarity: Rarity;
  shiny: boolean;
  gender?: Gender | null;
  tokens: number;
  at: number;
}

export const RECYCLE_TOKENS: Readonly<Record<Rarity, number>> = {
  common: 40_000_000,
  uncommon: 80_000_000,
  rare: 200_000_000,
  legendary: 600_000_000,
};

export const SHINY_RECYCLE_MULTIPLIER = 3;

export const recycleReward = (entry: Pick<Duplicate, 'rarity' | 'shiny'>): number => RECYCLE_TOKENS[entry.rarity] * (entry.shiny ? SHINY_RECYCLE_MULTIPLIER : 1);

export const toDuplicate = ({ id, finalID, rarity, shiny, level, gender }: RosterEntry): Duplicate => ({ id, finalID, rarity, shiny, level, gender });

export const recycledTokens = (records: readonly RecycledRecord[]): number => records.reduce((sum, record) => sum + record.tokens, 0);

export function withoutReturned(records: readonly RecycledRecord[], roster: readonly Pick<RosterEntry, 'id'>[]): RecycledRecord[] {
  const returned = new Set(roster.map((entry) => entry.id));
  return records.filter((record) => !returned.has(record.id));
}
