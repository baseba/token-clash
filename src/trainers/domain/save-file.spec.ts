import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSave, stagesThatStandAlone, firstOfEachSpecies, carryChosen, evolvedGraduate } from './save-file.js';
import { speciesData, speciesIdByName, speciesInForm, speciesOfGender } from '../../catalog/domain/creatures.js';
import { DomainError } from '../../shared/domain/errors.js';
import { uniqueSpecies, uniqueVariants } from '../../catalog/domain/variant.js';
import { PROJECT_ROOT } from '../../shared/paths.js';

const text = readFileSync(join(PROJECT_ROOT, 'test', 'fixtures', 'export.json'), 'utf8');

test('reads an export: finished + active, skips released', () => {
  const { roster, totalTokens } = parseSave(text);
  assert.equal(roster.length, 4);
  assert.equal(totalTokens, 17100000000);
  assert.deepEqual(roster.map((e) => e.finalID), [3, 144, 405, 432]);
  const lux = roster.find((e) => e.finalID === 405);
  assert.deepEqual({ finalID: lux.finalID, shiny: lux.shiny, level: lux.level }, { finalID: 405, shiny: true, level: 100 });
  assert.deepEqual(lux.ivs, { hp: 31, atk: 23, def: 31, satk: 9, sdef: 13, spd: 27 });
  assert.deepEqual([lux.stage, lux.chainLen], [2, 3]);
  const active = roster.find((e) => e.active);
  assert.equal(active.finalID, 432);
  assert.deepEqual([active.stage, active.chainLen], [1, 2]);
  assert.equal(active.level, 92);
  const old = roster.find((e) => e.finalID === 144);
  assert.equal(old.level, 100);
  assert.deepEqual(old.ivs, { hp: 17, atk: 17, def: 17, satk: 17, sdef: 17, spd: 17 }, 'a save without IVs keeps the ones its id has always given it');
});

const graduate = (finalID: number, level = 100): any => ({ id: `grad-${finalID}`, finalID, baseID: finalID, rarity: 'common', shiny: false, level, ivs: { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 }, stage: 1, chainLen: 2 });

test('a graduate with several final forms keeps the one its id has always given it', () => {
  const eevee = (id: string) => evolvedGraduate({ ...graduate(133), id }, [133]).finalID;
  assert.deepEqual(['copy-1', 'copy-2', 'copy-3', 'copy-4', 'copy-5', 'copy-6'].map(eevee), [471, 196, 134, 470, 136, 700]);
});

test('a graduate at level 100 that ended its chain in PokeTokenBar takes the evolution later generations added', () => {
  const kingambit = evolvedGraduate(graduate(625), [624, 625]);
  assert.equal(kingambit.finalID, 983);
  assert.deepEqual([kingambit.stage, kingambit.chainLen], [2, 3]);
  assert.equal(kingambit.id, 'grad-625', 'it is the same Pokémon');
  assert.equal(evolvedGraduate(graduate(57), [56, 57]).finalID, 979, 'Primeape becomes Annihilape');
});

test('a Pokémon below level 100, mid chain, or already final stays as it is', () => {
  assert.equal(evolvedGraduate(graduate(625, 80), [624, 625]).finalID, 625);
  assert.equal(evolvedGraduate(graduate(624), [624, 625]).finalID, 624, 'Pawniard had not finished its chain');
  assert.equal(evolvedGraduate(graduate(3), [1, 2, 3]).finalID, 3);
  assert.equal(evolvedGraduate(graduate(625), null).finalID, 625, 'no chain in the save, no guess');
});

test('a graduate whose next evolution needs a regional form PokeTokenBar does not raise keeps its form', () => {
  const regular = [[264, [263, 264]], [83, [83]], [122, [439, 122]], [222, [222]], [211, [211]], [550, [550]]] as const;
  for (const [finalID, chain] of regular) assert.equal(evolvedGraduate(graduate(finalID), chain).finalID, finalID, `#${finalID}`);
});

test('a regional form in the save is read as its own species, along its own line', () => {
  const id = (name: string) => speciesIdByName(name) as number;
  const dex = [
    { id: 'aaaaaaaa-0000-0000-0000-000000000003', baseID: 263, finalID: 862, chainOrder: [263, 264, 862], form: 'galar', caughtAt: '2026-11-01T00:00:00Z', profile: { level: 100 } },
    { id: 'aaaaaaaa-0000-0000-0000-000000000004', baseID: 52, finalID: 53, chainOrder: [52, 53], form: 'alola', caughtAt: '2026-11-01T00:00:00Z', profile: { level: 100 } },
    { id: 'aaaaaaaa-0000-0000-0000-000000000005', baseID: 52, finalID: 53, chainOrder: [52, 53], caughtAt: '2026-11-01T00:00:00Z', profile: { level: 100 } },
    { id: 'aaaaaaaa-0000-0000-0000-000000000006', baseID: 555, finalID: 555, chainOrder: [554, 555], form: 'zen', caughtAt: '2026-11-01T00:00:00Z', profile: { level: 100 } },
  ];
  const active = { baseID: 172, pathIDs: [172, 25, 26], plannedPathIDs: [172, 25, 26], stageIndex: 1, form: 'alola', profile: { level: 30 } };
  const { roster } = parseSave(JSON.stringify({ format: 'poketokenbar.save', schema: 2, state: { dex, active } }));
  const byId = new Map(roster.map((entry) => [entry.id, entry]));
  const obstagoon = byId.get('aaaaaaaa-0000-0000-0000-000000000003')!;
  assert.deepEqual([obstagoon.finalID, obstagoon.baseID, obstagoon.stage, obstagoon.chainLen], [862, id('Zigzagoon de Galar'), 2, 3]);
  assert.deepEqual([byId.get('aaaaaaaa-0000-0000-0000-000000000004')!.finalID, byId.get('aaaaaaaa-0000-0000-0000-000000000004')!.baseID], [id('Persian de Alola'), id('Meowth de Alola')]);
  assert.equal(byId.get('aaaaaaaa-0000-0000-0000-000000000005')!.finalID, 53, 'no form, the regular Persian');
  assert.equal(byId.get('aaaaaaaa-0000-0000-0000-000000000006')!.finalID, id('Darmanitan'), 'a form that only shows up in battle is saved as the regular one');
  const pikachu = roster.find((entry) => entry.active)!;
  assert.deepEqual([pikachu.finalID, pikachu.stage, pikachu.chainLen], [25, 1, 3], 'an Alolan Pikachu is a Pikachu until it becomes the Alolan Raichu');
});

test('a Heat Rotom in the save keeps its form, next to a regular one', () => {
  const dex = [{ id: 'aaaaaaaa-0000-0000-0000-000000000007', baseID: 479, finalID: 479, chainOrder: [479], form: 'heat', caughtAt: '2026-11-01T00:00:00Z', profile: { level: 100 } }];
  const active = { baseID: 479, pathIDs: [479], plannedPathIDs: [479], stageIndex: 0, form: 'normal', profile: { level: 68 } };
  const { roster, duplicates } = parseSave(JSON.stringify({ format: 'poketokenbar.save', schema: 2, state: { dex, active } }));
  assert.deepEqual(roster.map((entry) => [entry.finalID, entry.level]), [[479, 68], [speciesIdByName('Rotom Calor'), 100]]);
  assert.deepEqual(duplicates, []);
});

const inForm = (finalID: number, form: string | null, gender: string, copy = 0) => ({ id: `${form}-${gender}-${finalID}-${copy}`, baseID: finalID, finalID, chainOrder: [finalID], form, caughtAt: `2026-11-0${copy + 1}T00:00:00Z`, profile: { level: 90, gender } });
const collectionOf = (dex: object[]) => parseSave(JSON.stringify({ format: 'poketokenbar.save', schema: 2, state: { dex } }));

test('every look of a species is kept apart, and only a second one of the same look is a duplicate', () => {
  const types = ['normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark', 'fairy'];
  const { roster, duplicates } = collectionOf([...types.map((type) => inForm(493, type, 'genderless')), inForm(493, 'fire', 'genderless', 1)]);
  assert.equal(roster.length, 18);
  assert.deepEqual(roster.map((entry) => speciesData(entry.finalID)?.types[0]).sort(), [...types].sort());
  assert.deepEqual(duplicates.map((entry) => entry.finalID), [speciesInForm(493, 'fire')]);
});

test('a male and a female that look different are both kept; when they look the same, one is a duplicate', () => {
  const pair = (finalID: number) => collectionOf([inForm(finalID, null, 'male'), inForm(finalID, null, 'female', 1)]);
  assert.deepEqual([pair(25).roster.length, pair(25).duplicates.length], [2, 0], 'the tail of a female Pikachu ends in a heart');
  assert.deepEqual([pair(1).roster.length, pair(1).duplicates.length], [1, 1], 'Bulbasaur looks the same');
  assert.deepEqual(pair(876).roster.map((entry) => entry.finalID), [876, speciesOfGender(876, 'female')], 'a female Indeedee has stats of her own');
});

test('reading a save evolves its graduates, but not the Pokémon still being raised', () => {
  const dex = [{ id: 'aaaaaaaa-0000-0000-0000-000000000001', baseID: 216, finalID: 217, chainOrder: [216, 217], caughtAt: '2026-11-01T00:00:00Z', profile: { level: 100 } }];
  const active = { baseID: 624, pathIDs: [624, 625], plannedPathIDs: [624, 625], stageIndex: 1, profile: { level: 100 } };
  const { roster } = parseSave(JSON.stringify({ format: 'poketokenbar.save', schema: 2, state: { dex, active } }));
  assert.deepEqual(roster.map((entry) => entry.finalID).sort((a, b) => a - b), [217, 625, 901], 'the Ursaluna was an Ursaring');
});

test('keeps every species of a full dex, normal and shiny, with no cap', () => {
  const dex = Array.from({ length: 1025 }, (_, i) => [false, true].map((isShiny) => ({ id: `mon-${i + 1}-${isShiny}`, baseID: i + 1, finalID: i + 1, isShiny, caughtAt: '2026-11-01T00:00:00Z' }))).flat();
  const { roster } = parseSave(JSON.stringify({ format: 'poketokenbar.save', schema: 2, state: { dex } }));
  assert.equal(new Set(roster.map((entry) => `${entry.finalID}:${entry.shiny}`)).size, 2050);
  assert.ok(roster.some((entry) => entry.finalID === 1025 && entry.shiny), 'the highest dex numbers are not cut first');
});

test('reads the raw live state file too', () => {
  const raw = JSON.stringify(JSON.parse(text).state);
  assert.equal(parseSave(raw).roster.length, 4);
});

test('drops personal fields', () => {
  const s = JSON.stringify(parseSave(text));
  assert.ok(!s.includes('Mac de prueba'));
});

test('keeps the ability and gender from the profile', () => {
  const { roster } = parseSave(text);
  const lux = roster.find((e) => e.finalID === 405);
  const venusaur = roster.find((e) => e.finalID === 3);
  assert.deepEqual([lux.ability, lux.abilitySlot, lux.gender], ['rivalry', 1, 'male']);
  assert.deepEqual([venusaur.ability, venusaur.gender], [null, null]);
});

test('rejects junk as an invalid request', () => {
  const invalidSave = (e: unknown) => e instanceof DomainError && e.kind === 'invalid';
  assert.throws(() => parseSave('nope'), invalidSave);
  assert.throws(() => parseSave('{"format":"other"}'), invalidSave);
  assert.throws(() => parseSave('{"dex":[]}'), invalidSave);
  assert.throws(() => parseSave('{"dex":[{"finalID":"x"}]}'), invalidSave);
});

test('keeps only the first caught of each species, ordered by Pokédex number', () => {
  const candidate = (id, finalID, caught): any => ({ entry: { id, finalID, gender: 'male' }, caught });
  const kept = firstOfEachSpecies([candidate('late', 25, Date.parse('2026-10-05')), candidate('bulba', 1, Date.parse('2026-10-09')), candidate('early', 25, Date.parse('2026-10-01')), candidate('raising', 25, Infinity), candidate('nodate-a', 7, Infinity), candidate('nodate-b', 7, Infinity)]);
  assert.deepEqual(kept.map((e) => e.id), ['bulba', 'nodate-a', 'early']);

  const twice = JSON.parse(text);
  twice.state.dex.push({ ...twice.state.dex[0], id: '99999999-2222-3333-4444-555555555555', caughtAt: '2026-11-01T00:00:00Z', profile: { gender: 'male' } });
  const { roster } = parseSave(JSON.stringify(twice));
  assert.equal(roster.filter((e) => e.finalID === 405).length, 1);
  assert.equal(roster.find((e) => e.finalID === 405).id, '0b51abcf-fbf7-4712-b832-2a93dd76cc7b');
});

test('a stored roster keeps only the first of each species', () => {
  const roster = [{ id: 'pika-1', finalID: 25 }, { id: 'bulba', finalID: 1 }, { id: 'pika-2', finalID: 25 }, { id: 'pika-3', finalID: 25 }];
  assert.deepEqual(uniqueSpecies(roster).map((e) => e.id), ['pika-1', 'bulba']);
});

test('a team slot held by a dropped repeat goes to the one that stays', () => {
  const before: any[] = [{ id: 'pika-1', finalID: 25, gender: 'male' }, { id: 'bulba', finalID: 1 }, { id: 'pika-2', finalID: 25, gender: 'male' }, { id: 'gone', finalID: 7 }];
  const after = uniqueSpecies(before).filter((e) => e.id !== 'gone');
  assert.deepEqual(carryChosen(['pika-2', 'bulba', 'gone'], before, after), ['pika-1', 'bulba']);
  assert.deepEqual(carryChosen(['pika-1', 'pika-2'], before, after), ['pika-1']);
});

test('a shiny and a plain one of the same species both stay in the collection', () => {
  const candidate = (id, finalID, shiny, caught): any => ({ entry: { id, finalID, shiny, gender: 'male' }, caught });
  const kept = firstOfEachSpecies([candidate('plain-late', 25, false, 5), candidate('shiny-late', 25, true, 6), candidate('plain-early', 25, false, 1), candidate('shiny-early', 25, true, 2)]);
  assert.deepEqual(kept.map((e) => e.id), ['plain-early', 'shiny-early']);
  const stored: any[] = [{ id: 'p1', finalID: 25 }, { id: 's1', finalID: 25, shiny: true }, { id: 'p2', finalID: 25 }, { id: 's2', finalID: 25, shiny: true }].map((entry) => ({ ...entry, gender: 'male' }));
  assert.deepEqual(uniqueVariants(stored).map((e) => e.id), ['p1', 's1']);
});

test('a team never carries the shiny and the plain one of a species together', () => {
  const roster: any[] = [{ id: 'p1', finalID: 25 }, { id: 's1', finalID: 25, shiny: true }, { id: 'b', finalID: 1 }];
  assert.deepEqual(carryChosen(['s1', 'b', 'p1'], roster, roster), ['s1', 'b']);
});

test('repeated copies of a species and variant are kept aside as duplicates, not in the roster', () => {
  const save = JSON.parse(text);
  const venusaur = save.state.dex.find((seen: { finalID: number }) => seen.finalID === 3);
  venusaur.caughtAt = '2024-01-01T00:00:00Z';
  const repeat = '22222222-2222-3333-4444-555555555555';
  const shiny = '33333333-2222-3333-4444-555555555555';
  save.state.dex.push({ ...venusaur, id: repeat, caughtAt: '2025-01-01T00:00:00Z' }, { ...venusaur, id: shiny, isShiny: true, caughtAt: '2025-01-02T00:00:00Z' });
  const { roster, duplicates } = parseSave(JSON.stringify(save));
  assert.ok(roster.some((e) => e.id === venusaur.id), 'the first one caught stays in the roster');
  assert.ok(roster.some((e) => e.id === shiny), 'a shiny is a different variant, not a repeat');
  assert.deepEqual(duplicates.map((d) => [d.id, d.finalID, d.shiny]), [[repeat, 3, false]]);
});

test('a save with no repeats has no duplicates', () => {
  assert.deepEqual(parseSave(text).duplicates, []);
});

test('a save that is not an object, or has no collection, says what is wrong', () => {
  const rejected = (message: RegExp) => (error: unknown) => error instanceof DomainError && error.kind === 'invalid' && message.test(error.message);
  assert.throws(() => parseSave('42'), rejected(/El archivo no es un save de PokeTokenBar/));
  assert.throws(() => parseSave('null'), rejected(/no es un save de PokeTokenBar/));
  assert.throws(() => parseSave('{"format":"poketokenbar.save","state":{}}'), rejected(/No encontré tu colección/));
  assert.throws(() => parseSave('{"settings":{"sound":true}}'), rejected(/No encontré tu colección/));
});

test('a save with only the Pokémon being raised has a roster of one', () => {
  const active = { baseID: 25, pathIDs: [172, 25, 26], stageIndex: 1, profile: { level: 40 } };
  const { roster } = parseSave(JSON.stringify({ format: 'poketokenbar.save', state: { active } }));
  assert.deepEqual(roster.map((entry) => [entry.finalID, entry.level, entry.active]), [[25, 40, true]]);
});

test('the moves set in the save become the moveset: distinct valid move keys, at most four', () => {
  const pikachu = (profile: object) => ({ id: 'aaaaaaaa-0000-0000-0000-000000000025', baseID: 25, finalID: 25, caughtAt: '2026-11-01T00:00:00Z', profile });
  const currentMoves = ['thunderbolt', 7, 'Bad Key', 'thunderbolt', 'quick-attack', 'tail-whip', 'growl', 'thunder-wave'];
  const [withMoves] = parseSave(JSON.stringify({ format: 'poketokenbar.save', state: { dex: [pikachu({ level: 50, currentMoves })] } })).roster;
  assert.deepEqual(withMoves.moveset, ['thunderbolt', 'quick-attack', 'tail-whip', 'growl']);
  const [withoutMoves] = parseSave(JSON.stringify({ format: 'poketokenbar.save', state: { dex: [pikachu({ level: 50, currentMoves: [7, 'Bad Key'] })] } })).roster;
  assert.ok(!('moveset' in withoutMoves));
});

test('a team slot of a Pokémon the old roster never had is dropped', () => {
  const roster: any[] = [{ id: 'bulba', finalID: 1 }];
  assert.deepEqual(carryChosen(['unknown', 'bulba'], roster, roster), ['bulba']);
});

const saveOf = (state: object) => JSON.stringify({ format: 'poketokenbar.save', schema: 2, state });
const pikachuId = 'aaaaaaaa-0000-0000-0000-000000000025';
const caught = (fields: object = {}) => ({ id: pikachuId, baseID: 25, finalID: 25, caughtAt: '2026-11-01T00:00:00Z', ...fields });
const rosterOf = (...dex: object[]) => parseSave(saveOf({ dex })).roster;
const only = (fields: object) => rosterOf(caught(fields))[0];
const rejected = (message: RegExp) => (error: unknown) => error instanceof DomainError && error.kind === 'invalid' && message.test(error.message);

test('a Pokémon keeps the rarity of the save, and an unknown one is common', () => {
  const rarities = ['common', 'uncommon', 'rare', 'legendary', 'mythic', 7];
  assert.deepEqual(rarities.map((rarity) => only({ rarity }).rarity), ['common', 'uncommon', 'rare', 'legendary', 'common', 'common']);
});

test('a Pokémon keeps the id of the save in lower case, and one without a usable id gets one from its place in the dex', () => {
  const upper = 'AAAAAAAA-0000-0000-0000-0000000000FF';
  const lower = upper.toLowerCase();
  assert.equal(only({ id: upper, profile: { instanceID: pikachuId } }).id, lower);
  assert.equal(only({ id: undefined, profile: { instanceID: upper } }).id, lower);
  assert.equal(only({ id: 12345678, profile: { instanceID: upper } }).id, lower, 'an id that is not text is skipped for the one in the profile');
  for (const id of ['zz-aaaaaaaa', 'aaaaaaaa-zz', 'short']) assert.equal(only({ id, profile: { instanceID: upper } }).id, 'dex-0-25', id);
  for (const profile of [{ instanceID: 12345678 }, { instanceID: 'nope' }, undefined]) assert.equal(only({ id: undefined, profile }).id, 'dex-0-25');
});

test('an ability is kept only when its key is a valid ability key', () => {
  assert.deepEqual(['static', 'Static', 'static!', 'lightning rod'].map((abilityName) => only({ profile: { abilityName } }).ability), ['static', null, null, null]);
});

test('ability slot and gender are kept only when the save has a valid one', () => {
  assert.deepEqual([1, 2, 3, 4, 0, '2'].map((abilitySlot) => only({ profile: { abilitySlot } }).abilitySlot), [1, 2, 3, null, null, null]);
  assert.deepEqual(['male', 'female', 'other'].map((gender) => only({ profile: { gender } }).gender), ['male', 'female', null]);
});

test('the nature of the save wins over the one in its profile, and an unknown one falls back to it', () => {
  assert.equal(only({ nature: 'jolly', profile: { nature: 'timid' } }).nature, 'jolly');
  assert.equal(only({ profile: { nature: 'timid' } }).nature, 'timid');
  assert.equal(only({ nature: 'sleepy', profile: { nature: 'timid' } }).nature, 'timid');
  assert.equal(only({ nature: 'sleepy' }).nature, null);
});

test('the moves a Pokémon learned are the valid move keys of the save, its current moves included, at most 120', () => {
  const moves = [{ name: 'iron-tail' }, { name: 'Thunder' }, { name: 'tackle!' }, { name: 7 }, 'quick-attack', {}, { name: 'a'.repeat(41) }];
  assert.deepEqual(only({ profile: { level: 50, moves, currentMoves: ['growl', 'iron-tail'] } }).learned, ['iron-tail', 'growl']);
  const many = Array.from({ length: 125 }, (_, i) => ({ name: `move-${i}` }));
  const learned = only({ profile: { level: 50, moves: many } }).learned;
  assert.deepEqual([learned.length, learned[0], learned.at(-1)], [120, 'move-0', 'move-119']);
});

test('the stage comes from where the Pokémon sits in its saved chain, and a chain that makes no sense gives none', () => {
  const stageOf = (chainOrder: unknown) => {
    const entry = only({ chainOrder, profile: { level: 50 } });
    return [entry.stage, entry.chainLen];
  };
  const nine = Array.from({ length: 9 }, (_, i) => i + 1);
  assert.deepEqual(stageOf([172, 25, 26]), [1, 3]);
  assert.deepEqual(stageOf([25]), [0, 1]);
  assert.deepEqual(stageOf([...nine, 25]), [9, 10]);
  assert.deepEqual(stageOf([...nine, 10, 25]), [undefined, undefined], 'more than ten stages');
  assert.deepEqual(stageOf([172, 26]), [undefined, undefined], 'the Pokémon is not in its chain');
  assert.deepEqual(stageOf([172, 'x', 25]), [undefined, undefined]);
});

test('a Pokédex number outside 1 to 5000 is not read, and a base outside it is the Pokémon itself', () => {
  const ids = ['aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003'];
  const roster = rosterOf(caught({ id: ids[0], finalID: 0 }), caught({ id: ids[1], finalID: 5001 }), caught({ id: ids[2], finalID: 5000, chainOrder: [5000] }));
  assert.deepEqual(roster.map((entry) => [entry.id, entry.finalID]), [[ids[2], 5000]]);
  const bases = [403, 1, 5000, 0, 5001, 1.5, 'x'];
  assert.deepEqual(bases.map((baseID) => only({ baseID }).baseID), [403, 1, 5000, 25, 25, 25, 25]);
});

test('a Pokémon listed twice with the same id is read once', () => {
  const roster = rosterOf(caught(), caught({ isShiny: true }));
  assert.deepEqual(roster.map((entry) => [entry.id, entry.shiny]), [[pikachuId, false]]);
});

test('a broken file says it is not JSON, and a file of another app says its format is unknown', () => {
  assert.throws(() => parseSave('nope'), rejected(/^El archivo no es JSON válido\.$/));
  assert.throws(() => parseSave('{"format":"other"}'), rejected(/^Formato de archivo desconocido\.$/));
  assert.throws(() => parseSave(saveOf({ dex: [caught({ releasedAt: '2026-10-01T00:00:00Z' })] })), rejected(/^Tu save no tiene Pokémon todavía/));
});

test('the Pokémon being raised takes its stage from the planned path when it is complete, or else from the path so far', () => {
  const raising = (fields: object) => parseSave(saveOf({ active: { baseID: 172, pathIDs: [172, 25], stageIndex: 1, profile: { level: 40 }, ...fields } })).roster[0];
  const stageOf = (fields: object) => {
    const entry = raising(fields);
    return [entry.finalID, entry.stage, entry.chainLen];
  };
  assert.deepEqual(stageOf({ plannedPathIDs: [172, 25, 26] }), [25, 1, 3]);
  assert.deepEqual(stageOf({}), [25, 1, 2]);
  assert.deepEqual(stageOf({ plannedPathIDs: [172] }), [25, 1, 2]);
  assert.deepEqual(stageOf({ plannedPathIDs: [172, 'x'] }), [25, undefined, undefined]);
  assert.deepEqual(stageOf({ stageIndex: 5 }), [25, 1, 2], 'a stage past the path is the last one');
  assert.equal(raising({}).id, 'active-172');
});

test('a Pokémon being raised with no readable species is skipped', () => {
  const roster = parseSave(saveOf({ dex: [caught()], active: { baseID: 172, pathIDs: ['x'], stageIndex: 0 } })).roster;
  assert.deepEqual(roster.map((entry) => [entry.id, entry.active]), [[pikachuId, undefined]]);
});

test('at most a thousand duplicates are kept', () => {
  const dex = Array.from({ length: 1002 }, (_, i) => caught({ id: undefined, profile: { gender: 'male' }, caughtAt: `2026-11-01T00:00:${String(i % 60).padStart(2, '0')}Z` }));
  const { roster, duplicates } = parseSave(saveOf({ dex }));
  assert.deepEqual([roster.length, duplicates.length], [1, 1000]);
});

test('the tokens used are a finite count from zero up to a quadrillion', () => {
  const tokensOf = (usedSinceInstall: string) => parseSave(`{"format":"poketokenbar.save","state":{"usedSinceInstall":${usedSinceInstall},"dex":[${JSON.stringify(caught())}]}}`).totalTokens;
  assert.deepEqual(['-5', '0', '"abc"', '1e999', '2e15', '1234'].map(tokensOf), [0, 0, 0, 0, 1e15, 1234]);
});

test('a graduate evolves along its own line: a regular Pikachu never into an Alolan Raichu, a Galarian Linoone into Obstagoon', () => {
  for (let index = 0; index < 20; index++) {
    const pikachu = { ...graduate(25), id: `aaaaaaaa-0000-0000-0000-0000000000${String(index).padStart(2, '0')}` };
    assert.equal(evolvedGraduate(pikachu, [172, 25]).finalID, 26);
  }
  const linoone = speciesIdByName('Linoone de Galar') as number;
  assert.equal(evolvedGraduate(graduate(linoone), [speciesIdByName('Zigzagoon de Galar'), linoone]).finalID, speciesIdByName('Obstagoon'));
});

test('a final Pokémon that ended its chain is returned as it was', () => {
  const venusaur = graduate(3);
  assert.equal(evolvedGraduate(venusaur, [1, 2, 3]), venusaur);
});

test('a plain Pokémon sorts before the shiny one of its species, whichever was caught first', () => {
  const candidate = (id: string, shiny: boolean | undefined, caughtAt: number): any => ({ entry: { id, finalID: 25, ...(shiny === undefined ? {} : { shiny }) }, caught: caughtAt });
  assert.deepEqual(firstOfEachSpecies([candidate('shiny', true, 1), candidate('plain', undefined, 2)]).map((entry) => entry.id), ['plain', 'shiny']);
});

test('a team slot keeps its own Pokémon even when the roster holds another of the same variant', () => {
  const roster: any[] = [{ id: 'a', finalID: 25 }, { id: 'b', finalID: 25 }];
  assert.deepEqual(carryChosen(['a'], roster, roster), ['a']);
});

test('a white-striped Basculin graduates into the Basculegion of its gender, whatever its id', () => {
  const basculin = speciesInForm(550, 'white-striped');
  for (let index = 0; index < 12; index++) {
    const id = `basculin-${index}`;
    assert.equal(evolvedGraduate({ ...graduate(basculin), id, gender: 'male' }, [basculin]).finalID, 902, id);
    assert.equal(evolvedGraduate({ ...graduate(basculin), id, gender: 'female' }, [basculin]).finalID, speciesInForm(902, 'female'), id);
  }
});

test('a regular Mime Jr. graduates into Mr. Mime, never into the Mr. Rime of the Galarian line', () => {
  for (let index = 0; index < 12; index++) assert.equal(evolvedGraduate({ ...graduate(439), id: `mime-${index}` }, [439]).finalID, 122, `${index}`);
});

test('whoever raised a Steelix also has its Onix, which is no spare to recycle', () => {
  const raised = (id: string, finalID: number, chainOrder: number[]) => ({ id, baseID: chainOrder[0], finalID, chainOrder, rarity: 'rare', isShiny: true, caughtAt: '2026-11-01T00:00:00Z', profile: { level: 100, currentMoves: ['iron-tail'] } });
  const steelix = 'aaaaaaaa-0000-0000-0000-000000000001';
  const electivire = 'aaaaaaaa-0000-0000-0000-000000000002';
  const twin = 'aaaaaaaa-0000-0000-0000-000000000003';
  const dex = [raised(steelix, 208, [95, 208]), raised(electivire, 466, [239, 125, 466]), raised(twin, 208, [95, 208])];
  const { roster, duplicates } = parseSave(JSON.stringify({ dex, usedSinceInstall: 1 }));
  assert.deepEqual(roster.map((entry) => [entry.id, entry.finalID]), [[`${steelix}-95`, 95], [`${electivire}-125`, 125], [steelix, 208], [electivire, 466]]);
  assert.deepEqual([roster[0].shiny, roster[0].learned, roster[0].moveset, roster[0].stage], [true, [], undefined, 0], 'it keeps its color, not the moves of the evolution');
  assert.equal(duplicates.length, 1, 'only the second Steelix');
  assert.deepEqual(stagesThatStandAlone(roster[2]).map((entry) => entry.finalID), [95], 'the Steelix itself is not one of its earlier stages');
});

test('an Onix of its own stays over the one a Steelix raised earlier brings', () => {
  const caught = (id: string, finalID: number, caughtAt: string) => ({ id, baseID: 95, finalID, chainOrder: [95, 208], rarity: 'rare', caughtAt, profile: { level: 50 } });
  const steelix = 'aaaaaaaa-0000-0000-0000-000000000001';
  const onix = 'aaaaaaaa-0000-0000-0000-000000000002';
  const { roster } = parseSave(JSON.stringify({ dex: [caught(steelix, 208, '2026-11-01T00:00:00Z'), caught(onix, 95, '2026-11-02T00:00:00Z')], usedSinceInstall: 1 }));
  assert.deepEqual(roster.map((entry) => entry.id), [onix, steelix]);
});
