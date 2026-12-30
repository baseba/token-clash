import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speciesData } from '../../catalog/domain/creatures.js';
import { isLegendary } from '../../catalog/domain/pokedex.js';
import type { RosterEntry } from '../../catalog/domain/roster-entry.js';
import { eternamaxSuccessor, SUCCESSOR_LEGENDARIES } from './eternamax.js';
import { parseSave } from './save-file.js';
import { Trainer } from './trainer.js';

const ETERNATUS = 890;
const ETERNAMAX = 10190;
const ID = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
const GIVEN_TO_ID = 721;

const saved = (id: string, dex: number, extra: object = {}) => ({ id, baseID: dex, finalID: dex, chainOrder: [dex], rarity: 'legendary', caughtAt: '2026-11-01T00:00:00Z', profile: { level: 100, abilityName: 'pressure', ivs: { hp: 31, attack: 1, defense: 2, specialAttack: 3, specialDefense: 4, speed: 5 }, moves: [{ name: 'cross-poison' }] }, ...extra });
const eternamax = (id = ID, extra: object = {}) => saved(id, ETERNATUS, { form: 'eternamax', ...extra });
const parse = (dex: object[], active?: object) => parseSave(JSON.stringify({ format: 'poketokenbar.save', schema: 2, state: { dex, active } }));
const speciesOf = (roster: RosterEntry[]) => Object.fromEntries(roster.map((entry) => [entry.id, entry.finalID]));
const original = saved('aaaaaaaa-0000-0000-0000-000000000001', ETERNATUS);

const stored = (id: string, finalID: number, extra: Partial<RosterEntry> = {}): RosterEntry => ({ id, finalID, baseID: finalID, rarity: 'legendary', shiny: false, level: 100, ivs: { hp: 31, atk: 1, def: 2, satk: 3, sdef: 4, spd: 5 }, ability: 'pressure', learned: ['cross-poison'], stage: 0, chainLen: 1, ...extra });
const holding = (roster: RosterEntry[], extra: object = {}) => Trainer.restore({ id: 't1', name: 'Ana', tokenHash: 'h', roster, team: roster.map((entry) => entry.id), wins: 0, losses: 0, totalTokens: 0, createdAt: 0, ...extra });

test('Eternamax is out of the catalog and every legendary that can replace it is a single-stage one in it', () => {
  assert.equal(speciesData(ETERNAMAX), null);
  assert.ok(SUCCESSOR_LEGENDARIES.every((id) => isLegendary(id) && speciesData(id)?.chainLen === 1 && id !== ETERNATUS));
  assert.equal(new Set(SUCCESSOR_LEGENDARIES).size, SUCCESSOR_LEGENDARIES.length);
});

test('a save with only the Eternamax gets the original, with everything it knew', () => {
  const [entry] = parse([eternamax()]).roster;
  assert.deepEqual([entry.id, entry.finalID, entry.baseID, entry.ability, entry.learned], [ID, ETERNATUS, ETERNATUS, 'pressure', ['cross-poison']]);
});

test('a save with both gets a legendary it did not have, with the same IVs and none of the moves of Eternatus', () => {
  const { roster, duplicates } = parse([original, eternamax(ID, { isShiny: true })]);
  assert.deepEqual(speciesOf(roster), { [original.id]: ETERNATUS, [ID]: GIVEN_TO_ID });
  const given = roster.find((entry) => entry.id === ID)!;
  assert.deepEqual([given.baseID, given.shiny, given.level, given.ivs, given.learned, given.ability], [GIVEN_TO_ID, true, 100, { hp: 31, atk: 1, def: 2, satk: 3, sdef: 4, spd: 5 }, undefined, undefined]);
  assert.deepEqual(duplicates, []);
});

test('the legendary given does not change when others are caught later, and is never one already owned', () => {
  const others = SUCCESSOR_LEGENDARIES.filter((id) => id !== GIVEN_TO_ID).map((id) => ({ id: `m${id}`, finalID: id, rarity: 'legendary' as const }));
  const both = [{ id: 'o', finalID: ETERNATUS, rarity: 'legendary' as const }, { id: ID, finalID: ETERNAMAX, rarity: 'legendary' as const }];
  assert.equal(eternamaxSuccessor([...both, ...others]), GIVEN_TO_ID);
  const taken = { id: 'x', finalID: GIVEN_TO_ID, rarity: 'legendary' as const };
  assert.notEqual(eternamaxSuccessor([...both, taken]), GIVEN_TO_ID);
  assert.equal(eternamaxSuccessor([...both, taken, ...others]), ETERNATUS, 'with every legendary owned, only the original is left');
});

test('the Eternamax being raised is replaced too', () => {
  const active = { baseID: ETERNATUS, pathIDs: [ETERNATUS], stageIndex: 0, form: 'eternamax', rarity: 'legendary', profile: { level: 40, instanceID: ID } };
  const raised = parse([original], active).roster.find((entry) => entry.active)!;
  assert.deepEqual([raised.finalID, raised.level], [GIVEN_TO_ID, 40]);
});

test('a stored trainer ends up with the same Pokémon the next save brings, and keeps its team', () => {
  const trainer = holding([stored(original.id, ETERNATUS), stored(ID, ETERNAMAX, { moveset: ['cross-poison'], nickname: 'Max' })]);
  assert.equal(trainer.replaceEternamax(), true);
  assert.deepEqual(speciesOf(trainer.roster), speciesOf(parse([original, eternamax()]).roster));
  assert.deepEqual([trainer.entry(ID).moveset, trainer.entry(ID).nickname], [undefined, 'Max']);
  assert.deepEqual(trainer.team, [original.id, ID]);
  assert.equal(trainer.replaceEternamax(), false);
});

test('a stored trainer without the original gets it, and its repeated and recycled ones follow', () => {
  const repeated = { id: 'r1', finalID: ETERNAMAX, rarity: 'legendary', shiny: false, level: 100 };
  const trainer = holding([stored(ID, ETERNAMAX)], { duplicates: [repeated], recycled: [{ ...repeated, tokens: 600_000_000, at: 1 }] });
  assert.equal(trainer.replaceEternamax(), true);
  assert.deepEqual([trainer.entry(ID).finalID, trainer.duplicates?.[0].finalID, trainer.recycled?.[0].finalID], [ETERNATUS, ETERNATUS, ETERNATUS]);
  assert.equal(trainer.recycledTokens, 600_000_000);
  assert.equal(holding([stored(original.id, ETERNATUS)]).replaceEternamax(), false);
});

test('only an Eternatus is read as Eternamax, whatever form another species says it has', () => {
  assert.deepEqual(parse([saved(ID, 144, { form: 'eternamax' })]).roster.map((entry) => entry.finalID), [144]);
});

test('the legendary given depends only on the Eternamax, not on the order of the save nor on the ids of the rest', () => {
  const owned = (id: string, finalID: number) => ({ id, finalID, rarity: 'legendary' as const });
  const first = owned(ID, ETERNAMAX);
  const second = owned('9f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b91', ETERNAMAX);
  const before = owned('00000000-0000-0000-0000-000000000000', ETERNATUS);
  assert.equal(eternamaxSuccessor([before, first]), GIVEN_TO_ID);
  assert.equal(eternamaxSuccessor([before, first, second]), GIVEN_TO_ID);
  assert.equal(eternamaxSuccessor([before, second, first]), GIVEN_TO_ID);
  assert.notEqual(eternamaxSuccessor([before, second]), GIVEN_TO_ID, 'the other id alone gives another legendary');
});

test('a stored trainer never gets a legendary it only has among its repeated ones', () => {
  const repeated = { id: 'r1', finalID: GIVEN_TO_ID, rarity: 'legendary', shiny: false, level: 100 };
  const trainer = holding([stored(original.id, ETERNATUS), stored(ID, ETERNAMAX)], { duplicates: [repeated] });
  trainer.replaceEternamax();
  assert.ok(![GIVEN_TO_ID, ETERNATUS, ETERNAMAX].includes(trainer.entry(ID).finalID));
});
