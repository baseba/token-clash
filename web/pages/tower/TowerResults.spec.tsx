import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup } from '@solidjs/testing-library';
import { forgetSession } from '../../auth/session.ts';
import { settle } from '../home/home.setup.tsx';
import { CHARMANDER, click, FLAMETHROWER, growth, mountTower, restRun, signInAsh, SQUIRTLE, stopFollowingLinks, stubBrowser, text, towerMon, towerServer } from './tower.setup.tsx';

beforeEach(() => {
  forgetSession();
  localStorage.clear();
  sessionStorage.clear();
  stubBrowser();
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const FULL = towerMon('4', 'Charmander', { equipped: ['tackle', 'ember', 'growl', 'scratch'] });
const tapOn = (main: HTMLElement) => click(main.querySelector('section.tw-steps')!);

test('after a won floor the steps show the rival, the team growth, the level up, and then the rest stop', async () => {
  const log = [{ floor: 3, kind: 'trainer' as const, room: null, rival: 'Joven Tomás', base: 100, team: 40, multiplier: 1, points: 140 }];
  towerServer({ data: { run: restRun({ log, lastResult: { floor: 3, room: 'trainer', rival: { key: 'youngster', title: 'Joven', name: 'Tomás', lose: 'Perdí…' }, growth: [growth(CHARMANDER)] } }), last: null, records: [] } });
  signInAsh();
  const { main } = await mountTower();
  const steps = main.querySelector('section.tw-narrow.tw-steps')!;
  expect(steps.querySelector('.tw-map')).not.toBeNull();
  expect(text(steps.querySelector('.tw-say .tw-speaker'))).toBe('Joven Tomás');
  expect(text(steps.querySelector('.card .tw-panel-head h2'))).toBe('Piso 3 superado');
  expect(text(steps.querySelector('.card .tw-panel-head .chip'))).toBe('+140 pts');
  expect(text(steps.querySelector('.tw-row .tw-row-text b small'))).toBe('Nv 8 → 10');
  expect(text(steps.querySelector('.tw-row .tw-up'))).toBe('+2');
  expect(text(steps.querySelector('.tw-tap-hint'))).toBe('Toca para seguir');

  await tapOn(main);
  expect(text(main.querySelector('.tw-levelup b'))).toBe('¡Charmander subió al nivel 10!');
  expect([...main.querySelectorAll('.tw-stat-table .tw-up')].map((cell) => cell.textContent)).toEqual(['', '+3', '', '', '', '']);
  expect(main.querySelector('.tw-steps .tw-map')).not.toBeNull();

  await tapOn(main);
  expect(sessionStorage.getItem('tw-seen:run1:3')).toBe('1');
  expect(main.querySelector('.tw-steps')).toBeNull();
  expect(main.querySelector('section.tw-page .tw-cta')).not.toBeNull();
});

test('a learned move with four already equipped asks which to forget, suggests the weakest, and sends the swap without leaving the steps', async () => {
  const learned = growth(FULL, { learned: [FLAMETHROWER] });
  const run = restRun({ party: [FULL, SQUIRTLE], lastResult: { floor: 3, room: 'trainer', rival: null, growth: [learned] } });
  const sent = towerServer({ data: { run, last: null, records: [] }, routes: { 'PUT /api/tower/party/4': () => ({ run }) } });
  signInAsh();
  const { main } = await mountTower();
  await tapOn(main);
  await tapOn(main);
  const learn = main.querySelector('.tw-learn')!;
  expect(text(main.querySelector('.tw-step-screen .tw-say .tw-say-text'))).toBe('¡Quiere aprender Lanzallamas! Pero ya lleva cuatro movimientos.');
  expect(main.querySelector('.tw-tap-hint')).toBeNull();
  expect([...learn.querySelectorAll('.tw-why .tw-tag')].map((tag) => tag.textContent)).toEqual(['STAB ×1,5', 'Especial: usa su At. Esp. (30)']);
  expect(text(learn.querySelector('.tw-cmp.picked b'))).toBe('Placaje');
  expect(text(learn.querySelector('.tw-cmp.picked .tw-sug'))).toBe('Sugerido');
  await tapOn(main);
  expect(main.querySelector('.tw-learn')).not.toBeNull();
  await click([...learn.querySelectorAll('.tw-cmp')].find((option) => text(option.querySelector('b')) === 'Gruñido')!);
  expect(text(learn.querySelector('.tw-cmp.picked .tw-tag'))).toBe('Sin daño: baja el ataque del rival');
  expect(text(learn.querySelector('.tw-learn-actions .btn.primary'))).toBe('Olvidar Gruñido');
  await click(learn.querySelector('.tw-learn-actions .btn.primary')!);
  await settle();
  expect(sent.find((request) => request.method === 'PUT')).toMatchObject({ path: '/api/tower/party/4', body: { moves: ['tackle', 'ember', 'flamethrower', 'scratch'] } });
  expect(main.querySelector('.tw-learn')).toBeNull();
  expect(main.querySelector('section.tw-page .tw-cta')).not.toBeNull();
});

test('skipping the move keeps the old four and moves on', async () => {
  const run = restRun({ party: [FULL], lastResult: { floor: 3, room: 'trainer', rival: null, growth: [growth(FULL, { learned: [FLAMETHROWER] })] } });
  const sent = towerServer({ data: { run, last: null, records: [] } });
  signInAsh();
  const { main } = await mountTower();
  await tapOn(main);
  await tapOn(main);
  await click(main.querySelector('.tw-learn-actions .btn.ghost')!);
  expect(sent.some((request) => request.method === 'PUT')).toBe(false);
  expect(main.querySelector('section.tw-page')).not.toBeNull();
});

test('a learned move with a free slot is skipped and an evolution can be stopped', async () => {
  const evolving = growth(CHARMANDER, { learned: [FLAMETHROWER], toSpecies: 5, toName: 'Charmeleon', toSprite: '5' });
  const run = restRun({ lastResult: { floor: 3, room: 'trainer', rival: null, growth: [evolving] } });
  const sent = towerServer({ data: { run, last: null, records: [] }, routes: { 'POST /api/tower/party/4/hold': () => ({ run }) } });
  signInAsh();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(min-width: 900px)' }));
  const { main } = await mountTower();
  await tapOn(main);
  await tapOn(main);
  const stage = main.querySelector('.tw-evolving')!;
  expect(stage.querySelector('.tw-evo-stage')?.classList.contains('glowing')).toBe(true);
  await click([...stage.querySelectorAll('button')].find((button) => text(button) === 'Detener')!);
  await settle();
  expect(sent.at(-1)).toMatchObject({ method: 'POST', path: '/api/tower/party/4/hold' });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(text(stage.querySelector('.tw-say-text'))).toBe('Charmander dejó de evolucionar. Seguirá así hasta que lo dejes evolucionar.');
  expect(stage.querySelector('.tw-evo-stage')?.classList.contains('glowing')).toBe(false);
  expect([...stage.querySelectorAll('button')].some((button) => text(button) === 'Detener')).toBe(false);
});

test('with reduced motion the evolution finishes right away', async () => {
  const evolving = growth(CHARMANDER, { toSpecies: 5, toName: 'Charmeleon', toSprite: '5' });
  towerServer({ data: { run: restRun({ lastResult: { floor: 3, room: 'trainer', rival: null, growth: [evolving] } }), last: null, records: [] } });
  signInAsh();
  const { main } = await mountTower();
  await tapOn(main);
  await tapOn(main);
  await settle();
  expect(text(main.querySelector('.tw-evolving .tw-say-text'))).toBe('¡Felicidades! ¡Tu Charmander evolucionó en Charmeleon!');
  expect(main.querySelector('.tw-evolving button')).toBeNull();
});

test('a rest stop without a fight skips the steps and remembers it saw them', async () => {
  towerServer({ data: { run: restRun({ lastResult: { floor: 3, room: 'rest', rival: null, growth: [] } }), last: null, records: [] } });
  signInAsh();
  const { main } = await mountTower();
  expect(main.querySelector('.tw-steps')).toBeNull();
  expect(sessionStorage.getItem('tw-seen:run1:3')).toBe('1');
});
