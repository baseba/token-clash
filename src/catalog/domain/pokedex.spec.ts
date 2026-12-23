import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEX_LIMIT, GENERATIONS, isLegendary, pokedexOf, standsAlone } from './pokedex.js';
import { evolutionsOf, SPECIES_IDS, speciesIdByName } from './creatures.js';
import { abilityInfo } from './abilities.js';

test('owning a Raichu registers its whole line, and a shiny one makes the line shiny', () => {
  const dex = pokedexOf(<any[]>[{ finalID: 26, level: 40, shiny: true }, { finalID: 26, level: 12 }, { finalID: 133, level: 20 }]);
  assert.deepEqual(dex.entries.map((e) => [e.id, e.owned, e.shiny]), [[25, 0, true], [26, 2, true], [133, 1, false], [172, 0, true]]);
  const raichu = dex.entries.find((e) => e.id === 26);
  assert.deepEqual(raichu.levels, [40, 12]);
  assert.equal(raichu.genus, 'Pokémon Ratón');
  assert.ok(raichu.entry.length > 20);
  assert.equal(raichu.height, 0.8);
  assert.deepEqual(raichu.abilities.map((a) => a.hidden), [false, true]);
  assert.equal(dex.registered, 4);
  assert.equal(dex.shinies, 3);
  assert.equal(dex.total, 1025);
  assert.equal(dex.generations.length, 9);
});

test('species of every generation enter the Pokédex, and the family shows their later evolutions', () => {
  const dex = pokedexOf(<any[]>[{ finalID: 700, level: 30 }, { finalID: 25, level: 30 }, { finalID: 959, level: 50 }]);
  assert.deepEqual(dex.entries.map((e) => e.id), [25, 133, 172, 700, 957, 958, 959]);
  assert.deepEqual(dex.generations.at(-1), [906, 1025]);
  const eevee = pokedexOf(<any[]>[{ finalID: 133, level: 10 }]).entries[0];
  assert.ok(eevee.family.some((f) => f.id === 700), 'Sylveon is part of the Eevee family');
});

test('the family shows the whole tree but only names what you registered', () => {
  const eevee = pokedexOf(<any[]>[{ finalID: 136, level: 30 }]).entries.find((e) => e.id === 133);
  const names = new Map(eevee.family.map((f) => [f.id, f.name]));
  assert.equal(names.get(136), 'Flareon');
  assert.equal(names.get(134), null);
  const pikachu = pokedexOf(<any[]>[{ finalID: 25, level: 30 }]).entries.find((e) => e.id === 25);
  assert.equal(pikachu.family.map((f) => f.id).join(), '172,25,26', 'the Alolan Raichu stays inside the Raichu entry, not in the family');
});

test('a regional form registers its species with that form: an Alolan Persian fills Meowth and Persian, both Alolan', () => {
  const dex = pokedexOf(<any[]>[{ finalID: speciesIdByName('Persian de Alola'), level: 30 }]);
  assert.deepEqual(dex.entries.map((entry) => [entry.id, entry.name, entry.forms.map((form) => form.name)]), [
    [52, 'Meowth', ['Meowth de Alola']],
    [53, 'Persian', ['Persian de Alola']],
  ]);
  assert.equal(dex.registered, 2);
});

test('an Alolan Meowth registers Meowth with its own types and sprite in the Alolan form', () => {
  const alolanMeowth = speciesIdByName('Meowth de Alola');
  const meowth = pokedexOf(<any[]>[{ finalID: alolanMeowth, level: 20 }]).entries[0];
  assert.deepEqual([meowth.id, meowth.name, meowth.types, meowth.owned], [52, 'Meowth', ['normal'], 1]);
  assert.deepEqual(meowth.forms, [{ id: alolanMeowth, name: 'Meowth de Alola', types: ['dark'], sprite: 'meowth-alola' }]);
});

test('Alolan and Galarian Meowth together give one Meowth entry with both forms, once each', () => {
  const dex = pokedexOf(<any[]>[
    { finalID: speciesIdByName('Meowth de Galar'), level: 20 },
    { finalID: speciesIdByName('Meowth de Alola'), level: 20 },
    { finalID: speciesIdByName('Meowth de Alola'), level: 25 },
  ]);
  assert.equal(dex.registered, 1);
  assert.deepEqual(dex.entries[0].forms.map((form) => [form.name, form.sprite]), [
    ['Meowth de Alola', 'meowth-alola'],
    ['Meowth de Galar', 'meowth-galar'],
  ]);
  assert.equal(dex.entries[0].owned, 3);
});

test('a species owned only in its regular form brings no regional forms', () => {
  const dex = pokedexOf(<any[]>[{ finalID: 52, level: 20 }, { finalID: 26, level: 30 }]);
  assert.deepEqual(dex.entries.map((entry) => [entry.id, entry.forms]), [[25, []], [26, []], [52, []], [172, []]]);
});

test('a Sawsbuck brings its four seasons as variants of the same form, its default first, and Deerling brings its own', () => {
  const dex = pokedexOf(<any[]>[{ finalID: 586, level: 40 }]);
  assert.deepEqual(dex.entries.map((entry) => [entry.id, entry.cosmeticForms.map((form) => [form.label, form.sprite])]), [
    [585, [['Forma Primavera', '585'], ['Forma Verano', 'deerling-summer'], ['Forma Otoño', 'deerling-autumn'], ['Forma Invierno', 'deerling-winter']]],
    [586, [['Forma Primavera', '586'], ['Forma Verano', 'sawsbuck-summer'], ['Forma Otoño', 'sawsbuck-autumn'], ['Forma Invierno', 'sawsbuck-winter']]],
  ]);
});

test('a species that looks the same in every Pokémon has no variants', () => {
  const dex = pokedexOf(<any[]>[{ finalID: 6, level: 40 }]);
  assert.deepEqual(dex.entries.map((entry) => entry.cosmeticForms), [[], [], []]);
});

test('a species without a hidden ability lists only its regular abilities', () => {
  const metapod = pokedexOf(<any[]>[{ finalID: 11, level: 10 }]).entries.find((entry) => entry.id === 11);
  assert.deepEqual(metapod.abilities, [{ name: abilityInfo('shed-skin').name, hidden: false }]);
});

test('the generations cover the whole Pokédex in order, each one starting right after the last', () => {
  let next = 1;
  for (const [first, last] of GENERATIONS) {
    assert.equal(first, next);
    assert.ok(last >= first);
    next = last + 1;
  }
  assert.equal(next, DEX_LIMIT + 1);
});

test('an entry shows weight, gender ratio and the hidden ability by its name', () => {
  const raichu = pokedexOf(<any[]>[{ finalID: 26, level: 30 }]).entries.find((entry) => entry.id === 26);
  assert.equal(raichu.weight, 30);
  assert.equal(raichu.genderRate, 4);
  assert.deepEqual(raichu.abilities.at(-1), { name: abilityInfo('lightning-rod').name, hidden: true });
  assert.notEqual(abilityInfo('lightning-rod').name, 'lightning-rod');
});

test('the levels of the copies you own go from highest to lowest', () => {
  const dex = pokedexOf(<any[]>[{ finalID: 25, level: 12 }, { finalID: 25, level: 40 }, { finalID: 25, level: 25 }]);
  assert.deepEqual(dex.entries.find((entry) => entry.id === 25).levels, [40, 25, 12]);
});

test('legendaries, mythicals, Ultra Beasts and Paradox Pokémon count as legendary, and a strong regular species does not', () => {
  for (const name of ['Articuno', 'Mewtwo', 'Mew', 'Nihilego', 'Cosmog', 'Zarude', 'Pecharunt']) assert.equal(isLegendary(speciesIdByName(name)), true, name);
  for (const paradox of [984, 995, 1005, 1010, 1023]) assert.equal(isLegendary(paradox), true, `#${paradox}`);
  for (const id of [143, 147, 149, 152, 248, 445, 784, 810, 899, 904, 906, 983, 996, 1000, 1011, 1013, 1018, 1019]) assert.equal(isLegendary(id), false, `#${id}`);
});

test('a form of a legendary species is legendary too', () => {
  assert.equal(isLegendary(speciesIdByName('Articuno de Galar')), true);
});

test('a Pokémon stands alone when it does not evolve, or when its evolution came in a later generation', () => {
  const alone = (name: string) => standsAlone(speciesIdByName(name) as number);
  for (const name of ['Charizard', 'Tauros', 'Onix', 'Steelix', 'Electabuzz', 'Electivire', 'Scyther', 'Chansey', 'Porygon2', 'Golbat', 'Pikachu Gorra Alola', 'Farfetch’d']) assert.ok(alone(name), name);
  for (const name of ['Charmander', 'Charmeleon', 'Pikachu', 'Eevee', 'Nincada', 'Elekid', 'Burmy Tronco Arena', 'Meowth de Alola', 'Sneasel de Hisui', 'Basculin Raya Blanca', 'Slowpoke']) assert.ok(!alone(name), name);
  assert.equal(SPECIES_IDS.filter((id) => standsAlone(id) && evolutionsOf(id).length).length, 31);
});
