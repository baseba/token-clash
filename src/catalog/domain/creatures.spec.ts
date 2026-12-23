import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalogFile } from './data-file.js';
import { abilityFor, abilityOptions, ALL_MOVE_IDS, cosmeticLooks, dexNumber, distinctSpecies, evolutionsOf, family, finalForms, floats, genderFor, lineage, lineageLearnset, learnedMoves, moveEntry, moveOrigins, moveReach, natureFor, isCosmetic, SPECIES_IDS, speciesInForm, speciesOfGender, species, speciesData, speciesIdByName, spriteOf, statsFor, swappableForms, usableAbility, type MajorStatus, type MoveReach, type Weather } from './creatures.js';
import { knownAbility } from './abilities.js';
import { TYPES } from './type-chart.js';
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

test('every move a species learns by level shows among its moves, Vise Grip included', () => {
  for (let id = 1; id <= DEX_LIMIT; id++) {
    const moves = new Set(learnedMoves({ finalID: id }));
    for (const move of lineageLearnset(id).keys()) assert.ok(moves.has(move), `#${id}: ${move}`);
  }
  assert.deepEqual(moveOrigins({ finalID: 98 }).get('vice-grip'), { origin: 'level', level: 5 });
  assert.equal(moveEntry('vice-grip')?.name, 'Agarre');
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

test('every ability and move is described in Spanish', () => {
  const english = /\b(the|when|with|its|of|by|powers|raises|lowers|boosts)\b/i;
  for (const file of ['abilities.json', 'movedex.json']) {
    const described: Record<string, { desc: string }> = JSON.parse(readFileSync(catalogFile(file), 'utf8'));
    assert.deepEqual(Object.keys(described).filter((key) => !described[key].desc || english.test(described[key].desc)), [], file);
  }
});

const POKEMON_TYPES = Object.keys(TYPES);
const named = (name: string): number => speciesIdByName(name) ?? assert.fail(name);

test('a regional form is a species of its own: its types, its stats, its dex number and its sprite', () => {
  const alolan = named('Meowth de Alola');
  assert.deepEqual(speciesData(alolan)?.types, ['dark']);
  assert.deepEqual(speciesData(named('Meowth de Galar'))?.types, ['steel']);
  assert.notDeepEqual(speciesData(alolan)?.stats, speciesData(52)?.stats);
  assert.equal(dexNumber(alolan), 52);
  assert.equal(dexNumber(52), 52);
  assert.equal(spriteOf(alolan), 'meowth-alola');
  assert.equal(spriteOf(52), '52');
  assert.equal(speciesInForm(52, 'alola'), alolan);
  assert.equal(speciesInForm(52, 'galar'), named('Meowth de Galar'));
  assert.equal(speciesInForm(52, null), 52);
  assert.equal(speciesInForm(52, 'hisui'), 52, 'no Hisuian Meowth: the regular one');
  assert.equal(speciesInForm(128, 'paldea-blaze-breed'), named('Tauros de Paldea (Ardiente)'));
});

test('a form with its own types or stats is a species of its own too, even when it is not regional', () => {
  const typesInForm = (dex: number, form: string) => speciesData(speciesInForm(dex, form))?.types;
  assert.deepEqual(['heat', 'wash', 'frost', 'fan', 'mow'].map((form) => typesInForm(479, form)?.[1]), ['fire', 'water', 'ice', 'flying', 'grass']);
  assert.deepEqual(typesInForm(479, 'normal'), ['electric', 'ghost']);
  assert.deepEqual(typesInForm(492, 'sky'), ['grass', 'flying']);
  assert.deepEqual(['sandy', 'trash'].map((form) => typesInForm(413, form)?.[1]), ['ground', 'steel']);
  assert.equal(speciesData(speciesInForm(386, 'attack'))?.base.attack, 180);
  assert.equal(speciesData(speciesInForm(646, 'white'))?.base.spAttack, 170);
  assert.equal(spriteOf(speciesInForm(479, 'wash')), 'rotom-wash');
});

test('a form that only changes the look, or the type, takes everything else from its species', () => {
  const arceusTypes = POKEMON_TYPES.map((type) => speciesInForm(493, type));
  assert.equal(new Set(arceusTypes).size, 18, 'the Normal Arceus and seventeen more');
  assert.deepEqual(arceusTypes.map((id) => speciesData(id)?.types), POKEMON_TYPES.map((type) => [type]));
  const fireId = speciesInForm(493, 'fire');
  const fire = speciesData(fireId)!;
  assert.deepEqual([fire.name, fire.base, fire.abilities, dexNumber(fireId), spriteOf(fireId)], ['Arceus Tipo Fuego', speciesData(493)!.base, speciesData(493)!.abilities, 493, 'arceus-fire']);
  assert.deepEqual(speciesData(speciesInForm(773, 'water'))?.types, ['water']);
  assert.deepEqual(speciesData(speciesInForm(649, 'burn'))?.types, ['bug', 'steel'], 'a Drive changes the look and Techno Blast, not the type');
  const summer = speciesInForm(586, 'summer');
  assert.deepEqual([speciesData(summer)?.name, spriteOf(summer), lineage(summer)], ['Sawsbuck Forma Verano', 'sawsbuck-summer', [summer, speciesInForm(585, 'summer')]]);
  assert.ok(SPECIES_IDS.every((id) => !isCosmetic(id)) && isCosmetic(summer), 'rivals are drawn without them');
});

test('a form that changes name when it evolves keeps its line', () => {
  assert.equal(speciesInForm(745, 'own-tempo'), named('Lycanroc Forma Crepuscular'));
  assert.deepEqual(lineage(speciesInForm(745, 'own-tempo')), [speciesInForm(745, 'dusk'), speciesInForm(744, 'own-tempo')]);
});

test('a form that changes nothing a player can see or use is the regular one', () => {
  assert.deepEqual([speciesInForm(854, 'antique'), speciesInForm(855, 'antique'), speciesInForm(1012, 'artisan'), speciesInForm(1013, 'masterpiece')], [854, 855, 1012, 1013]);
});

test('a species whose female has stats of her own reads her as her own form, and the usual one as the male', () => {
  const female = named('Indeedee Hembra');
  assert.deepEqual([speciesOfGender(876, 'female'), speciesOfGender(876, 'male'), speciesOfGender(25, 'female')], [female, 876, 25]);
  const genders = (finalID: number) => new Set(Array.from({ length: 20 }, (_, index) => genderFor({ id: `mon-${index}`, finalID })));
  assert.deepEqual([genders(876), genders(female)], [new Set(['male']), new Set(['female'])]);
});

test('each form evolves along its own line: the regular one into the regular evolution, the regional one into its own', () => {
  assert.deepEqual(finalForms(52), [53], 'Meowth reaches Persian');
  assert.deepEqual(finalForms(named('Meowth de Alola')), [named('Persian de Alola')]);
  assert.deepEqual(finalForms(named('Meowth de Galar')), [863], 'Galarian Meowth reaches Perrserker');
  assert.deepEqual(finalForms(263), [264], 'Zigzagoon stops at Linoone');
  assert.deepEqual(finalForms(named('Zigzagoon de Galar')), [862], 'Galarian Zigzagoon reaches Obstagoon');
  assert.deepEqual(finalForms(194), [195], 'Wooper reaches Quagsire');
  assert.deepEqual(finalForms(named('Wooper de Paldea')), [980], 'Paldean Wooper reaches Clodsire');
  assert.deepEqual(finalForms(215), [461], 'Sneasel reaches Weavile');
  assert.deepEqual(finalForms(named('Sneasel de Hisui')), [903], 'Hisuian Sneasel reaches Sneasler');
  assert.deepEqual(finalForms(104).sort((a, b) => a - b), [105, named('Marowak de Alola')], 'Cubone may become either Marowak');
  assert.deepEqual(lineage(866), [866, named('Mr. Mime de Galar'), 439], 'Mr. Rime comes from the Galarian Mr. Mime');
  assert.deepEqual(finalForms(123).sort((a, b) => a - b), [212, 900], 'Scyther reaches Scizor and Kleavor');
  assert.deepEqual(finalForms(624), [983], 'Pawniard reaches Kingambit');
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

const COPIES = Array.from({ length: 20 }, (_, index) => `copy-${index + 1}`);

test('an unknown species gets the same normal-type stats every time, spread around the base of its rarity', () => {
  const unknown = species({ finalID: 4321, rarity: 'rare' });
  assert.deepEqual(unknown, { id: 4321, name: '#4321', sprite: '4321', types: ['normal'], floats: false, stats: { hp: 67, atk: 64, def: 68, satk: 75, sdef: 80, spd: 77 } });
  assert.deepEqual(species({ finalID: 3000, rarity: 'legendary' }).stats, { hp: 101, atk: 101, def: 97, satk: 85, sdef: 90, spd: 97 });
  const commons = Array.from({ length: 5000 - DEX_LIMIT }, (_, index) => species({ finalID: DEX_LIMIT + 1 + index }).stats);
  const spread = (key: keyof (typeof commons)[number]) => [Math.min(...commons.map((stats) => stats[key])), Math.max(...commons.map((stats) => stats[key]))];
  assert.deepEqual(spread('hp'), [41, 69]);
  for (const key of ['atk', 'def', 'satk', 'sdef'] as const) assert.deepEqual(spread(key), [39, 71], key);
  assert.deepEqual(spread('spd'), [37, 73]);
});

test('a species past the airborne list floats when it can have Levitate or is flying', () => {
  assert.equal(floats(330), true, 'Flygon can have Levitate');
  assert.equal(floats(164), true, 'Noctowl is flying');
  assert.equal(floats(152), false, 'Chikorita stands on the ground');
});

test('the family starts at the first stage and counts each evolution as one more stage', () => {
  assert.deepEqual(family(6), [{ id: 4, stage: 0 }, { id: 5, stage: 1 }, { id: 6, stage: 2 }]);
});

test('every ability a species lists is in the ability catalog', () => {
  for (let id = 1; id <= DEX_LIMIT; id++) {
    const data = speciesData(id);
    for (const key of [...data.abilities, ...(data.hiddenAbility ? [data.hiddenAbility] : [])]) assert.ok(knownAbility(key), `#${id}: ${key}`);
  }
});

test('a species offers its regular abilities first and its hidden one last', () => {
  assert.deepEqual(abilityOptions({ finalID: 11 }), [{ key: 'shed-skin', hidden: false }]);
  assert.deepEqual(abilityOptions({ finalID: 26 }), [{ key: 'static', hidden: false }, { key: 'lightning-rod', hidden: true }]);
});

test('an ability is usable only when the catalog knows it and it does something in battle', () => {
  assert.equal(usableAbility('guts'), true);
  assert.equal(usableAbility('not-an-ability'), false);
});

test('a move the entry learned some other way shows as other, and a move it already knows keeps its origin', () => {
  const origins = moveOrigins({ finalID: 26, learned: ['hydro-pump', 'thunder-shock', 'not-a-move'] });
  assert.deepEqual(origins.get('hydro-pump'), { origin: 'other', level: null });
  assert.equal(origins.get('thunder-shock').origin, 'level');
  assert.equal(origins.has('not-a-move'), false);
  assert.equal(moveOrigins({ finalID: 26 }).has('hydro-pump'), false);
});

test('a saved ability slot picks that regular ability, whatever the copy', () => {
  for (const id of COPIES) {
    assert.equal(abilityFor({ id, finalID: 16, abilitySlot: 1 }), 'keen-eye', id);
    assert.equal(abilityFor({ id, finalID: 16, abilitySlot: 2 }), 'tangled-feet', id);
  }
});

test('copies of a species without a saved ability roll their own, so they do not all match', () => {
  assert.deepEqual(new Set(COPIES.map((id) => abilityFor({ id, finalID: 16 }))), new Set(['keen-eye', 'tangled-feet']));
});

test('a Pokémon saved without an ability or a gender keeps the ones its id has always given it', () => {
  const firstCopies = COPIES.slice(0, 6);
  assert.deepEqual(firstCopies.map((id) => abilityFor({ id, finalID: 16 })), ['tangled-feet', 'keen-eye', 'tangled-feet', 'keen-eye', 'tangled-feet', 'keen-eye']);
  assert.deepEqual(firstCopies.map((id) => genderFor({ id, finalID: 1 })), ['male', 'female', 'male', 'male', 'male', 'male']);
  assert.deepEqual(firstCopies.map((id) => genderFor({ id, finalID: 25 })), ['female', 'female', 'female', 'female', 'male', 'male']);
});

test('a copy saved with an ability that does nothing gets one of the others, and copies spread over them', () => {
  const picks = COPIES.map((id) => abilityFor({ id, finalID: 19, ability: 'run-away' }));
  assert.deepEqual(new Set(picks), new Set(['guts', 'hustle']));
});

test('a stored gender holds unless the species allows only the other one', () => {
  for (const id of COPIES) {
    assert.equal(genderFor({ id, finalID: 29, gender: 'male' }), 'female', id);
    assert.equal(genderFor({ id, finalID: 1, gender: 'male' }), 'male', id);
    assert.equal(genderFor({ id, finalID: 1, gender: 'female' }), 'female', id);
  }
});

test('a chosen nature wins over the caught one only when it is a real nature', () => {
  assert.equal(natureFor({ nature: 'bold', natureChoice: 'timid' }), 'timid');
  assert.equal(natureFor({ nature: 'bold', natureChoice: 'not-a-nature' }), 'bold');
});

test('the special IVs count on their own, and a save without them copies the physical ones', () => {
  const bases = [100, 100, 100, 100, 100, 100];
  const physicalOnly = statsFor(bases, { hp: 31, atk: 31, def: 31, spd: 31 }, 50);
  assert.equal(physicalOnly.satk, physicalOnly.atk);
  assert.equal(physicalOnly.sdef, physicalOnly.def);
  const lowSpecial = statsFor(bases, { hp: 31, atk: 31, def: 31, satk: 0, sdef: 0, spd: 31 }, 50);
  assert.ok(lowSpecial.satk < lowSpecial.atk);
  assert.ok(lowSpecial.sdef < lowSpecial.def);
});

test('a cosmetic form keeps the types of its species unless it brings its own', () => {
  const typesOf = (dex: number, label: string) => cosmeticLooks(dex).find((look) => look.label.includes(label))?.types;
  assert.deepEqual(typesOf(586, 'Verano'), ['normal', 'grass']);
  assert.deepEqual(typesOf(493, 'Fuego'), ['fire']);
});

test('a cosmetic form is named after its species once', () => {
  assert.equal(speciesData(speciesInForm(25, 'rock-star'))?.name, 'Pikachu Roquera');
  assert.equal(speciesData(speciesInForm(586, 'summer'))?.name, 'Sawsbuck Forma Verano');
});

test('a cosmetic form evolves from the same form of the species before it', () => {
  for (const season of ['summer', 'autumn', 'winter']) assert.equal(speciesData(speciesInForm(586, season))?.evolvesFrom, speciesInForm(585, season), season);
  assert.equal(speciesData(speciesInForm(493, 'fire'))?.evolvesFrom, speciesData(493)?.evolvesFrom, 'Arceus evolves from nothing');
});

test('a cosmetic form floats only when its species does', () => {
  assert.equal(floats(speciesInForm(493, 'flying')), floats(493));
  assert.equal(floats(493), false);
});

test('a regional form is another Pokémon, while the breeds of one region and the other forms belong to their species', () => {
  const kind = (name: string) => distinctSpecies(speciesIdByName(name) as number);
  assert.notEqual(kind('Raichu de Alola'), kind('Raichu'));
  assert.notEqual(kind('Meowth de Alola'), kind('Meowth de Galar'));
  assert.notEqual(kind('Tauros de Paldea (Ardiente)'), kind('Tauros'));
  assert.equal(kind('Tauros de Paldea (Ardiente)'), speciesIdByName('Tauros de Paldea (Combatiente)'));
  assert.equal(kind('Pikachu Gorra Alola'), kind('Pikachu'));
  assert.equal(kind('Rotom Calor'), kind('Rotom'));
});

test('the costumed Pikachu are the only looks without a shiny of their own', () => {
  assert.deepEqual(cosmeticLooks(25).filter((look) => look.withoutShiny).map((look) => look.sprite).sort(), ['pikachu-belle', 'pikachu-cosplay', 'pikachu-libre', 'pikachu-phd', 'pikachu-pop-star', 'pikachu-rock-star']);
});

test('only a species that changes type with an item swaps forms, and it reaches all of its own', () => {
  const formsOf = (name: string) => swappableForms(speciesIdByName(name) as number);
  assert.equal(formsOf('Silvally').length, 18);
  assert.deepEqual(formsOf('Silvally Tipo Fuego'), formsOf('Silvally'));
  assert.deepEqual(formsOf('Pikachu'), []);
});

test('a species lists each evolution once, and a form lists the ones of its own line', () => {
  const evolutionsNamed = (name: string) => evolutionsOf(speciesIdByName(name) as number).map((id) => speciesData(id)?.name);
  assert.deepEqual(evolutionsNamed('Onix'), ['Steelix']);
  assert.deepEqual(evolutionsNamed('Meowth de Alola'), ['Persian de Alola']);
  assert.deepEqual(evolutionsNamed('Steelix'), []);
});
