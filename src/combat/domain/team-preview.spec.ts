import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPreview, pick, previewView, chosenEntries, fillMissing, previewReady } from './team-preview.js';
import { DomainError } from '../../shared/domain/errors.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (finalID, n): any => ({ id: `m${finalID}-${n}`, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV });
const party = (n) => [25, 6, 9, 3, 143, 94].slice(0, n).map((id, i) => mon(id, i));
const preview = () => createPreview({ sides: [{ trainerId: 'a', name: 'Ana', entries: party(6) }, { trainerId: 'b', name: 'Beto', entries: party(6) }] });

test('players see only names and types of the rival party and never its picks before the reveal', () => {
  const p = preview();
  pick(p, 1, [2, 0, 1]);
  const ana: any = previewView(p, 0);
  assert.ok(ana.sides[1].party.every((f) => !f.moves && !f.stats));
  assert.equal(ana.sides[1].picks, null);
  assert.ok(ana.sides[0].party.every((f) => f.moves && f.stats));
});

test('spectators see both parties in full and the picks once revealed; players never see the rival picks', () => {
  const p = preview();
  pick(p, 0, [0, 1, 2]);
  const watcher: any = previewView(p, null);
  assert.ok(watcher.sides.every((side) => side.party.every((f) => f.moves && f.stats)));
  assert.deepEqual(watcher.sides.map((s) => s.picks), [null, null]);
  pick(p, 1, [5, 4, 3]);
  p.revealed = true;
  assert.deepEqual(previewView(p, null).sides.map((s) => s.picks), [[0, 1, 2], [5, 4, 3]]);
  assert.equal(previewView(p, 0).sides[1].picks, null);
  assert.deepEqual(previewView(p, 0).sides[0].picks, [0, 1, 2]);
});

test('only spectators see what each player is selecting before they confirm', () => {
  const p = preview();
  p.sides[0].draft = [3, 1];
  assert.deepEqual(previewView(p, null).sides[0].draft, [3, 1]);
  assert.equal(previewView(p, 1).sides[0].draft, null);
  pick(p, 0, [3, 1, 0]);
  assert.deepEqual(previewView(p, null).sides[0].locked, [3, 1, 0]);
  assert.equal(previewView(p, 1).sides[0].locked, null);
  assert.equal(previewView(p, 1).sides[0].picks, null);
});

test('the chosen team is the picked entries in pick order, and asking before picking is a conflict', () => {
  const teamPreview = preview();
  assert.throws(() => chosenEntries(teamPreview, 0), (error) => error instanceof DomainError && error.kind === 'conflict');
  pick(teamPreview, 0, [4, 0, 2]);
  assert.deepEqual(chosenEntries(teamPreview, 0).map((entry) => entry.finalID), [143, 25, 9]);
});

test('each side picks the number the preview asks for, three unless told otherwise', () => {
  const sides = [{ trainerId: 'a', name: 'Ana', entries: party(6) }, { trainerId: 'b', name: 'Beto', entries: party(3) }];
  assert.deepEqual(previewView(createPreview({ sides })).sides.map((side) => side.needed), [3, 3]);
  const doubles = createPreview({ sides, picks: 4 });
  assert.deepEqual(previewView(doubles).sides.map((side) => side.needed), [4, 3]);
  assert.throws(() => pick(doubles, 0, [0, 1, 2]), DomainError);
  pick(doubles, 0, [5, 0, 1, 2]);
  assert.deepEqual(chosenEntries(doubles, 0).map((entry) => entry.id), [5, 0, 1, 2].map((i) => party(6)[i].id));
  const duo = createPreview({ sides, picks: 2 });
  assert.deepEqual(previewView(duo).sides.map((side) => side.needed), [2, 2]);
});

const duoPreview = () =>
  createPreview({
    picks: 2,
    sides: [
      { trainerId: 'a', name: 'Ana', entries: party(6), side: 0, needed: 2 },
      { trainerId: 'b', name: 'Beto', entries: party(6), side: 1, needed: 2 },
      { trainerId: 'c', name: 'Caro', entries: party(6), side: 0, needed: 2 },
      { trainerId: 'ai', name: 'IA', entries: party(6), side: 1, needed: 4 },
    ],
  });

test('a duo partner sees the partner\'s whole party and draft, and the rivals only as cards', () => {
  const p = duoPreview();
  p.sides[2].draft = [4];
  p.sides[1].draft = [0];
  const ana: any = previewView(p, 0);
  assert.deepEqual(ana.sides.map((side) => side.partner ?? false), [false, false, true, false]);
  assert.deepEqual(ana.sides.map((side) => side.side), [0, 1, 0, 1]);
  assert.ok(ana.sides[2].party.every((f) => f.moves && f.stats));
  assert.deepEqual([ana.sides[2].draft, ana.sides[1].draft, ana.sides[3].draft], [[4], null, null]);
  assert.ok([1, 3].every((seat) => ana.sides[seat].party.every((f) => !f.moves && !f.stats)));
  pick(p, 2, [4, 5]);
  assert.deepEqual([previewView(p, 0).sides[2].locked, previewView(p, 0).sides[2].picks], [[4, 5], null]);
  assert.equal(previewView(p, 1).sides[2].locked, null);
});

test('each seat picks its own count: two per duo player, four for a seat alone on its side', () => {
  const p = duoPreview();
  assert.deepEqual(previewView(p, null).sides.map((side) => side.needed), [2, 2, 2, 4]);
  assert.throws(() => pick(p, 3, [0, 1]), DomainError);
  pick(p, 3, [0, 1, 2, 3]);
  assert.equal(chosenEntries(p, 3).length, 4);
});

test('a preview with one seat per side shows the same keys whether or not it knows the sides', () => {
  const plain = preview();
  const sided = createPreview({ sides: [{ trainerId: 'a', name: 'Ana', entries: party(6), side: 0 }, { trainerId: 'b', name: 'Beto', entries: party(6), side: 1 }] });
  for (const viewer of [0, 1, null]) assert.deepEqual(previewView(sided, viewer), previewView(plain, viewer));
});

const scripted = (values: number[]) => {
  let next = 0;
  return () => values[next++ % values.length];
};

test('the sides that did not pick in time get a random draw each, and a side that picked keeps its team', () => {
  const both = preview();
  fillMissing(both, scripted([0, 0.5, 0.99, 0.25, 0.75, 0.4]));
  assert.deepEqual(both.sides.map((side) => side.picks), [[4, 1, 5], [1, 4, 3]]);
  const late = preview();
  pick(late, 0, [0, 1, 2]);
  fillMissing(late, scripted([0, 0.5, 0.99, 0.25, 0.75, 0.4]));
  assert.deepEqual(late.sides.map((side) => side.picks), [[0, 1, 2], [4, 1, 5]]);
});

test('the preview is ready only once every side has picked', () => {
  const teamPreview = preview();
  assert.equal(previewReady(teamPreview), false);
  pick(teamPreview, 0, [0, 1, 2]);
  assert.equal(previewReady(teamPreview), false);
  pick(teamPreview, 1, [3, 4, 5]);
  assert.equal(previewReady(teamPreview), true);
});

test('a side that already picked cannot pick again', () => {
  const teamPreview = preview();
  pick(teamPreview, 0, [0, 1, 2]);
  assert.throws(() => pick(teamPreview, 0, [3, 4, 5]), (error) => error instanceof DomainError && error.kind === 'conflict' && error.message === 'Ya elegiste tu equipo.');
  assert.deepEqual(teamPreview.sides[0].picks, [0, 1, 2]);
});

test('a side brings at most six Pokémon to the preview', () => {
  const seven = [...party(6), mon(130, 6)];
  const teamPreview = createPreview({ sides: [{ trainerId: 'a', name: 'Ana', entries: seven }, { trainerId: 'b', name: 'Beto', entries: party(6) }] });
  assert.deepEqual(teamPreview.sides[0].entries, seven.slice(0, 6));
});

test('a pick must name as many different Pokémon of the party as the preview asks for', () => {
  const teamPreview = preview();
  for (const picks of [[0, 1], [0, 1, 2, 3], [0, 0, 1], [0, 1, 2, 2], [0, 1, 6], [-1, 0, 1], [0.5, 1, 2], [0, 1, 9]])
    assert.throws(() => pick(teamPreview, 0, picks), /Elige 3 Pokémon distintos\./, JSON.stringify(picks));
  assert.equal(teamPreview.sides[0].picks, null);
  pick(teamPreview, 0, [5, 0, 3]);
  assert.deepEqual(teamPreview.sides[0].picks, [5, 0, 3]);
});

test('asking for the chosen team before picking says the team is still missing', () => {
  assert.throws(() => chosenEntries(preview(), 0), /Todavía falta elegir el equipo\./);
});

test('a spectator sees an empty draft for a side still choosing, and no side as a partner', () => {
  const view = previewView(preview(), null);
  assert.deepEqual(view.sides.map((side) => side.draft), [[], []]);
  assert.ok(view.sides.every((side) => !('partner' in side)));
});

test('each side shows its trainer avatar and frame when it has them', () => {
  const teamPreview = createPreview({ sides: [{ trainerId: 'a', name: 'Ana', avatar: 'red', frame: 'gold', entries: party(6) }, { trainerId: 'b', name: 'Beto', entries: party(6) }] });
  assert.deepEqual(previewView(teamPreview, null).sides.map((side) => [side.avatar, side.frame]), [['red', 'gold'], [null, null]]);
});
