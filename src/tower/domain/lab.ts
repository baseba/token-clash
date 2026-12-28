import { NATURE_KEYS, speciesData } from '../../catalog/domain/creatures.js';
import { fnv1a, shuffled, type Random } from '../../shared/domain/random.js';
import { fullyEvolved } from '../../catalog/domain/variant.js';
import { drawEntries } from '../../combat/domain/random-party.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { LAB_OFFERS, PROFESSOR } from '../../catalog/domain/tower-cast.js';
import { baseStatTotal, evolutionPath, formAtLevel, lineOf, movesAtLevel } from './growth.js';

export interface OfferGuide {
  key: string;
  title: string;
  line: string;
}

export interface Offer {
  id: string;
  guide: OfferGuide;
  entry: RosterEntry;
  speciesId: number;
  level: number;
}

const LEGENDARY_TOTAL = 580;
const RECRUIT_OFFERS = 3;

function wholeLines(roster: readonly RosterEntry[]): RosterEntry[] {
  const earlierStages = new Set(roster.flatMap((entry) => evolutionPath(entry.finalID).slice(0, -1)));
  return roster.filter((entry) => !earlierStages.has(entry.finalID)).map(fullyEvolved);
}

export function collectionLines(roster: readonly RosterEntry[], random: Random): RosterEntry[] {
  const byLine = new Map<number, RosterEntry>();
  for (const entry of drawEntries(wholeLines(roster), random)) if (speciesData(entry.finalID) && !byLine.has(lineOf(entry.finalID))) byLine.set(lineOf(entry.finalID), entry);
  return [...byLine.values()];
}

const fits = (entry: RosterEntry, type: string): boolean => evolutionPath(entry.finalID).some((id) => speciesData(id)?.types.includes(type));


export const natureOf = (entry: RosterEntry): string => entry.natureChoice ?? entry.nature ?? NATURE_KEYS[fnv1a(`nature:${entry.id}`) % NATURE_KEYS.length];

const offerOf = (guide: OfferGuide, entry: RosterEntry, level: number): Offer => ({
  id: `${guide.key}:${entry.id}`,
  guide,
  entry,
  speciesId: formAtLevel(entry.finalID, level),
  level,
});

export const offerMoves = (offer: Offer): string[] => movesAtLevel(offer.speciesId, offer.level, offer.entry.moveset);

const isLegendary = (entry: RosterEntry): boolean => baseStatTotal(entry.finalID) >= LEGENDARY_TOTAL;
const STRENGTH_TIERS = 3;

export function labOffers(roster: readonly RosterEntry[], level: number, random: Random): Offer[] {
  const lines = collectionLines(roster, random).sort((a, b) => baseStatTotal(a.finalID) - baseStatTotal(b.finalID));
  const guide: OfferGuide = { key: PROFESSOR.key, title: PROFESSOR.name, line: '' };
  if (lines.length <= LAB_OFFERS) return lines.map((entry) => offerOf(guide, entry, level));
  const size = Math.ceil(lines.length / STRENGTH_TIERS);
  const tiers = Array.from({ length: STRENGTH_TIERS }, (_, tier) => shuffled(lines.slice(tier * size, (tier + 1) * size), random));
  const picked: RosterEntry[] = [];
  let legendaryTaken = false;
  for (let round = 0; round < size; round++) {
    for (const tier of tiers) {
      const entry = tier.find((candidate) => !picked.includes(candidate) && !(legendaryTaken && isLegendary(candidate)));
      if (!entry || picked.length >= LAB_OFFERS) continue;
      legendaryTaken ||= isLegendary(entry);
      picked.push(entry);
    }
  }
  return picked.map((entry) => offerOf(guide, entry, level));
}

export function recruitOffers(roster: readonly RosterEntry[], partyLines: readonly number[], guide: OfferGuide & { type: string | null }, level: number, random: Random): Offer[] {
  const lines = collectionLines(roster, random).filter((entry) => !partyLines.includes(lineOf(entry.finalID)));
  const { type } = guide;
  const themed = type ? lines.filter((entry) => fits(entry, type)) : [];
  const picked = [...shuffled(themed, random), ...shuffled(lines.filter((entry) => !themed.includes(entry)), random)].slice(0, RECRUIT_OFFERS);
  return picked.map((entry) => offerOf({ key: guide.key, title: guide.title, line: guide.line }, entry, level));
}
