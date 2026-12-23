import { NO_ROSTER_FILTER, type RosterFilter } from './RosterFilters.tsx';
import { expect, test } from 'vitest';
import { rosterMon } from '../home/home.setup.tsx';
import { addToParty, buildChanges, evLeftText, filteredCards, formLooks, moveSlot, natureAt, natureLabel, otherColor, otherGender, partyOf, shownMoves, speciesCards, spread, swapNote, withEv } from './collection.ts';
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
  const shown = (filter: Partial<RosterFilter>, team: string[] = []) => filteredCards(cards, { ...NO_ROSTER_FILTER, ...filter }, { team, edited: [] }).map((card) => card.shown.uid);
  expect(shown({ type: 'fire' })).toEqual(['133', 'b']);
  expect(shown({ query: '493' })).toEqual(['c']);
  expect(shown({ query: 'mew' })).toEqual([]);
  expect(shown({ team: true }, ['133'])).toEqual(['133']);
  expect(shown({ variants: true })).toEqual(['c']);
  expect(shown({ variants: true, type: 'fire' })).toEqual(['b']);
  expect(shown({ variants: true, team: true }, ['133'])).toEqual([]);
});

test('another color or gender is not a variant, only another form is', () => {
  const cards = speciesCards([PIKACHU, SHINY_PIKACHU, { ...PIKACHU, uid: '25f', gender: 'female' }, ARCEUS, FIRE_ARCEUS], { team: [], preferred: [] });
  expect(filteredCards(cards, { ...NO_ROSTER_FILTER, variants: true }, { team: [], edited: [] }).map((card) => card.shown.uid)).toEqual(['a']);
});

test('the shiny filter keeps the form in use, and a species edited under a filter stays as it was left', () => {
  const shiny = (mon: typeof ARCEUS) => ({ ...mon, uid: `${mon.uid}s`, shiny: true });
  const cards = speciesCards([ARCEUS, shiny(ARCEUS), FIRE_ARCEUS, shiny(FIRE_ARCEUS)], { team: [], preferred: ['b'] });
  const shown = (edited: number[]) => filteredCards(cards, { ...NO_ROSTER_FILTER, shiny: true }, { team: [], edited }).map((card) => card.shown.uid);
  expect(shown([])).toEqual(['bs']);
  expect(shown([cards[0].species])).toEqual(['b']);
});

test('the collection sorts by number, by name or by total stats', () => {
  const strong = { ...SHINY_PIKACHU, uid: 'strong', name: 'Zapdos', dex: 1, species: 1, stats: { hp: 90, atk: 90, def: 90, satk: 90, sdef: 90, spd: 90 } };
  const weak = { ...SHINY_PIKACHU, uid: 'weak', name: 'Abra', dex: 2, species: 2, stats: { hp: 10, atk: 10, def: 10, satk: 10, sdef: 10, spd: 10 } };
  const cards = speciesCards([weak, strong], { team: [], preferred: [] });
  const ordered = (order: RosterFilter['order']) => filteredCards(cards, { ...NO_ROSTER_FILTER, order }, { team: [], edited: [] }).map((card) => card.shown.uid);
  expect([ordered('number'), ordered('name'), ordered('stats')]).toEqual([['weak', 'strong'], ['weak', 'strong'], ['strong', 'weak']]);
});

test('two forms of a species never share the team, and the note names both', () => {
  expect(addToParty(VARIANTS, ['133', 'b'], 'c')).toEqual({ ids: ['133', 'c'], swapped: FIRE_ARCEUS });
  expect(swapNote(FIRE_ARCEUS, WATER_ARCEUS)).toBe('Solo puedes llevar uno de cada especie: cambié a Arceus Tipo Fuego por Arceus Tipo Agua.');
});

test('the forms of a species keep their order whichever is in use, and each one shows once', () => {
  const shinyFire = { ...FIRE_ARCEUS, uid: 'bs', shiny: true };
  const unlocked = [WATER_ARCEUS, shinyFire, FIRE_ARCEUS, ARCEUS];
  const ids = unlocked.map((mon) => formLooks(mon, unlocked).map((form) => form.id));
  expect(new Set(ids.map(String)).size).toBe(1);
  expect(ids[0]).toEqual([...new Set(unlocked.map((mon) => mon.speciesId))].sort((first, second) => first - second));
});

test('choosing a form keeps the color in use when it can, and falls back to the one unlocked', () => {
  const shinyFire = { ...FIRE_ARCEUS, uid: 'bs', shiny: true };
  const unlocked = [ARCEUS, FIRE_ARCEUS, shinyFire];
  const fireFrom = (current: typeof ARCEUS) => formLooks(current, unlocked).find((form) => form.id === FIRE_ARCEUS.speciesId);
  expect(fireFrom(ARCEUS)?.change).toEqual({ uid: 'b' });
  const plain = formLooks(shinyFire, unlocked).find((form) => form.id === ARCEUS.speciesId);
  expect([plain?.change, plain?.preview.shiny]).toEqual([{ uid: 'a' }, false]);
});

test('a type changer swaps to a form it does not have, in the color in use', () => {
  const fireForm = { id: FIRE_ARCEUS.speciesId, name: 'Arceus Tipo Fuego', sprite: 'arceus-fire', types: ['fire'] };
  const shiny = { ...ARCEUS, uid: 'as', shiny: true, forms: [fireForm] };
  const unlocked = [ARCEUS, shiny, FIRE_ARCEUS];
  expect(formLooks(shiny, unlocked).find((form) => form.id === fireForm.id)?.change).toEqual({ uid: 'as', form: fireForm.id });
  expect(otherColor(FIRE_ARCEUS, unlocked)).toEqual({ uid: 'as', form: fireForm.id });
});

test('the color and the sex switch only to one that is unlocked', () => {
  const female = { ...PIKACHU, uid: '25f', gender: 'female' as const };
  const male = { ...PIKACHU, gender: 'male' as const };
  expect(otherColor(PIKACHU, [PIKACHU, SHINY_PIKACHU])).toEqual({ uid: '25s' });
  expect(otherColor(EEVEE, [EEVEE])).toBeNull();
  expect(otherGender(male, [male, female])).toEqual({ uid: '25f' });
  expect(otherGender(male, [male])).toBeNull();
});

test('a regional form has its own card and shares the team with the regular one, under the same number', () => {
  const raichu = rosterMon('26', 'Raichu', { speciesId: 26 });
  const alolan = rosterMon('26a', 'Raichu de Alola', { speciesId: 10100, dex: 26, species: 10100 });
  expect(speciesCards([raichu, alolan], { team: [], preferred: [] }).map((card) => [card.shown.uid, card.unlocked.length])).toEqual([['26', 1], ['26a', 1]]);
  expect(addToParty([raichu, alolan], ['26'], '26a')).toEqual({ ids: ['26', '26a'], swapped: null });
});

test('a female that is a form of its own is reached with the gender toggle and is not a variant', () => {
  const male = rosterMon('m', 'Meowstic', { speciesId: 678, dex: 678, sprite: '678', gender: 'male' });
  const female = rosterMon('f', 'Meowstic Hembra', { speciesId: 10025, dex: 678, sprite: 'meowstic-female', gender: 'female' });
  expect([male, female].map((current) => formLooks(current, [male, female]).map((look) => look.id))).toEqual([[678], [10025]]);
  expect([otherGender(male, [male, female]), otherGender(female, [male, female])]).toEqual([{ uid: 'f' }, { uid: 'm' }]);
});
