import { expect, test } from 'vitest';
import { rosterMon } from '../home/home.setup.tsx';
import { addToParty, buildChanges, evLeftText, filteredCards, lookLabel, moveSlot, natureAt, natureLabel, partyOf, shownMoves, speciesCards, spread, swapNote, withEv } from './collection.ts';
import { MOVEPOOL, natureNamed, NATURES } from './collection.setup.tsx';

const PIKACHU = rosterMon('25', 'Pikachu', { speciesId: 25 });
const SHINY_PIKACHU = rosterMon('25s', 'Pikachu', { speciesId: 25, shiny: true });
const EEVEE = rosterMon('133', 'Eevee', { speciesId: 133 });
const ROSTER = [PIKACHU, SHINY_PIKACHU, EEVEE];

test('addToParty appends a new species and swaps a twin of the same species in place', () => {
  expect(addToParty(ROSTER, ['25'], '133')).toEqual({ ids: ['25', '133'], swapped: null });
  expect(addToParty(ROSTER, ['133', '25'], '25s')).toEqual({ ids: ['133', '25s'], swapped: PIKACHU });
});

test('swapNote says which one of the two left the team', () => {
  expect(swapNote(PIKACHU, SHINY_PIKACHU)).toBe('Solo puedes llevar un Pikachu: cambié el normal por el shiny.');
  expect(swapNote(SHINY_PIKACHU, PIKACHU)).toBe('Solo puedes llevar un Pikachu: cambié el shiny por el normal.');
  expect(swapNote({ ...PIKACHU, gender: 'male' }, { ...PIKACHU, gender: 'female' })).toBe('Solo puedes llevar un Pikachu: cambié el macho por la hembra.');
});

test('moveSlot moves one id to another position', () => {
  expect(moveSlot(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
  expect(moveSlot(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
});

test('partyOf keeps the team order and skips ids missing from the roster', () => {
  expect(partyOf(ROSTER, ['133', 'gone', '25'])).toEqual([EEVEE, PIKACHU]);
});

test('natureAt finds the nature for a row and column, with the diagonal neutral ones', () => {
  expect(natureAt(NATURES, 'atk', 'satk')?.key).toBe('adamant');
  expect(natureAt(NATURES, 'spd', 'spd')?.key).toBe('serious');
  expect(natureAt(NATURES, 'satk', 'satk')?.key).toBe('bashful');
});

test('natureLabel names what a nature raises and lowers', () => {
  expect(natureLabel(natureNamed('modest'))).toBe('Modesta (+At. Esp., −Ataque)');
  expect(natureLabel(natureNamed('hardy'))).toBe('Fuerte (neutra)');
});

test('withEv rounds, floors at zero and never passes 252 or the 510 total', () => {
  const full = spread({ atk: 252, spd: 252 });
  expect(withEv(full, 'hp', 100).hp).toBe(6);
  expect(withEv(spread({}), 'atk', 300).atk).toBe(252);
  expect(withEv(spread({}), 'atk', -4).atk).toBe(0);
  expect(withEv(spread({}), 'atk', '9.6').atk).toBe(10);
  expect(withEv(spread({}), 'atk', 'x').atk).toBe(0);
});

test('evLeftText says how many points are left', () => {
  expect(evLeftText(spread({ atk: 100 }))).toBe('100 / 510 · te quedan 410');
  expect(evLeftText(spread({ atk: 252, spd: 252, hp: 6 }))).toBe('510 / 510 · todo repartido');
});

test('buildChanges always sends moves and ability, and nature and EVs only when they changed', () => {
  const saved = { moves: ['a'], ability: 'blaze', nature: 'hardy', evs: spread({}) };
  expect(buildChanges(saved, saved)).toEqual({ moves: ['a'], ability: 'blaze' });
  expect(buildChanges({ ...saved, ability: null, nature: 'modest', evs: spread({ atk: 4 }) }, saved)).toEqual({ moves: ['a'], nature: 'modest', evs: spread({ atk: 4 }) });
});

test('shownMoves filters by usability, origin and a name or type query', () => {
  const label = (type: string) => ({ fire: 'Fuego', ground: 'Tierra' })[type] ?? type;
  const names = (filter: Parameters<typeof shownMoves>[1]) => shownMoves(MOVEPOOL, filter, label).map((move) => move.name);
  expect(names({ query: '', origin: 'all', onlyUsable: true })).not.toContain('Salpicadura');
  expect(names({ query: '', origin: 'egg', onlyUsable: false })).toEqual(['Salpicadura']);
  expect(names({ query: 'TIERRA', origin: 'all', onlyUsable: true })).toEqual(['Terremoto']);
  expect(names({ query: 'lanza', origin: 'all', onlyUsable: true })).toEqual(['Lanzallamas']);
});

const ARCEUS = rosterMon('a', 'Arceus', { speciesId: 493, dex: 493, types: ['normal'] });
const FIRE_ARCEUS = rosterMon('b', 'Arceus Tipo Fuego', { speciesId: 30045, dex: 493, types: ['fire'] });
const WATER_ARCEUS = rosterMon('c', 'Arceus Tipo Agua', { speciesId: 30046, dex: 493, types: ['water'] });
const VARIANTS = [EEVEE, ARCEUS, FIRE_ARCEUS, WATER_ARCEUS];

test('the collection has one card per species, with the variant in the team, then the preferred one, then the first', () => {
  const shown = (team: string[], preferred: string[]) => speciesCards(VARIANTS, { team, preferred }).map((card) => card.shown.uid);
  expect(shown([], [])).toEqual(['133', 'a']);
  expect(shown([], ['b'])).toEqual(['133', 'b']);
  expect(shown(['c'], ['b'])).toEqual(['133', 'c']);
  expect(speciesCards(VARIANTS, { team: [], preferred: [] })[1].unlocked).toEqual([ARCEUS, FIRE_ARCEUS, WATER_ARCEUS]);
});

test('a filter finds a species by any of its variants and shows the one that matches', () => {
  const cards = speciesCards(VARIANTS, { team: [], preferred: ['c'] });
  expect(filteredCards(cards, (mon) => mon.types.includes('fire')).map((card) => card.shown.uid)).toEqual(['133', 'b']);
  expect(filteredCards(cards, (mon) => mon.dex === 493).map((card) => card.shown.uid)).toEqual(['c']);
  expect(filteredCards(cards, () => false)).toEqual([]);
});

test('two forms of a species never share the team, and the note names both', () => {
  expect(addToParty(VARIANTS, ['133', 'b'], 'c')).toEqual({ ids: ['133', 'c'], swapped: FIRE_ARCEUS });
  expect(swapNote(FIRE_ARCEUS, WATER_ARCEUS)).toBe('Solo puedes llevar uno de cada especie: cambié a Arceus Tipo Fuego por Arceus Tipo Agua.');
});

test('a variant is labelled by its form, color and sex', () => {
  expect(lookLabel(FIRE_ARCEUS)).toBe('Arceus Tipo Fuego');
  expect(lookLabel({ ...SHINY_PIKACHU, gender: 'female' })).toBe('Pikachu shiny hembra');
});
