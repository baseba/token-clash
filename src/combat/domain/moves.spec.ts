import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesInForm } from '../../catalog/domain/creatures.js';
import { formMoveType, moveFor } from './moves.js';

test('the signature move of a species with a form per type takes the type of the form', () => {
  assert.equal(formMoveType('judgment', speciesInForm(493, 'fire')), 'fire');
  assert.equal(formMoveType('multi-attack', speciesInForm(773, 'ghost')), 'ghost');
  assert.equal(formMoveType('ivy-cudgel', speciesInForm(1017, 'wellspring-mask')), 'water');
  assert.equal(formMoveType('raging-bull', speciesInForm(128, 'paldea-blaze-breed')), 'fire');
  assert.equal(formMoveType('techno-blast', speciesInForm(649, 'chill')), 'ice');
  assert.equal(formMoveType('techno-blast', 649), null, 'without a Drive it stays Normal');
  assert.equal(formMoveType('judgment', 25), null, 'only Arceus');
  assert.equal(moveFor('judgment', { speciesId: speciesInForm(493, 'fire'), nature: null, types: ['fire'] }).type, 'fire');
});

test('each Drive gives Techno Blast its type, and touches no other move or Pokémon', () => {
  const typeWith = (drive: string) => formMoveType('techno-blast', speciesInForm(649, drive));
  assert.deepEqual(['douse', 'shock', 'burn', 'chill'].map(typeWith), ['water', 'electric', 'fire', 'ice']);
  assert.equal(formMoveType('tackle', speciesInForm(649, 'douse')), null);
  assert.equal(formMoveType('techno-blast', 999_999), null);
});
