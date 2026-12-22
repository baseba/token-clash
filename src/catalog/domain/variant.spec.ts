import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesInForm } from './creatures.js';
import { uniqueSpecies, uniqueVariants, variantKey } from './variant.js';

test('the look of a Pokémon is its form, its color and, when the female is drawn apart, its gender', () => {
  const look = (finalID: number, gender: 'male' | 'female', shiny = false) => variantKey({ id: 'mon', finalID, gender, shiny });
  assert.notEqual(look(25, 'male'), look(25, 'female'));
  assert.notEqual(look(25, 'female'), look(25, 'female', true));
  assert.equal(look(1, 'male'), look(1, 'female'), 'Bulbasaur has a single sprite');
  const cap = speciesInForm(25, 'original-cap');
  assert.equal(look(cap, 'male'), look(cap, 'female'), 'a Pikachu in a cap is drawn the same for both');
  assert.notEqual(look(cap, 'male'), look(25, 'male'));
});

test('of several with the same look the first one stays', () => {
  const roster = [{ id: 'a', finalID: 25, gender: 'male' as const }, { id: 'b', finalID: 25, gender: 'female' as const }, { id: 'c', finalID: 25, gender: 'male' as const }].map((entry) => ({ ...entry, shiny: false }));
  assert.deepEqual(uniqueVariants(roster).map((entry) => entry.id), ['a', 'b']);
});

test('a look reads as its form, its color and the gender of a female drawn apart', () => {
  const look = (finalID: number, gender: 'male' | 'female', shiny: boolean) => variantKey({ id: 'mon', finalID, gender, shiny });
  assert.deepEqual([look(25, 'male', false), look(25, 'female', true), look(1, 'female', false)], ['25:plain', '25:shiny:female', '1:plain']);
});

test('the forms, colors and genders of a species are one species, and the first one stays', () => {
  const ids = [speciesInForm(493, 'fire'), 25, 493, speciesInForm(25, 'original-cap'), 1];
  assert.deepEqual(uniqueSpecies(ids.map((finalID) => ({ finalID }))).map((entry) => entry.finalID), [ids[0], 25, 1]);
});
