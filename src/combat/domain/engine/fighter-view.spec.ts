import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, publicState } from '../battle.js';
import { rng } from '../../../shared/domain/random.js';

const IV = { hp: 20, atk: 20, def: 20, satk: 20, sdef: 20, spd: 20 };
const mon = (id: string, finalID: number): any => ({ id, finalID, baseID: finalID, rarity: 'rare', level: 50, ivs: IV, learned: ['tackle'], moveset: ['tackle'] });
const duel = () => createBattle({ id: 'view', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [mon('a', 143)] }, { trainerId: 'b', name: 'B', entries: [mon('b', 25)] }] });

test('every lasting effect on a fighter shows up in its public view, with the count or move it carries', () => {
  const battle = duel();
  Object.assign(battle.sides[1].team[0].volatiles, {
    perish: 2,
    saltCure: true,
    tarShot: true,
    syrupBomb: { turns: 3 },
    substitute: 40,
    encore: { key: 'tackle', turns: 3 },
    torment: true,
    healBlock: { turns: 5 },
    yawn: 1,
    nightmare: true,
    curse: true,
    ingrain: true,
    aquaRing: true,
    telekinesis: { turns: 3 },
    foresight: true,
    miracleEye: true,
    stockpile: { count: 2, def: 2, sdef: 2 },
    imprison: true,
  });
  for (const viewer of [0, 1]) {
    assert.deepEqual(publicState(battle, viewer).sides[1].team[0].volatiles, {
      perish: 2,
      saltcure: true,
      tarshot: true,
      syrupbomb: 3,
      substitute: true,
      encore: 'tackle',
      torment: true,
      healblock: 5,
      yawn: true,
      nightmare: true,
      curse: true,
      ingrain: true,
      aquaring: true,
      telekinesis: 3,
      foresight: true,
      miracleeye: true,
      stockpile: 2,
      imprison: true,
    });
  }
});

test('the effects that change how a fighter can act show up in its public view too', () => {
  const battle = duel();
  Object.assign(battle.sides[1].team[0].volatiles, {
    attract: true,
    flashFire: true,
    disabled: { key: 'tackle', name: 'Placaje', turns: 3 },
    trappedBy: battle.sides[0].team[0],
    throatChop: { turns: 2 },
    smackedDown: true,
    noRetreat: true,
    focusEnergy: true,
    magnetRise: { turns: 4 },
  });
  assert.deepEqual(publicState(battle, 0).sides[1].team[0].volatiles, {
    attract: true,
    flashFire: true,
    disabled: 'Placaje',
    trapped: true,
    throatchop: 2,
    smackdown: true,
    noRetreat: true,
    focusenergy: true,
    magnetrise: 4,
  });
});

test('a disguised Zoroark looks like its disguise to its own trainer only while it is on the field', () => {
  const zoroark: any = { id: 'z', finalID: 571, baseID: 571, rarity: 'rare', level: 50, ivs: IV, learned: ['u-turn'], moveset: ['u-turn'], abilityChoice: 'illusion' };
  const battle = createBattle({ id: 'illusion', random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [zoroark, mon('p', 25), mon('s', 143)] }, { trainerId: 'b', name: 'B', entries: [mon('b', 143)] }] });
  const own = () => publicState(battle, 0).sides[0].team[0];
  assert.equal(own()['name'], 'Snorlax');
  battle.sides[0].slots[0].fighter = 1;
  assert.equal(own()['name'], 'Zoroark');
});

test("a move that only works beside a partner is marked so in its trainer's view", () => {
  const helper: any = { ...mon('h', 25), learned: ['helping-hand', 'tackle'], moveset: ['helping-hand', 'tackle'] };
  const battle = createBattle({ id: 'doubles-only', slots: 2, random: rng(1), sides: [{ trainerId: 'a', name: 'A', entries: [helper, mon('p', 143)] }, { trainerId: 'b', name: 'B', entries: [mon('b', 143), mon('c', 143)] }] });
  const moves = publicState(battle, 0).sides[0].team[0]['moves'];
  assert.deepEqual(moves.map((move) => [move.key, move.doublesOnly ?? false]), [['helping-hand', true], ['tackle', false]]);
});
