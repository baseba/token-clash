import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../state/audio.ts';
import { forgetSession } from '../../auth/session.ts';
import { toastState } from '../../state/toast.ts';
import { answering, settle, trainer } from '../home/home.setup.tsx';
import { buttonWith, click, dialogs, lostRun, mountTower, openDialog, restRun, signInAsh, stopFollowingLinks, stubBrowser, summaryData, text, towerRun, towerServer } from './tower.setup.tsx';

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

test('signed out, /torre shows the landing and never asks for the climb', async () => {
  const sent = answering({ 'GET /api/me': () => ({ me: null }) });
  const { main } = await mountTower();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(sent.map((request) => request.path)).not.toContain('/api/tower');
});

test('with no climb running and none finished, /torre sends you to pick a new one, replacing the history entry', async () => {
  towerServer({ data: { run: null, last: null, records: [] } });
  signInAsh();
  const before = window.history.length;
  const { elsewhere } = await mountTower();
  await settle();
  expect(elsewhere()).toBe('/?rival=torre');
  expect(window.history.length).toBe(before);
});

test('a failed load shows the tower banner with the server message', async () => {
  answering({ 'GET /api/me': () => ({ me: trainer() }) });
  signInAsh();
  const { main } = await mountTower();
  expect(text(main.querySelector('.card.banner h2'))).toBe('No pude abrir la torre');
  expect(text(main.querySelector('.card.banner p.muted'))).toBe('No encontrado');
});

test('a lost climb shows the summary with the party, the points, another climb and the shared tower ranking with its score sheet', async () => {
  towerServer({ data: summaryData() });
  signInAsh();
  const play = vi.spyOn(music, 'play');
  const { main } = await mountTower();
  expect(document.title).toBe('Torre · Token Clash');
  expect(play).toHaveBeenCalledWith('tab:home');
  const summary = main.querySelector('section.tw-narrow > .card.tw-end.lost')!;
  expect(text(summary.querySelector('h2'))).toBe('Caíste en el piso 4');
  expect(text(summary.querySelector(':scope > small.muted'))).toBe('contra Joven Tomás · Media · 10 pisos');
  expect([...summary.querySelectorAll('.tw-fame-mon')].map((mon) => mon.getAttribute('data-tip'))).toEqual(['Charmander · Nv 8', 'Squirtle · Nv 8']);
  expect(text(summary.querySelector(':scope > .chip'))).toBe('2100 pts · 3 pisos superados');
  expect(summary.querySelector('.pz-confetti')).toBeNull();
  expect(main.querySelector<HTMLAnchorElement>('a.btn.primary.block')?.getAttribute('href')).toBe('/?rival=torre');

  const ranking = main.querySelector('section.tw-narrow > div.card:last-child')!;
  expect(ranking.classList.contains('foldable')).toBe(false);
  expect(text(ranking.querySelector('.row.between h2'))).toBe('La Torre');
  expect(ranking.querySelector('.tw-rank-item.is-me')).not.toBeNull();
  await click(ranking.querySelector('.tw-rank-item')!);
  await settle();
  expect(openDialog().getAttribute('aria-label')).toBe('Ash · 3900 pts');
  await click(openDialog().querySelector('.info-close')!);
  expect(dialogs()).toEqual([]);

  await click(main.querySelector('a.btn.primary.block')!);
  await settle();
  expect(main.querySelector('.elsewhere')?.textContent).toBe('/?rival=torre');
});

test('a cleared climb celebrates in the Hall of Fame with the champion farewell', async () => {
  towerServer({ data: summaryData({ ...lostRun(), status: 'cleared', room: null, lastResult: { floor: 10, rival: { key: 'red', title: 'Campeón', name: 'Rojo', lose: 'Bien jugado.' }, growth: [] } }) });
  signInAsh();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { main } = await mountTower();
  const summary = main.querySelector('.card.tw-end.cleared')!;
  expect(text(summary.querySelector('h2'))).toBe('Salón de la Fama');
  expect(text(summary.querySelector(':scope > small.muted'))).toBe('Venciste a Campeón Rojo · Media · 10 pisos');
  expect(summary.querySelector('.pz-confetti')).not.toBeNull();
  expect(text(summary.querySelector('.tw-say .tw-speaker'))).toBe('Campeón Rojo');
});

test('abandoning from the menu confirms, deletes the run and lands on the summary', async () => {
  const sent = towerServer({ data: { run: towerRun(), last: null, records: [] }, routes: { 'DELETE /api/tower': () => ({ run: { ...towerRun(), status: 'abandoned', challengeId: null } }) } });
  signInAsh();
  const { main } = await mountTower();
  await click(buttonWith(main.querySelector('.tw-menu-list')!, 'Abandonar'));
  expect(openDialog().getAttribute('aria-label')).toBe('¿Abandonar la subida?');
  await click(buttonWith(openDialog(), 'Seguir subiendo'));
  expect(dialogs()).toEqual([]);
  await click(buttonWith(main.querySelector('.tw-menu-list')!, 'Abandonar'));
  await click(openDialog().querySelector('.btn.danger')!);
  await settle();
  await settle();
  expect(sent.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/tower' });
  expect(dialogs()).toEqual([]);
  expect(text(main.querySelector('.card.tw-end.abandoned h2'))).toBe('Abandonaste en el piso 3');
});

test('a failed request toasts the error and gives the button back', async () => {
  towerServer({ data: { run: towerRun(), last: null, records: [] }, routes: { 'DELETE /api/tower': () => Promise.reject(new Error('Ya terminó')) } });
  signInAsh();
  const { main } = await mountTower();
  await click(buttonWith(main.querySelector('.tw-menu-list')!, 'Abandonar'));
  const abandon = openDialog().querySelector<HTMLButtonElement>('.btn.danger')!;
  fireEvent.click(abandon);
  expect(abandon.disabled).toBe(true);
  await settle();
  await settle();
  expect(abandon.disabled).toBe(false);
  expect(openDialog().open).toBe(true);
  expect(toastState().message).toBe('Ya terminó');
});

test('leaving the tower closes every dialog it opened', async () => {
  towerServer({ data: { run: restRun(), last: null, records: [] } });
  signInAsh();
  sessionStorage.setItem('tw-seen:run1:3', '1');
  const { view, main } = await mountTower();
  await click(main.querySelector('.tw-floor-pill')!);
  await click(main.querySelector('.tw-strip')!);
  expect(dialogs().length).toBe(2);
  view.unmount();
  expect(dialogs()).toEqual([]);
});
