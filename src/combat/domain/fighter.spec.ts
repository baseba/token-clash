import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultMoveset } from './fighter.js';

const UNKNOWN_SPECIES = 2000;

test('a fighter whose species the catalog does not know starts with the first four moves it learned', () => {
  const learned = ['thunderbolt', 'surf', 'ice-beam', 'flamethrower', 'psychic', 'earthquake'];
  assert.deepEqual(defaultMoveset({ finalID: UNKNOWN_SPECIES, learned }), ['thunderbolt', 'surf', 'ice-beam', 'flamethrower']);
});

test('a fighter that knows no move at all starts with Tackle', () => {
  assert.deepEqual(defaultMoveset({ finalID: UNKNOWN_SPECIES }), ['tackle']);
});
