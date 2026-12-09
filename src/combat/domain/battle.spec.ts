import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSave } from '../../trainers/domain/save-file.js';
import { createBattle, submit, autoAction, forfeit, needsAction, validActions, publicState } from './battle.js';
import { shownTarget } from './engine/fighter-view.js';
import { species, speciesData, effectiveness, learnedMoves, statsFor } from '../../catalog/domain/creatures.js';
import { rng } from '../../shared/domain/random.js';
import { BATTLE_LEVEL, defaultMoveset, validMoveset, movesetFor, buildFighter } from './fighter.js';
import { moveData } from './moves.js';
import { catalogFile } from '../../catalog/domain/data-file.js';
import { PROJECT_ROOT } from '../../shared/paths.js';
import { join } from 'node:path';

const { roster } = parseSave(readFileSync(join(PROJECT_ROOT, 'test', 'fixtures', 'export.json'), 'utf8'));

test('species are deterministic and sprited by dex number', () => {
  const e = (finalID): any => ({ finalID, baseID: 403, rarity: 'common', stage: 2, chainLen: 3 });
  assert.deepEqual(species(e(405)), species(e(405)));
  assert.equal(species(e(405)).sprite, '405');
  for (const f of roster) assert.match(species(f).sprite, /^[0-9]+$/);
  assert.equal(effectiveness('fire', ['grass']), 2);
  assert.equal(effectiveness('fire', ['water']), 0.5);
  assert.equal(effectiveness('fire', ['grass', 'steel']), 4);
  assert.equal(effectiveness('ground', ['flying']), 0);
  assert.equal(effectiveness(null, ['fire']), 1);
});

test('name, sprite, types and stats come straight from PokeAPI', () => {
  const e = (finalID, extra = {}): any => ({ finalID, baseID: finalID, rarity: 'common', ...extra });
  assert.deepEqual(speciesData(4).types, ['fire']);
  const sp = species(e(4, { stage: 0, chainLen: 3 }));
  assert.deepEqual(sp.types, ['fire']);
  assert.deepEqual(sp.stats, { hp: 39, atk: 52, def: 43, satk: 60, sdef: 50, spd: 65 });
  assert.equal(sp.name, speciesData(4).name);
  assert.equal(sp.sprite, '4');
  assert.deepEqual(speciesData(1).types, ['grass', 'poison']);
  assert.deepEqual(speciesData(16).types, ['normal', 'flying']);
  const unknown = species(e(4999));
  assert.equal(speciesData(4999), null);
  assert.ok(unknown.name && unknown.stats.hp > 0);
  assert.deepEqual(unknown.types, ['normal']);
  assert.equal(unknown.sprite, '4999');
});

function play(seed) {
  const b = createBattle({
    id: 't',
    random: rng(seed),
    sides: [
      { trainerId: 'a', name: 'A', entries: roster.slice(0, 3) },
      { trainerId: 'b', name: 'B', entries: roster.slice(1, 4) },
    ],
  });
  let guard = 0;
  while (b.status === 'active' && guard++ < 500) {
    for (const s of [0, 1]) if (needsAction(b, s)) submit(b, s, autoAction(b, s));
  }
  return b;
}

test('battles always finish, with a winner or a double knock out', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const b = play(seed);
    assert.equal(b.status, 'finished', `seed ${seed}`);
    assert.ok([0, 1, null].includes(b.winner));
    assert.ok(b.turn < 60, `seed ${seed} took ${b.turn} turns`);
  }
});

test('rejects invalid actions and waits for both sides', () => {
  const b = play(0);
  const fresh = createBattle({ id: 'x', random: rng(3), sides: [{ trainerId: 'a', name: 'A', entries: roster }, { trainerId: 'b', name: 'B', entries: roster }] });
  assert.throws(() => submit(fresh, 0, { type: 'move', move: 9 }));
  assert.throws(() => submit(fresh, 0, { type: 'switch', to: 0 }));
  assert.equal(submit(fresh, 0, { type: 'move', move: 0 }), null);
  assert.deepEqual(validActions(fresh, 0), []);
  const ev = submit(fresh, 1, { type: 'switch', to: 1 });
  assert.equal(ev[0].type, 'turn');
  assert.equal(ev[1].type, 'switch');
  assert.ok(b);
});

test('events say who acts first and why, and whom a switch replaces', () => {
  const b = createBattle({ id: 'o', random: rng(7), sides: [{ trainerId: 'a', name: 'A', entries: roster }, { trainerId: 'b', name: 'B', entries: roster.slice(1) }] });
  submit(b, 0, { type: 'move', move: 0 });
  const ev = submit(b, 1, { type: 'move', move: 0 });
  const moves = ev.filter((e) => e.type === 'move');
  assert.ok(['priority', 'speed', 'tie'].includes(moves[0].why as string));
  assert.equal(moves[1]?.why, undefined);
  for (const e of ev.filter((x) => x.type === 'damage')) assert.notEqual(e.side, (ev[ev.indexOf(e) - 1] as { side: number }).side);

  const c = createBattle({ id: 's', random: rng(2), sides: [{ trainerId: 'a', name: 'A', entries: roster }, { trainerId: 'b', name: 'B', entries: roster }] });
  submit(c, 0, { type: 'switch', to: 1 });
  const sw = submit(c, 1, { type: 'switch', to: 2 }).filter((e) => e.type === 'switch');
  assert.equal(sw[0].from, c.sides[0].team[0].name);
  assert.equal(sw[0].forced, false);
  assert.equal(sw[1].name, c.sides[1].team[2].name);
});

test('moves come from every way the Pokémon can learn them: the latest four by level by default, any four the player picks', () => {
  const charmander: any = { id: 'c', finalID: 4, level: 30, rarity: 'common', ivs: { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 } };
  const pool = learnedMoves(charmander);
  const data = speciesData(4);
  for (const id of [...data.learnset.map(([key]) => key), ...Object.values(data.teachable).flat()]) assert.ok(pool.includes(id), id);
  assert.ok(pool.includes('flamethrower'));
  assert.ok(!pool.includes('hydro-pump'));
  const reached = data.learnset.filter(([, lvl]) => lvl <= BATTLE_LEVEL).map(([id]) => id).filter((id) => moveData(id).supported);
  const def = defaultMoveset(charmander);
  assert.equal(def.length, 4);
  assert.deepEqual(def, reached.slice(-4));

  assert.ok(validMoveset(charmander, ['ember', 'scratch']));
  assert.ok(validMoveset(charmander, ['flamethrower']));
  assert.ok(validMoveset({ finalID: 26, level: 5 }, ['thunder', 'nasty-plot', 'charm', 'thunderbolt']), 'Raichu carries what Pichu and Pikachu learn');
  assert.ok(!validMoveset(charmander, ['hydro-pump']));
  assert.ok(!validMoveset(charmander, ['ember', 'ember']));
  assert.ok(!validMoveset(charmander, ['ember', 'scratch', 'growl', 'smokescreen', 'dragon-rage']));
  assert.deepEqual(movesetFor({ ...charmander, moveset: ['ember', 'scratch'] }), ['ember', 'scratch']);
  const swapped = movesetFor({ ...charmander, moveset: ['hydro-pump'] });
  assert.equal(swapped.length, 1);
  assert.ok(validMoveset(charmander, swapped));
  assert.ok(learnedMoves({ ...charmander, learned: ['hydro-pump'] }).includes('hydro-pump'));

  const f = buildFighter({ ...charmander, moveset: ['ember', 'growl'] });
  assert.deepEqual(f.moves.map((m) => [m.key, m.name, m.pp]), [['ember', 'Ascuas', 25], ['growl', 'Gruñido', 40]]);
});

test('stats follow the real formula, with the nature boosting one stat and lowering another', () => {
  const iv = { hp: 31, atk: 31, def: 31, satk: 31, sdef: 31, spd: 31 };
  const base = [78, 84, 78, 109, 85, 100];
  const neutral = statsFor(base, iv, 50);
  assert.deepEqual(neutral, { hp: 153, atk: 104, def: 98, satk: 129, sdef: 105, spd: 120 });
  const modest = statsFor(base, iv, 50, 'modest');
  assert.equal(modest.satk, Math.floor(129 * 1.1));
  assert.equal(modest.atk, Math.floor(104 * 0.9));
});

test('Barrera sube dos niveles la Defensa y su descripción no dice que no se puede usar', () => {
  const iv = { hp: 15, atk: 15, def: 15, spd: 15 };
  const mime: any = { id: 'm', finalID: 122, baseID: 122, rarity: 'rare', level: 50, ivs: iv, moveset: ['barrier'] };
  const foe: any = { id: 'f', finalID: 68, baseID: 66, rarity: 'rare', level: 50, ivs: iv, moveset: ['body-slam'] };
  const b = createBattle({ id: 'x', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mime] }, { trainerId: 'b', name: 'B', entries: [foe] }] });
  submit(b, 0, { type: 'move', move: 0 });
  const events = submit(b, 1, { type: 'move', move: 0 });
  assert.ok(events.some((e) => e.type === 'boost' && e.side === 0 && e.stat === 'def' && e.by === 2));
  assert.ok(moveData('barrier').supported);
  const movedex = JSON.parse(readFileSync(catalogFile('movedex.json'), 'utf8'));
  assert.deepEqual(Object.keys(movedex).filter((id) => /no se puede usar/i.test(movedex[id].desc)), []);
});

test('a non-ghost Curse is shown on its user, a ghost Curse on the foe', () => {
  assert.equal(shownTarget({ types: ['normal'] }, 'curse', 'foe'), 'self');
  assert.equal(shownTarget({ types: ['ghost', 'poison'] }, 'curse', 'foe'), 'foe');
  assert.equal(shownTarget({ types: ['normal'] }, 'tackle', 'foe'), 'foe');
});

test('a side that forfeits loses at once, and a finished battle cannot be forfeited', () => {
  const b = createBattle({ id: 'f', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: roster.slice(0, 3) }, { trainerId: 'b', name: 'B', entries: roster.slice(1, 4) }] });
  submit(b, 0, autoAction(b, 0));
  const events = forfeit(b, 0);
  assert.deepEqual(events, [{ type: 'end', winner: 1, reason: 'forfeit' }]);
  assert.equal(b.status, 'finished');
  assert.equal(b.winner, 1);
  assert.equal(b.sides[0].slots[0].action, null);
  assert.throws(() => forfeit(b, 1), /ya terminó/);
});

test('each side throws its own Poké Ball, and every viewer sees both', () => {
  const b = createBattle({ id: 'balls', random: rng(1), sides: [{ trainerId: 'a', name: 'A', ball: 'mb', entries: roster.slice(0, 1) }, { trainerId: 'b', name: 'B', entries: roster.slice(1, 2) }] });
  for (const viewer of [0, 1, null]) assert.deepEqual(publicState(b, viewer).sides.map((side) => side.ball), ['mb', 'pb']);
});

test('a seat sends exactly one action per slot it still owes, and nothing once it owes none', () => {
  const battle = createBattle({ id: 'arity', random: rng(11), sides: [{ trainerId: 'a', name: 'A', entries: roster }, { trainerId: 'b', name: 'B', entries: roster }] });
  const [first] = validActions(battle, 0);
  assert.throws(() => submit(battle, 0), /Acción inválida/);
  assert.throws(() => submit(battle, 0, first, first), /Acción inválida/);
  assert.equal(submit(battle, 0, first), null);
  assert.throws(() => submit(battle, 0), /Acción inválida/);
  assert.throws(() => submit(battle, 0, first), /Acción inválida/);
  forfeit(battle, 1);
  const turn = battle.turn;
  assert.throws(() => submit(battle, 1), /Acción inválida/);
  assert.equal(battle.turn, turn);
});
