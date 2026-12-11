import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abilityOptions, ALL_MOVE_IDS, finalForms, genderFor, lineage, lineageLearnset, learnedMoves, moveEntry, moveOrigins, moveReach, REGIONAL_FORM_EVOLUTIONS, speciesData, type MajorStatus, type MoveReach, type Weather } from './creatures.js';
import { knownAbility } from './abilities.js';
import { DEX_LIMIT } from './pokedex.js';

test('a species carries its whole pre-evolution line', () => {
  assert.deepEqual(lineage(26), [26, 25, 172]);
  assert.deepEqual(lineage(136), [136, 133]);
  assert.deepEqual(lineage(172), [172]);
});

test('Raichu can use every move Pichu and Pikachu learn, whatever its level', () => {
  const raichu = { finalID: 26, level: 5 };
  const moves = learnedMoves(raichu);
  for (const key of ['thunderbolt', 'charm', 'sweet-kiss', 'nasty-plot', 'thunder', 'agility']) assert.ok(moves.includes(key), key);
  assert.ok(!moves.includes('hydro-pump'));
});

test('each move says where it comes from: level first, then TM/HM, tutor, egg and other means', () => {
  const origins = moveOrigins({ finalID: 26, level: 5 });
  assert.equal(origins.get('thunder-shock').origin, 'level');
  assert.equal(origins.get('fling').origin, 'machine');
  assert.equal(origins.get('iron-tail').origin, 'tutor');
  assert.equal(origins.get('thunder-punch').origin, 'tutor');
  assert.equal(origins.get('wish').origin, 'egg');
  assert.equal(origins.get('volt-tackle').origin, 'other');
});

test('each move keeps the earliest level in the line and the closest species that teaches it', () => {
  const learnset = lineageLearnset(26);
  assert.equal(learnset.get('thunderbolt').from, 26);
  assert.equal(learnset.get('charm').from, 172);
  assert.equal(learnset.get('thunder').from, 25);
  const charizard = lineageLearnset(6);
  assert.deepEqual(charizard.get('dragon-rage'), { level: 16, from: 6 });
});

test('movedex.json only names the statuses and weathers the engine knows', () => {
  const statuses: Record<MajorStatus, true> = { brn: true, par: true, psn: true, tox: true, slp: true, frz: true };
  const weathers: Record<Weather, true> = { sun: true, rain: true, sand: true, hail: true, snow: true, harshsun: true, heavyrain: true, winds: true };
  for (const id of ALL_MOVE_IDS) {
    const move = moveEntry(id)!;
    const inflicted = move.category === 'status' ? [move.status] : (move.secondary ?? []).map((effect) => ('status' in effect ? effect.status : undefined));
    for (const status of inflicted) if (status) assert.ok(status in statuses, `${id}: ${status}`);
    if (move.category === 'status' && move.weather) assert.ok(move.weather in weathers, `${id}: ${move.weather}`);
  }
});

test('a line only evolves into what its regular form reaches, the regional-form evolutions stay out', () => {
  assert.deepEqual(finalForms(263), [264], 'Zigzagoon stops at Linoone: Obstagoon needs the Galarian one');
  assert.deepEqual(finalForms(194), [195], 'Wooper stops at Quagsire: Clodsire needs the Paldean one');
  assert.deepEqual(finalForms(215), [461], 'Sneasel reaches Weavile, not the Hisuian Sneasler');
  assert.deepEqual(finalForms(123).sort((a, b) => a - b), [212, 900], 'Scyther reaches Scizor and Kleavor');
  assert.deepEqual(finalForms(624), [983], 'Pawniard reaches Kingambit');
  for (const id of REGIONAL_FORM_EVOLUTIONS) assert.ok(speciesData(id), `#${id} is still a species of its own`);
});

const FLATTENED_TARGET: Record<MoveReach, 'foe' | 'self' | 'field'> = {
  normal: 'foe', any: 'foe', adjacentFoe: 'foe', adjacentAlly: 'foe', allAdjacentFoes: 'foe', allAdjacent: 'foe',
  allyTeam: 'foe', randomNormal: 'foe', scripted: 'foe',
  self: 'self', allySide: 'self', adjacentAllyOrSelf: 'self', allies: 'self',
  all: 'field', foeSide: 'field',
};
const SPREAD_REACHES = new Set<MoveReach>(['allAdjacent', 'allAdjacentFoes']);

test('every move has a reach that agrees with its flattened target and its spread flag', () => {
  for (const id of ALL_MOVE_IDS) {
    const entry = moveEntry(id);
    const reach = moveReach(id);
    assert.ok(entry && reach, id);
    assert.equal(entry.target, FLATTENED_TARGET[reach], id);
    assert.equal(entry.spread === true, SPREAD_REACHES.has(reach), id);
  }
});

test('a move reaches what Showdown says, and Struggle hits a random foe', () => {
  assert.equal(moveReach('earthquake'), 'allAdjacent');
  assert.equal(moveReach('surf'), 'allAdjacent');
  assert.equal(moveReach('rock-slide'), 'allAdjacentFoes');
  assert.equal(moveReach('thunderbolt'), 'normal');
  assert.equal(moveReach('helping-hand'), 'adjacentAlly');
  assert.equal(moveReach('struggle'), 'randomNormal');
  assert.equal(moveReach('not-a-move'), null);
});

const UNKNOWN_SPECIES = 2000;

test('a species the catalog does not know offers no ability and keeps the gender its save had', () => {
  assert.deepEqual(abilityOptions({ finalID: UNKNOWN_SPECIES }), []);
  assert.equal(genderFor({ finalID: UNKNOWN_SPECIES, gender: 'female' }), 'female');
  assert.equal(genderFor({ finalID: UNKNOWN_SPECIES }), null);
});

test('every ability a species lists is in the ability catalog', () => {
  for (let id = 1; id <= DEX_LIMIT; id++) {
    const data = speciesData(id);
    for (const key of [...data.abilities, ...(data.hiddenAbility ? [data.hiddenAbility] : [])]) assert.ok(knownAbility(key), `#${id}: ${key}`);
  }
});
