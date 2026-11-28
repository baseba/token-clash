import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../state/audio.ts';
import { forgetSession, me } from '../../state/session.ts';
import { toastState } from '../../state/toast.ts';
import { settle } from '../home/home.setup.tsx';
import { ashWithShop, fakeDialogs, mountPages, profileServer, signInAs, stopFollowingLinks } from '../profile/profile.setup.tsx';
import { AFTER_PIKACHU, fakeStoredSave, RECYCLING, recyclingRoutes } from './recycling.setup.tsx';
import { SHRED_SOUNDS } from './recycling.ts';

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
const cards = (main: HTMLElement) => [...main.querySelectorAll<HTMLElement>('.duplicate-grid > .duplicate-card')];
const button = (scope: Element, label: string) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => text(candidate) === label)!;
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
const runFrames = (at = performance.now()) => {
  const due = [...frames.values()];
  frames.clear();
  due.forEach((frame) => frame(at));
};
const pointer = (type: string, init: { x: number; y: number; pointerType?: string }) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: init.x, clientY: init.y, button: 0 });
  Object.defineProperty(event, 'pointerType', { value: init.pointerType ?? 'mouse' });
  return event;
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(fakeDialogs);
beforeEach(() => {
  forgetSession();
  localStorage.clear();
  fakeStoredSave(null);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    frames.set(++nextFrame, frame);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => frames.delete(frame));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  vi.spyOn(music, 'cues').mockImplementation(() => undefined);
  vi.spyOn(music, 'sfx').mockImplementation(() => undefined);
});
afterEach(() => {
  frames.clear();
  stopFollowingLinks();
  cleanup();
  document.querySelectorAll('.drag-ghost').forEach((ghost) => ghost.remove());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const recyclingServer = (routes: Record<string, (body: unknown) => unknown> = {}) => profileServer({ routes: { ...recyclingRoutes(), ...routes } });

test('signed out, /reciclaje shows the landing and never asks for duplicates', async () => {
  const sent = recyclingServer();
  const { main } = await mountPages('/reciclaje');
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(sent.map((request) => request.path)).not.toContain('/api/me/recycling');
});

test('signed in, it rescans the stored save once per save before listing the duplicates', async () => {
  fakeStoredSave({ text: '{"pokemon":[]}', savedAt: 111 });
  const sent = recyclingServer({ 'POST /api/import': () => ({ me: ashWithShop({ rosterSize: 7 }) }) });
  signInAs(ashWithShop());
  await mountPages('/reciclaje');
  await settle();
  expect(sent.filter((request) => request.method === 'POST').map((request) => [request.path, request.body])).toEqual([['/api/import', { save: '{"pokemon":[]}' }]]);
  expect(sent.at(-1)?.path).toBe('/api/me/recycling');
  expect(localStorage.getItem('tc_rescanned')).toBe('u1:111');
  expect(me()?.rosterSize).toBe(7);
  cleanup();
  await mountPages('/reciclaje');
  await settle();
  expect(sent.filter((request) => request.path === '/api/import')).toHaveLength(1);
});

test('it shows its loading screen and title, and why when the duplicates fail to load', async () => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  recyclingServer({
    'GET /api/me/recycling': async () => {
      await held;
      throw new Error('Sin conexión');
    },
  });
  signInAs(ashWithShop());
  const { main } = await mountPages('/reciclaje');
  expect(text(main.querySelector('.loading-screen .loading-text'))).toBe('Buscando repetidos en tu save…');
  expect(document.title).toBe('Reciclaje · Token Clash');
  release();
  await settle();
  await settle();
  expect(text(main.querySelector('.card.banner h2'))).toBe('No pude abrir el reciclaje');
  expect(text(main.querySelector('.card.banner p'))).toBe('Sin conexión');
});

test('the page shows the balance, the pile with what each duplicate pays, the shredder and the log', async () => {
  recyclingServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/reciclaje');
  await settle();
  expect(text(main.querySelector('.shop-head h1'))).toBe('Reciclaje');
  const coins = main.querySelector<HTMLElement>('.shop-balance .shop-coins')!;
  expect(text(coins)).toBe('500 M');
  expect(coins.dataset.tip).toBe('Tu saldo para comprar en tu perfil');
  expect(main.querySelector('.shop-balance a.btn[href="/perfil"][data-link]')).not.toBeNull();
  const [pikachu, charizard] = cards(main);
  expect(pikachu.getAttribute('aria-label')).toBe('Pikachu, Común, 30 M. Arrástralo a la trituradora, mantén presionado para arrastrar o presiona Enter.');
  expect(charizard.className).toBe('duplicate-card rarity-rare is-shiny');
  expect(charizard.dataset.tip).toBe('Charizard (shiny) · Nv 50');
  expect(text(charizard.querySelector('.rarity-tag.recycle-rare'))).toBe('Raro');
  expect(text(charizard.querySelector('.duplicate-reward'))).toBe('+270 M');
  expect(text(main.querySelector('.shredder .shred-hint'))).toBe('Arrastra aquí');
  const [row] = main.querySelectorAll('.recycle-log > .recycle-row');
  expect(text(row)).toBe('Eevee · Poco común · hace 10 min+60 M');
  expect(row.querySelector('svg')).not.toBeNull();
});

test('with nothing to shred it points to the collection, and the log says nothing was shredded yet', async () => {
  recyclingServer({ 'GET /api/me/recycling': () => ({ recycling: { ...RECYCLING, duplicates: [], history: [] } }) });
  signInAs(ashWithShop());
  const { main, elsewhere } = await mountPages('/reciclaje');
  await settle();
  expect(text(main.querySelector('.recycle-empty'))).toBe('No tienes repetidos por triturar. Los repetidos son copias de la misma especie y variante que ya tienes en tu colección; aparecen al subir tu save. Subir save en Colección →');
  expect(text(main.querySelector('.recycle-log p.muted'))).toBe('Todavía no trituras nada.');
  fireEvent.click(main.querySelector('.recycle-empty a[href="/coleccion"]')!);
  await settle();
  expect(elsewhere()).toBe('/coleccion');
});

test('Enter shreds a duplicate: the machine runs, the coins fall, then the pile, the log, the balance and the session update', async () => {
  const sent = recyclingServer({ 'POST /api/me/recycling': () => ({ tokens: 30_000_000, recycling: AFTER_PIKACHU }) });
  signInAs(ashWithShop());
  const { main } = await mountPages('/reciclaje');
  await settle();
  const machine = main.querySelector('.shredder')!;
  fireEvent.keyDown(cards(main)[0], { key: 'Enter' });
  expect(machine.classList.contains('is-running')).toBe(true);
  expect(cards(main)[0].classList.contains('is-dragging')).toBe(true);
  expect(main.querySelector('.shred-mouth img.shred-feed')).not.toBeNull();
  expect(music.cues).toHaveBeenCalledWith(SHRED_SOUNDS, { maxMs: 1900 });
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/me/recycling', method: 'POST', body: { entry: 'd1' } });
  expect(machine.classList.contains('is-running')).toBe(false);
  expect(text(main.querySelector('.shred-gain'))).toBe('+30 M');
  expect(cards(main).map((card) => text(card.querySelector('b')))).toEqual(['Charizard']);
  expect([...main.querySelectorAll('.recycle-row b:not(.recycle-row-tokens)')].map(text)).toEqual(['Pikachu', 'Eevee']);
  expect(me()?.shop?.balance).toBe(530_000_000);
  const coins = main.querySelector('.shop-coins')!;
  expect(coins.classList.contains('is-bumping')).toBe(true);
  runFrames(performance.now() + 450);
  await settle();
  expect(text(coins)).not.toBe('500 M');
  runFrames(performance.now() + 2000);
  await settle();
  expect(text(coins)).toBe('530 M');
  await wait(400);
  expect(music.sfx).toHaveBeenCalledWith('cry', { sprite: '25', faint: true });
});

test('a refused shred says why and puts everything back so it can be tried again', async () => {
  const sent = recyclingServer({
    'POST /api/me/recycling': () => {
      throw new Error('Ese Pokémon ya no está');
    },
  });
  signInAs(ashWithShop());
  const { main } = await mountPages('/reciclaje');
  await settle();
  fireEvent.keyDown(cards(main)[0], { key: 'Enter' });
  await settle();
  await settle();
  expect(toastState().message).toBe('Ese Pokémon ya no está');
  expect(main.querySelector('.shredder')!.classList.contains('is-running')).toBe(false);
  expect(main.querySelector('.shred-feed')).toBeNull();
  expect(cards(main)[0].classList.contains('is-dragging')).toBe(false);
  expect(cards(main)).toHaveLength(2);
  fireEvent.keyDown(cards(main)[1], { key: 'Enter' });
  await settle();
  expect(sent.filter((request) => request.method === 'POST')).toHaveLength(2);
});

test('a quick touch tap asks to confirm, and confirming scrolls to the shredder and shreds it', async () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  const sent = recyclingServer({ 'POST /api/me/recycling': () => ({ tokens: 30_000_000, recycling: AFTER_PIKACHU }) });
  signInAs(ashWithShop());
  const { main } = await mountPages('/reciclaje');
  await settle();
  const [pikachu] = cards(main);
  pikachu.dispatchEvent(pointer('pointerdown', { x: 50, y: 50, pointerType: 'touch' }));
  window.dispatchEvent(pointer('pointerup', { x: 52, y: 51, pointerType: 'touch' }));
  fireEvent.click(pikachu);
  await settle();
  const dialog = main.querySelector<HTMLDialogElement>('dialog.confirm-dlg')!;
  expect(dialog.open).toBe(true);
  expect(text(dialog.querySelector('h2'))).toBe('¿Triturar Pikachu?');
  fireEvent.click(button(dialog, 'Triturar · +30 M'));
  expect(dialog.open).toBe(false);
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
  expect(sent.filter((request) => request.method === 'POST')).toHaveLength(0);
  await wait(400);
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/me/recycling', method: 'POST', body: { entry: 'd1' } });
});

test('dragging a duplicate shows a ghost, lights the shredder over its mouth, and dropping it there shreds it', async () => {
  const sent = recyclingServer({ 'POST /api/me/recycling': () => ({ tokens: 30_000_000, recycling: AFTER_PIKACHU }) });
  signInAs(ashWithShop());
  const { main } = await mountPages('/reciclaje');
  await settle();
  const [pikachu] = cards(main);
  const machine = main.querySelector('.shredder')!;
  pikachu.dispatchEvent(pointer('pointerdown', { x: 100, y: 200 }));
  window.dispatchEvent(pointer('pointermove', { x: 110, y: 210 }));
  const ghost = document.body.querySelector<HTMLElement>(':scope > .drag-ghost')!;
  expect(ghost).not.toBeNull();
  expect(ghost.classList.contains('duplicate-card')).toBe(true);
  expect(pikachu.classList.contains('is-dragging')).toBe(true);
  expect(machine.classList.contains('is-waiting')).toBe(true);
  expect(machine.classList.contains('is-hot')).toBe(false);
  window.dispatchEvent(pointer('pointermove', { x: 10, y: 10 }));
  expect(ghost.style.transform).toBe('translate(-90px, -190px) rotate(0deg)');
  expect(machine.classList.contains('is-hot')).toBe(true);
  window.dispatchEvent(pointer('pointerup', { x: 10, y: 10 }));
  expect(document.querySelector('.drag-ghost')).toBeNull();
  expect(machine.classList.contains('is-waiting')).toBe(false);
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/me/recycling', method: 'POST', body: { entry: 'd1' } });
});

test('releasing a dragged duplicate away from the shredder snaps it back without shredding', async () => {
  const sent = recyclingServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/reciclaje');
  await settle();
  const [pikachu] = cards(main);
  pikachu.dispatchEvent(pointer('pointerdown', { x: 100, y: 200 }));
  window.dispatchEvent(pointer('pointermove', { x: 300, y: 400 }));
  window.dispatchEvent(pointer('pointerup', { x: 300, y: 400 }));
  await settle();
  expect(document.querySelector('.drag-ghost')).toBeNull();
  expect(pikachu.classList.contains('is-dragging')).toBe(false);
  expect(sent.filter((request) => request.method === 'POST')).toHaveLength(0);
});

test('leaving mid-drag removes the ghost, stops listening and stops the sounds', async () => {
  const stopCues = vi.spyOn(music, 'stopCues');
  recyclingServer();
  signInAs(ashWithShop());
  const { main, navigate } = await mountPages('/reciclaje');
  await settle();
  cards(main)[0].dispatchEvent(pointer('pointerdown', { x: 100, y: 200 }));
  window.dispatchEvent(pointer('pointermove', { x: 110, y: 210 }));
  expect(document.querySelector('.drag-ghost')).not.toBeNull();
  navigate('/stats');
  await settle();
  expect(document.querySelector('.drag-ghost')).toBeNull();
  expect(stopCues).toHaveBeenCalled();
  window.dispatchEvent(pointer('pointermove', { x: 10, y: 10 }));
  expect(document.querySelector('.drag-ghost')).toBeNull();
  expect(frames.size).toBe(0);
});
