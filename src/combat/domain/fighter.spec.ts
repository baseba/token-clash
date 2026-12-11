import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFighter, defaultMoveset, movesetFor } from './fighter.js';

const UNKNOWN_SPECIES = 2000;

test('a fighter whose species the catalog does not know starts with the first four moves it learned', () => {
  const learned = ['thunderbolt', 'surf', 'ice-beam', 'flamethrower', 'psychic', 'earthquake'];
  assert.deepEqual(defaultMoveset({ finalID: UNKNOWN_SPECIES, learned }), ['thunderbolt', 'surf', 'ice-beam', 'flamethrower']);
});

test('a fighter that knows no move at all starts with Tackle', () => {
  assert.deepEqual(defaultMoveset({ finalID: UNKNOWN_SPECIES }), ['tackle']);
});

const charmander = (extra: object = {}): any => ({ id: 'charmander', finalID: 4, level: 30, rarity: 'common', ...extra });

test('a fighter without EVs shows zero in every stat', () => {
  assert.deepEqual(buildFighter(charmander()).evs, { hp: 0, atk: 0, def: 0, satk: 0, sdef: 0, spd: 0 });
});

test('a saved moveset longer than four keeps only the first four', () => {
  const moveset = ['ember', 'scratch', 'growl', 'smokescreen', 'dragon-rage'];
  assert.deepEqual(movesetFor(charmander({ moveset })), moveset.slice(0, 4));
});

test('a move the Pokémon cannot learn is replaced by a draw of its own, steady for that Pokémon', () => {
  const replaced = (id: string) => movesetFor(charmander({ id, moveset: ['hydro-pump', 'ember'] }));
  assert.deepEqual(replaced('a'), replaced('a'));
  assert.notDeepEqual(replaced('a'), replaced('b'));
  assert.equal(replaced('a')[1], 'ember');
});
