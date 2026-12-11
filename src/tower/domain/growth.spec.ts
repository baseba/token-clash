import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesIdByName } from '../../catalog/domain/creatures.js';
import { alwaysDamages } from '../../combat/domain/random-party.js';
import { baseExperience, baseStatTotal, evolutionLevel, expForLevel, expYield, formAtLevel, levelForExp, levelMovesUpTo, movesAtLevel } from './growth.js';

const id = (name: string) => speciesIdByName(name) as number;
const UNKNOWN_SPECIES = 2000;

test('experience follows the medium-fast curve, level³', () => {
  assert.equal(expForLevel(10), 1000);
  assert.equal(levelForExp(999), 9);
  assert.equal(levelForExp(1000), 10);
  assert.equal(levelForExp(expForLevel(100) * 2), 100);
});

test('experience a hair short of a level³ stays at the level below, even where the cube root rounds up', () => {
  assert.equal(levelForExp(124.99999999999997), 4);
});

test('a Pokémon below its rival learns faster than one above it, and a boss gives more', () => {
  const rival = { speciesId: id('Geodude'), level: 20 };
  assert.ok(expYield(rival, 15, false) > expYield(rival, 25, false));
  assert.ok(expYield(rival, 20, true) > expYield(rival, 20, false));
});

test('it evolves at the level of its species, towards the form you raised', () => {
  assert.equal(formAtLevel(id('Charizard'), 15), id('Charmander'));
  assert.equal(formAtLevel(id('Charizard'), 16), id('Charmeleon'));
  assert.equal(formAtLevel(id('Charizard'), 36), id('Charizard'));
  assert.equal(formAtLevel(id('Charmeleon'), 60), id('Charmeleon'));
});

test('a stone, trade or friendship evolution happens at the level a level evolution of its strength has', () => {
  const at = (name: string) => evolutionLevel(id(name)) as number;
  assert.ok(Math.abs(at('Alakazam') - at('Gengar')) <= 2, 'two trade evolutions of the same strength, at about the same level');
  assert.ok(Math.abs(at('Machamp') - at('Golem')) <= 3);
  assert.ok(at('Vaporeon') >= 30 && at('Vaporeon') === at('Jolteon'), 'Eevee does not evolve early into a 525 Pokémon');
  assert.ok(at('Arcanine') > at('Ninetales'), 'the stronger form waits longer');
  assert.ok(at('Raichu') >= at('Pikachu') + 6, 'always some levels after the previous form');
  assert.equal(formAtLevel(id('Vaporeon'), at('Vaporeon') - 1), id('Eevee'));
  assert.equal(formAtLevel(id('Vaporeon'), at('Vaporeon')), id('Vaporeon'));
  assert.equal(evolutionLevel(id('Charmander')), null);
});

test('it knows the latest moves learned by level, keeps the chosen ones it has, and always one that hits', () => {
  const learned = levelMovesUpTo(id('Charmander'), 20);
  const moves = movesAtLevel(id('Charmander'), 20, ['scratch']);
  assert.equal(moves[0], 'scratch');
  assert.ok(moves.length <= 4 && moves.every((move) => learned.includes(move)));
  assert.ok(movesAtLevel(id('Magikarp'), 5).some(alwaysDamages));
});

test('a species the catalog does not know still has Tackle to fight with', () => {
  assert.deepEqual(movesAtLevel(UNKNOWN_SPECIES, 50), ['tackle']);
});

test('no experience is still level 1, and the experience of a level is exactly that level', () => {
  assert.equal(levelForExp(0), 1);
  assert.equal(levelForExp(1), 1);
  assert.equal(levelForExp(expForLevel(100)), 100);
  assert.equal(levelForExp(expForLevel(100) - 1), 99);
});

test('a rival gives experience by its strength and level, more to a Pokémon below it and half again from a boss', () => {
  const geodude = { speciesId: id('Geodude'), level: 20 };
  assert.equal(baseStatTotal(id('Geodude')), 300);
  assert.equal(baseExperience(id('Geodude')), 69);
  assert.equal(baseExperience(id('Charizard')), 219);
  assert.equal(expYield(geodude, 20, false), 1662);
  assert.equal(expYield(geodude, 15, false), 2160);
  assert.equal(expYield(geodude, 20, true), 2493);
});

test('a species the catalog does not know counts as an average one that never evolves', () => {
  assert.equal(baseStatTotal(UNKNOWN_SPECIES), 300);
  assert.equal(evolutionLevel(UNKNOWN_SPECIES), null);
});

test('an evolution without a level comes at the level its stage and strength fit, and some levels after the form before it', () => {
  assert.equal(evolutionLevel(id('Vaporeon')), 36, 'a first evolution, by the fit of first evolutions');
  assert.equal(evolutionLevel(id('Arcanine')), 39);
  assert.equal(evolutionLevel(id('Alakazam')), 33, 'a second evolution, by the fit of second evolutions');
  assert.equal(evolutionLevel(id('Gengar')), 33);
  assert.equal(evolutionLevel(id('Machoke')), 28);
  assert.equal(evolutionLevel(id('Machamp')), 34);
  assert.equal(evolutionLevel(id('Magnezone')), 38, 'a strength of 535 fits level 38');
  assert.equal(evolutionLevel(id('Rhydon')), 42);
  assert.equal(evolutionLevel(id('Rhyperior')), 48, 'six levels after Rhydon, even though its strength of 535 fits 38');
});

test('the moves of a level are the ones learned up to it, the first learned first and same-level ones by name', () => {
  assert.deepEqual(levelMovesUpTo(id('Charmander'), 6), ['growl', 'scratch']);
  assert.deepEqual(levelMovesUpTo(id('Charmander'), 7), ['growl', 'scratch', 'ember']);
  assert.deepEqual(levelMovesUpTo(id('Charmander'), 20), ['growl', 'scratch', 'ember', 'smokescreen', 'dragon-rage', 'scary-face']);
});

test('a rival knows its four latest moves, and the chosen ones it can know go first without repeating', () => {
  assert.deepEqual(movesAtLevel(id('Charmander'), 20), ['scary-face', 'dragon-rage', 'smokescreen', 'ember']);
  assert.deepEqual(movesAtLevel(id('Charmander'), 20, ['scratch', 'ember', 'flamethrower']), ['scratch', 'ember', 'scary-face', 'dragon-rage']);
});

test('when its latest moves cannot hurt, the first attack it learned replaces the last of them', () => {
  assert.deepEqual(movesAtLevel(id('Gloom'), 20), ['absorb', 'sleep-powder', 'stun-spore', 'poison-powder']);
  assert.deepEqual(movesAtLevel(id('Mr. Mime'), 5), ['confusion', 'copycat', 'wide-guard', 'tickle']);
  assert.deepEqual(movesAtLevel(id('Magikarp'), 5), ['tackle', 'splash'], 'Magikarp learns Tackle later, and fights with it already');
});
