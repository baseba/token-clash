import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesData, speciesIdByName, speciesInForm } from '../../catalog/domain/creatures.js';
import { PROFESSOR } from '../../catalog/domain/tower-cast.js';
import { rng } from '../../shared/domain/random.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { baseStatTotal, evolutionPath, levelMovesUpTo } from './growth.js';
import { collectionLines, labOffers, natureOf, offerMoves, recruitOffers, type Offer } from './lab.js';

const entry = (name: string, index: number): RosterEntry => {
  const finalID = speciesIdByName(name) as number;
  return { id: `e${index}`, finalID, baseID: finalID, rarity: 'common', shiny: false, level: 50, ivs: { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 } };
};
const roster = ['Charizard', 'Blastoise', 'Venusaur', 'Golem', 'Gengar', 'Dragonite', 'Lapras', 'Butterfree', 'Pidgeot', 'Mewtwo', 'Lugia', 'Snorlax', 'Onix', 'Alakazam', 'Arcanine', 'Charmeleon'].map(entry);

test('the guides only offer your own Pokémon, one per line, as the form of level 5', () => {
  const offers = labOffers(roster, 5, rng(1));
  assert.equal(offers.length, 6);
  const ids = new Set(roster.map((mon) => mon.id));
  assert.ok(offers.every((offer) => ids.has(offer.entry.id) && offer.level === 5));
  assert.ok(offers.every((offer) => offer.speciesId === evolutionPath(offer.entry.finalID)[0]));
  const lines = offers.map((offer) => evolutionPath(offer.entry.finalID)[0]);
  assert.equal(new Set(lines).size, lines.length);
});

test('the professor offers six, from the weaker, middle and stronger thirds of your collection, one legendary at most', () => {
  for (let seed = 0; seed < 20; seed++) {
    const offers = labOffers(roster, 5, rng(seed));
    assert.equal(offers.length, 6, `${seed}`);
    assert.equal(new Set(offers.map((offer) => offer.guide.key)).size, 1, `${seed}`);
    assert.ok(offers.filter((offer) => baseStatTotal(offer.entry.finalID) >= 580).length <= 1, `${seed}`);
    const totals = roster.map((mon) => baseStatTotal(mon.finalID)).sort((a, b) => a - b);
    const weakest = totals[Math.floor(totals.length / 3)];
    assert.ok(offers.filter((offer) => baseStatTotal(offer.entry.finalID) <= weakest).length >= 2, `${seed}`);
  }
});

test('a small collection still gets offers, all of it', () => {
  const offers = labOffers(roster.slice(0, 2), 5, rng(1));
  assert.equal(offers.length, 2);
});

test('the same line twice in the collection counts once', () => {
  assert.equal(collectionLines([entry('Charizard', 1), entry('Charmeleon', 2), entry('Pikachu', 3)], rng(1)).length, 2);
});

test('a species your collection keeps apart from its evolution climbs as the evolution you own', () => {
  for (let seed = 0; seed < 20; seed++) {
    const owned = collection(['Scyther', 'Scizor', 'Onix', 'Steelix']).map((mon) => ({ ...mon, id: `${mon.id}-${seed}` }));
    const lines = collectionLines(owned, rng(seed)).map((mon) => speciesData(mon.finalID)?.name);
    assert.deepEqual(lines.sort(), ['Scizor', 'Steelix'], `${seed}`);
  }
});

test('a species whose evolution you do not own can still evolve in the Tower', () => {
  const scyther = entry('Scyther', 1);
  const [offer] = labOffers([scyther], 5, rng(1));
  assert.equal(offer.speciesId, scyther.finalID);
  assert.ok(['Scizor', 'Kleavor'].includes(speciesData(offer.entry.finalID)?.name as string));
  assert.equal(scyther.finalID, speciesIdByName('Scyther'), 'the collection keeps its Scyther');
});

test('a leader offers Pokémon of your collection that are not in your party, of its type first', () => {
  const guide = { key: 'roark', title: 'Líder Roark', line: '', type: 'rock' };
  const party = [evolutionPath(roster[0].finalID)[0]];
  const offers = recruitOffers(roster, party, guide, 20, rng(3));
  assert.equal(offers.length, 3);
  assert.ok(offers.every((offer) => evolutionPath(offer.entry.finalID)[0] !== party[0]));
  const rocks = new Set(['Golem', 'Steelix'].map((name) => speciesIdByName(name)));
  assert.ok(offers.some((offer) => rocks.has(offer.entry.finalID)));
});

test('a Pokémon saved without a nature keeps the one its id has always given it', () => {
  assert.deepEqual(['copy-1', 'copy-2', 'copy-3', 'copy-4'].map((id) => natureOf({ ...entry('Bulbasaur', 1), id })), ['bold', 'quirky', 'bashful', 'serious']);
});

test('an offer comes with the moves its form knows at its level and always a nature', () => {
  const bulbasaur = { ...entry('Venusaur', 99), moveset: ['double-edge', 'synthesis', 'seed-bomb', 'leech-seed'] };
  const [offer] = labOffers([bulbasaur], 5, rng(1));
  const moves = offerMoves(offer);
  assert.ok(moves.length && moves.every((id) => levelMovesUpTo(offer.speciesId, 5).includes(id)), moves.join());
  assert.ok(!moves.includes('double-edge'));
  assert.ok(natureOf(bulbasaur));
  assert.equal(natureOf(bulbasaur), natureOf(bulbasaur));
  assert.equal(natureOf({ ...bulbasaur, nature: 'bold' }), 'bold');
});

const collection = (names: string[]) => names.map(entry);
const isLegendaryOffer = (offer: Offer) => baseStatTotal(offer.entry.finalID) >= 580;

test('the professor offers two of each third of your collection, sometimes a legendary but never two', () => {
  const thirds = [['Delibird', 'Butterfree', 'Beedrill', 'Raticate'], ['Fearow', 'Arbok', 'Pidgeot', 'Golem'], ['Gengar', 'Charizard', 'Mewtwo', 'Lugia']];
  const roster = collection(thirds.flat());
  const legendaries = new Set<number>();
  for (let seed = 0; seed < 20; seed++) {
    const offers = labOffers(roster, 5, rng(seed));
    const names = offers.map((offer) => speciesData(offer.entry.finalID)?.name);
    for (const third of thirds) assert.equal(names.filter((name) => third.includes(name as string)).length, 2, `${seed}: ${names}`);
    assert.ok(offers.filter(isLegendaryOffer).length <= 1, `${seed}: ${names}`);
    for (const offer of offers.filter(isLegendaryOffer)) legendaries.add(offer.entry.finalID);
  }
  assert.equal(legendaries.size, 2, 'either legendary can come');
});

test('a Pokémon of 580 is a legendary: with the three birds as the stronger third, only one of them comes', () => {
  const roster = collection(['Butterfree', 'Beedrill', 'Raticate', 'Fearow', 'Arbok', 'Pidgeot', 'Articuno', 'Zapdos', 'Moltres']);
  for (let seed = 0; seed < 10; seed++) {
    const offers = labOffers(roster, 5, rng(seed));
    assert.equal(offers.length, 6, `${seed}`);
    assert.equal(offers.filter(isLegendaryOffer).length, 1, `${seed}`);
  }
});

test('a collection of six is offered whole, legendaries and all', () => {
  const roster = collection(['Butterfree', 'Beedrill', 'Raticate', 'Pidgeot', 'Articuno', 'Zapdos']);
  const offers = labOffers(roster, 5, rng(1));
  assert.deepEqual(offers.map((offer) => offer.entry.id).sort(), roster.map((mon) => mon.id).sort());
});

test('when legendaries leave fewer than six to choose, the professor offers what is left', () => {
  const roster = collection(['Butterfree', 'Beedrill', 'Raticate', 'Pidgeot', 'Articuno', 'Zapdos', 'Moltres']);
  for (let seed = 0; seed < 5; seed++) {
    const offers = labOffers(roster, 5, rng(seed));
    assert.equal(offers.length, 5, `${seed}`);
    assert.equal(offers.filter(isLegendaryOffer).length, 1, `${seed}`);
  }
});

test('the professor\'s offers come under his name', () => {
  const [offer] = labOffers(roster, 5, rng(1));
  assert.deepEqual(offer.guide, { key: PROFESSOR.key, title: PROFESSOR.name, line: '' });
  assert.equal(offer.id, `${PROFESSOR.key}:${offer.entry.id}`);
});

test('a Pokémon the catalog no longer knows is left out of the collection', () => {
  const unknown = { ...entry('Pikachu', 1), finalID: 2000, baseID: 2000 };
  assert.deepEqual(collectionLines([unknown], rng(1)), []);
  assert.deepEqual(collectionLines([unknown, entry('Pikachu', 2)], rng(1)).map((mon) => mon.id), ['e2']);
});

test('a leader of a type offers its type first, each Pokémon once, and comes under its own name', () => {
  const guide = { key: 'brock', title: 'Líder Brock', line: 'Rocas.', type: 'rock' };
  const rocks = new Set(['Golem', 'Steelix'].map((name) => speciesIdByName(name)));
  for (let seed = 0; seed < 20; seed++) {
    const offers = recruitOffers(roster, [], guide, 20, rng(seed));
    assert.equal(offers.length, 3, `${seed}`);
    assert.equal(offers.filter((offer) => rocks.has(offer.entry.finalID)).length, 2, `${seed}`);
    assert.equal(new Set(offers.map((offer) => offer.entry.id)).size, 3, `${seed}`);
    assert.deepEqual(offers[0].guide, { key: 'brock', title: 'Líder Brock', line: 'Rocas.' });
  }
});

test('a guide without a type offers any three of your collection', () => {
  const guide = { key: 'bill', title: 'Bill', line: '', type: null };
  const ids = new Set(roster.map((mon) => mon.id));
  for (let seed = 0; seed < 5; seed++) {
    const offers = recruitOffers(roster, [], guide, 20, rng(seed));
    assert.equal(offers.length, 3);
    assert.ok(offers.every((offer) => ids.has(offer.entry.id)), `${seed}`);
  }
});

test('an offer keeps the moves its Pokémon was given, if its form knows them', () => {
  const [offer] = labOffers([{ ...entry('Venusaur', 1), moveset: ['tackle', 'solar-beam'] }], 5, rng(1));
  assert.deepEqual(offerMoves(offer), ['tackle', 'growl']);
  const [plain] = labOffers([entry('Venusaur', 2)], 5, rng(1));
  assert.deepEqual(offerMoves(plain), ['growl', 'tackle']);
});

test('a Pokémon without a nature gets one of its own, not the same for everyone', () => {
  const natures = new Set(Array.from({ length: 10 }, (_, index) => natureOf(entry('Pikachu', index))));
  assert.ok(natures.size > 1, `${[...natures]}`);
});

test('a leader never offers a line of your party, whichever of its forms you have', () => {
  const guide = { key: 'bill', title: 'Bill', line: '', type: null };
  const kept = ['Charizard', 'Charmeleon', 'Pidgeot'];
  const party = roster.filter((mon) => !kept.includes(speciesData(mon.finalID)?.name ?? '')).map((mon) => evolutionPath(mon.finalID)[0]);
  for (let seed = 0; seed < 10; seed++) {
    const offers = recruitOffers(roster, party, guide, 20, rng(seed));
    assert.deepEqual(offers.map((offer) => evolutionPath(offer.entry.finalID)[0]).sort((a, b) => a - b), [speciesIdByName('Charmander'), speciesIdByName('Pidgey')], `${seed}`);
  }
});

test('a line fits the type of a leader when any of its forms has it, not only the first', () => {
  const guide = { key: 'falkner', title: 'Líder Pegaso', line: '', type: 'flying' };
  const flock = ['Charizard', 'Pidgeot', 'Venusaur', 'Blastoise', 'Golem', 'Onix'].map(entry);
  for (let seed = 0; seed < 10; seed++) {
    const offers = recruitOffers(flock, [], guide, 20, rng(seed)).map((offer) => speciesData(offer.entry.finalID)?.name);
    assert.ok(offers.includes('Charizard') && offers.includes('Pidgeot'), `${seed}: ${offers}`);
  }
});

test('the variants of a species count as one line, so having many does not make it more likely', () => {
  const arceus = [493, speciesInForm(493, 'fire'), speciesInForm(493, 'water')].map((finalID, index) => ({ ...entry('Pikachu', 10 + index), finalID, baseID: 493 }));
  assert.equal(collectionLines([...arceus, entry('Pikachu', 1)], rng(1)).length, 2);
});
