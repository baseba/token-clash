import { beforeEach, expect, test } from 'vitest';
import { forgetSession, setMe } from '../../auth/session.ts';
import { trainer } from '../home/home.setup.tsx';
import { CHARMANDER, EMBER, FLAMETHROWER, GROWL, growth, move, offer, restRun, reward, SQUIRTLE, TACKLE, towerMon, towerRun } from './tower.setup.tsx';
import { entriesOf, floorLabel, floorPillText, joinNames, leftBehind, levelsLabel, lineFor, matchupAgainst, rememberEntry, stopLine, toPlayer, typeDefense, upcomingFoes } from './tower.ts';
import { compareTag, moveWhy, suggestedSwap } from './team/tower-moves.ts';
import { itemURL, rewardSummary } from './team/tower-rewards.ts';
import { nextShownStep, resultSteps } from './TowerResults.tsx';

beforeEach(() => {
  forgetSession();
  localStorage.removeItem('tower-entries');
});

test('saved map entries come back only for their own run and with string or number exits', () => {
  rememberEntry('run1', '3:floor', 'left');
  rememberEntry('run1', '3:fork', 4);
  expect(entriesOf('run1')).toEqual({ '3:floor': 'left', '3:fork': 4 });
  expect(entriesOf('run2')).toEqual({});
  for (const saved of ['{"run":"run1","entries":{"3:floor":{"col":4}}}', '{"run":"run1","entries":[4]}', '{"run":"run1"}', '[]', '"run1"', 'no es json']) {
    localStorage.setItem('tower-entries', saved);
    expect(entriesOf('run1')).toEqual({});
  }
});

test('names join with commas and a final «y»', () => {
  expect(joinNames([])).toBe('');
  expect(joinNames(['Ana'])).toBe('Ana');
  expect(joinNames(['Ana', 'Beto', 'Caro'])).toBe('Ana, Beto y Caro');
});

test('the ladder hides unknown routes but names the bosses ahead', () => {
  expect(floorLabel({ number: 4, kind: 'trainer', known: false })).toBe('?');
  expect(floorLabel({ number: 5, kind: 'gym', known: false })).toBe('Gimnasio');
  expect(floorLabel({ number: 5, kind: 'gym', known: true, foe: { key: 'brock', title: 'Líder', name: 'Brock' } })).toBe('Gimnasio · Brock');
  expect(floorLabel({ number: 3, kind: 'trainer', known: true, foe: { key: 'lass', title: 'Chica', name: 'Ana' } })).toBe('Chica Ana');
  expect(floorLabel({ number: 3, kind: 'trainer', known: true, foe: null })).toBe('Ruta');
});

test('the floor pill shows the floor you are on, or the one you just cleared', () => {
  expect(floorPillText(towerRun())).toBe('Piso 3 de 10');
  expect(floorPillText(towerRun({ length: null }))).toBe('Piso 3');
  expect(floorPillText(restRun())).toBe('Piso 3 ✓');
});

test('levels read as one level or a range', () => {
  expect(levelsLabel(null, 7)).toBe('Nv 7');
  expect(levelsLabel({ min: 9, max: 9 }, 7)).toBe('Nv 9');
  expect(levelsLabel({ min: 8, max: 10 }, 7)).toBe('Nv 8 a 10');
});

test('moving on warns about the rewards and the recruit you leave behind', () => {
  expect(leftBehind(restRun())).toBeNull();
  expect(leftBehind(restRun({ picks: 1, rewards: [reward('a', 'candy')] }))).toBe('un premio por elegir');
  expect(leftBehind(restRun({ picks: 2, rewards: [reward('a', 'candy'), reward('b', 'mint'), reward('c', 'egg')], offers: [offer('n', CHARMANDER)] }))).toBe('2 premios por elegir y un Pokémon que quiere unirse a tu equipo');
});

test('stop people speak to the player with their gender and the same line for the same floor', () => {
  setMe(trainer({ avatar: 'player_f' }));
  expect(toPlayer('Bienvenid{o}')).toBe('Bienvenida');
  setMe(trainer({ avatar: 'red' }));
  expect(toPlayer('Bienvenid{o}')).toBe('Bienvenido');
  expect(lineFor(['a', 'b', 'c'], 'run1:4')).toBe(lineFor(['a', 'b', 'c'], 'run1:4'));
  expect(stopLine(restRun({ lastResult: { floor: 3, room: 'rest', rival: null, growth: [] } }))?.speaker).toBe('Enfermera de la ruta');
  expect(stopLine(restRun({ lastResult: { floor: 2, room: 'rest', rival: null, growth: [] } }))).toBeNull();
});

test('the matchup names who hits the floor type hard and who fears it', () => {
  expect(matchupAgainst([CHARMANDER, SQUIRTLE], ['grass'])).toEqual({ strong: ['Charmander (con Fuego)', 'Squirtle (con Fuego)'], weak: ['Squirtle (por Planta)'] });
  expect(typeDefense(['fire']).weak.map(([type]) => type)).toEqual(['water', 'ground', 'rock']);
});

test('the next rival counts as a foe on its sheet only once you took its room', () => {
  expect(upcomingFoes(towerRun())).toEqual([{ name: 'Joven Tomás', types: ['water'] }]);
  expect(upcomingFoes(towerRun({ room: null }))).toEqual([]);
  expect(upcomingFoes(restRun())).toEqual([]);
});

test('a new move explains its STAB, attack stat, effects and priority, and the forgettable moves are compared to it', () => {
  const quick = move('quick-attack', 'Ataque Rápido', { priority: 1, secondary: [{ chance: 10, status: 'brn' }] });
  expect(moveWhy(CHARMANDER, FLAMETHROWER)).toEqual([
    ['good', 'STAB ×1,5'],
    ['', 'Especial: usa su At. Esp. (30)'],
  ]);
  expect(moveWhy(CHARMANDER, quick)).toEqual([
    ['good', 'Físico: usa su Ataque (50)'],
    ['', '10 % quemar'],
    ['good', 'Va primero'],
  ]);
  expect(compareTag(CHARMANDER, GROWL, FLAMETHROWER)).toEqual(['', 'Sin daño: baja el ataque del rival']);
  expect(compareTag(CHARMANDER, move('dragon-rage', 'Furia Dragón', { power: 0 }), FLAMETHROWER)).toEqual(['', 'Daño fijo: vale menos cada nivel']);
  expect(compareTag(CHARMANDER, EMBER, TACKLE)).toEqual(['bad', 'Más fuerte y del mismo tipo: mejor no']);
  expect(compareTag(CHARMANDER, TACKLE, FLAMETHROWER)).toEqual(['good', 'Más débil y sin STAB']);
  expect(suggestedSwap(towerMon('4', 'Charmander', { equipped: ['ember', 'growl'] }))?.key).toBe('growl');
});

test('reward summaries list the move, who it fits or the reason for each', () => {
  const run = towerRun();
  expect(rewardSummary(run, reward('t', 'tm', { fits: ['4'], moveInfo: FLAMETHROWER }))).toBe('Especial · Fuego · Poder 90 · 100 %. Para Charmander');
  expect(rewardSummary(run, reward('c', 'candy', { levels: 2, reasons: { '4': '(Nv 8 → 10)' } }))).toBe('Charmander (Nv 8 → 10) y Squirtle');
  expect(rewardSummary(run, reward('p', 'patch', { fits: ['7'] }))).toBe('Para Squirtle');
  expect(rewardSummary(run, reward('e', 'egg'))).toBe('Trae a un Pokémon más de tu colección para reclutar.');
  expect(itemURL('rare_candy')).toContain('pagefaultgames/pokerogue-assets@');
  expect(itemURL('pokeapi:bottle-cap')).toContain('sprites/items/bottle-cap.png');
});

test('result steps follow the growth and skip a move that needs no forgetting', () => {
  const full = towerMon('4', 'Charmander', { equipped: ['tackle', 'ember', 'growl', 'scratch'] });
  const evolving = growth(full, { learned: [FLAMETHROWER], toSpecies: 5 });
  const run = restRun({ party: [full], lastResult: { floor: 3, room: 'trainer', rival: null, growth: [evolving, growth(SQUIRTLE)] } });
  const steps = resultSteps(run);
  expect(steps.map((step) => step.kind)).toEqual(['summary', 'levelUp', 'learn', 'evolve']);
  expect(nextShownStep(steps, 2, run)).toBe(2);
  expect(nextShownStep(steps, 2, { ...run, party: [CHARMANDER] })).toBe(3);
  expect(resultSteps(restRun({ lastResult: { floor: 3, room: 'rest', rival: null, growth: [] } }))).toEqual([]);
});
