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
