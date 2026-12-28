import { z } from 'zod';
import { fnv1a } from '../../shared/domain/random.js';
import { distinctSpecies, finalForms, genderFor, hasShiny, ofRegularLine, speciesData, speciesOfGender, spriteOf, type SpeciesData } from './creatures.js';
import { standsAlone } from './pokedex.js';
import { readCatalog } from './data-file.js';
import { firstBy, type RosterEntry } from './roster-entry.js';

const WITH_FEMALE_SPRITE = new Set(z.array(z.string()).parse(readCatalog('female-sprites.json')));

type Look = Pick<RosterEntry, 'id' | 'finalID' | 'shiny' | 'gender'>;

const looksFemale = (entry: Look): boolean => WITH_FEMALE_SPRITE.has(spriteOf(entry.finalID)) && genderFor(entry) === 'female';

export const variantKey = (entry: Look): string => `${entry.finalID}:${entry.shiny ? 'shiny' : 'plain'}${looksFemale(entry) ? ':female' : ''}`;

export const uniqueVariants = <T extends Look>(roster: T[]): T[] => firstBy<T>(roster, variantKey);

export const uniqueSpecies = <T extends Pick<RosterEntry, 'finalID'>>(roster: T[]): T[] => firstBy<T>(roster, (entry) => distinctSpecies(entry.finalID));

export function fullyEvolved(entry: RosterEntry): RosterEntry {
  const evolved = finalForms(entry.finalID).filter((id) => id !== entry.finalID && ofRegularLine(id) === ofRegularLine(entry.finalID));
  const later = uniqueSpecies(evolved.map((finalID) => ({ finalID })));
  if (!later.length) return entry;
  const finalID = speciesOfGender(later[fnv1a(entry.id) % later.length].finalID, entry.gender);
  const { stage, chainLen } = speciesData(finalID) as SpeciesData;
  return { ...entry, finalID, stage, chainLen };
}

export function collectible<T extends Pick<RosterEntry, 'finalID' | 'shiny'>>(roster: T[]): T[] {
  const shown = roster.filter((entry) => !entry.shiny || hasShiny(entry.finalID));
  const alone = shown.filter((entry) => standsAlone(entry.finalID));
  return [alone, shown].find((entries) => entries.length) ?? roster;
}
