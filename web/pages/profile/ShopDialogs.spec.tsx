import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { trainerLabel } from '../../trainer/trainers.ts';
import { backgrounds, ballFx } from '../../served.ts';
import { music } from '../../state/audio.ts';
import { forgetSession, me } from '../../auth/session.ts';
import { toastState } from '../../state/toast.ts';
import { settle } from '../home/home.setup.tsx';
import { ashWithShop, FakeResizeObserver, fakeDialogs, mountPages, profileServer, signInAs, stopFollowingLinks, stubMotion } from './profile.setup.tsx';

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
const confirmDialog = (main: HTMLElement) => main.querySelector<HTMLDialogElement>('dialog.confirm-dlg')!;
const button = (scope: Element, label: string) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => text(candidate) === label)!;
const familyCard = (main: HTMLElement, key: string) => [...confirmDialog(main).querySelectorAll<HTMLElement>('.family-card')].find((card) => card.querySelector('img')?.getAttribute('src')?.startsWith(`/trainers/${key}.png`))!;
const frames: FrameRequestCallback[] = [];
const drawing: object = new Proxy({}, { get: () => () => drawing });
const runFrames = () => frames.splice(0).forEach((frame) => frame(performance.now()));

beforeAll(fakeDialogs);
beforeEach(() => {
  forgetSession();
  localStorage.clear();
  stubMotion(true);
  FakeResizeObserver.made = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => drawing as CanvasRenderingContext2D);
});
afterEach(() => {
  frames.length = 0;
  stopFollowingLinks();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openYoungster(main: HTMLElement) {
  fireEvent.click([...main.querySelectorAll<HTMLButtonElement>('.shop-tabs .seg-item')].find((tab) => text(tab) === 'Entrenadores')!);
  const search = main.querySelector<HTMLInputElement>('.shop-toolbar .search-field input')!;
  search.value = 'youngster';
  fireEvent.input(search);
  await settle();
  fireEvent.click([...main.querySelectorAll('.trainer-tile')].find((tile) => text(tile.querySelector('.tile-name')) === 'Youngster')!);
  await settle();
}

test('a trainer family opens on its first locked member, with every way to unlock it, its progress and hints', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  await openYoungster(main);
  const dialog = confirmDialog(main);
  expect(dialog.open).toBe(true);
  expect(text(dialog.querySelector('.family-head h2'))).toBe('Youngster');
  expect(text(dialog.querySelector('.family-head p'))).toBe('Común · 4 recolores, después de los originales ♂ y ♀');
  const goals = dialog.querySelector('.family-goals')!;
  expect(goals.className).toBe('family-goals');
  expect(text(goals.querySelector('b'))).toBe(`Cómo conseguir a ${trainerLabel('youngster_f__violet')}`);
  expect([...goals.querySelectorAll('.unlock-way > small')].map(text)).toEqual(['Opción 1', 'Opción 2']);
  expect(text(goals.querySelector('.unlock-or'))).toBe('o bien');
  const [ghost] = goals.querySelectorAll('.unlock-goals li');
  expect(ghost.querySelector('.goal-hint')?.getAttribute('data-tip')).toBe('Cuenta especies distintas');
  expect(ghost.querySelector('.unlock-bar')?.getAttribute('aria-valuenow')).toBe('12');
  expect(ghost.querySelector<HTMLElement>('.unlock-bar i')?.style.width).toBe('40%');
  expect(text(ghost.querySelector('small.muted'))).toBe('12 / 30');
  const focused = familyCard(main, 'youngster_f__violet');
  expect(focused.className).toBe('family-card state-locked is-focus');
  expect(text(focused.querySelector('small.muted'))).toBe('Metas arriba ↑');
  expect(text(familyCard(main, 'youngster_m').querySelector('.ready-chip'))).toBe('En uso');
  expect(text(familyCard(main, 'youngster_m__forest').querySelector('.btn.primary'))).toBe('20 M');
});

test('picking another member with goals moves the focus to it, and Ver metas does the same from the card button', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  await openYoungster(main);
  const unlocked = familyCard(main, 'youngster_m__violet');
  expect(unlocked.classList.contains('is-pickable')).toBe(true);
  fireEvent.click(unlocked.querySelector('.tile-stage')!);
  await settle();
  const goals = confirmDialog(main).querySelector('.family-goals')!;
  expect(goals.className).toBe('family-goals is-done');
  expect(text(goals.querySelector('b'))).toBe(`Cómo conseguiste a ${trainerLabel('youngster_m__violet')}`);
  expect(text(goals.querySelector('.unlock-goals small'))).toBe('Listo');
  fireEvent.click(button(familyCard(main, 'youngster_f__violet'), 'Ver metas'));
  await settle();
  expect(familyCard(main, 'youngster_f__violet').classList.contains('is-focus')).toBe(true);
});

test('equipping from the family keeps it open and refreshes it live, then the tile shows the new look', async () => {
  const sent = profileServer({ routes: { 'PUT /api/me/look': () => ({ avatar: 'youngster_m__violet' }) } });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  await openYoungster(main);
  fireEvent.click(button(familyCard(main, 'youngster_m__violet'), 'Equipar'));
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/me/look', method: 'PUT', body: { avatar: 'youngster_m__violet' } });
  expect(confirmDialog(main).open).toBe(true);
  expect(text(familyCard(main, 'youngster_m__violet').querySelector('.ready-chip'))).toBe('En uso');
  expect(text(button(familyCard(main, 'youngster_m'), 'Equipar'))).toBe('Equipar');
  expect(toastState().message).toBe(`Equipaste ${trainerLabel('youngster_m__violet')}`);
  expect(me()?.avatar).toBe('youngster_m__violet');
  expect(main.querySelector('.profile-head .avatar img')?.getAttribute('src')).toBe('/trainers/youngster_m__violet.png?v=test');
  fireEvent.click(confirmDialog(main).querySelector('.info-close')!);
  await settle();
  expect(confirmDialog(main).open).toBe(false);
  expect(confirmDialog(main).children).toHaveLength(0);
});

test('a locked shop trainer asks ¿Cómo? and opens its family focused on it', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  fireEvent.click([...main.querySelectorAll<HTMLButtonElement>('.shop-tabs .seg-item')].find((tab) => text(tab) === 'Entrenadores')!);
  const search = main.querySelector<HTMLInputElement>('.shop-toolbar .search-field input')!;
  search.value = 'leon';
  fireEvent.input(search);
  await settle();
  fireEvent.click([...main.querySelectorAll('.trainer-tile')].find((tile) => text(tile.querySelector('.tile-name')) === 'Leon')!);
  await settle();
  const dialog = confirmDialog(main);
  expect(text(dialog.querySelector('.family-goals b'))).toBe('Cómo conseguir a Leon');
  expect(text(dialog.querySelector('.family-head p'))).toBe(`Legendario · Campeón de Galar · ${dialog.querySelectorAll('.family-card').length - 1} recolores, después del original`);
});

test('trying a ball shows it in a battle scene, throws both Pokémon after two frames, replays, and cleans up on close', async () => {
  const stopCues = vi.spyOn(music, 'stopCues');
  const sfx = vi.spyOn(music, 'sfx').mockImplementation(() => undefined);
  const cues = vi.spyOn(music, 'cues').mockImplementation(() => undefined);
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const ultra = [...main.querySelectorAll('.shop-grid .shop-card')][2];
  fireEvent.click(ultra.querySelector('.shop-try')!);
  await settle();
  const dialog = confirmDialog(main);
  expect(dialog.open).toBe(true);
  const preview = dialog.querySelector('.confirm-body.ball-preview')!;
  expect(text(preview.querySelector('.ball-preview-head h2'))).toBe('Ultra Ball');
  expect(text(preview.querySelector('.ball-preview-head .rarity-chip.rarity-rare'))).toBe('Raro');
  expect(preview.querySelector('.ball-preview-icon img')?.getAttribute('src')).toBe('/anims/ui/ub.png?v=test');
  const scene = backgrounds.sceneFor('shop-ub');
  const arena = preview.querySelector<HTMLElement>('.shop-stage .arena.shop-arena')!;
  expect(arena.querySelector('.arena-bg')?.getAttribute('src')).toBe(scene.image);
  expect(arena.style.getPropertyValue('--pad-me-fill')).toBe(scene.me[0]);
  expect(arena.style.getPropertyValue('--pad-foe-rim')).toBe(scene.foe[1]);
  expect(arena.querySelector('.fx-layer')).not.toBeNull();
  expect(arena.querySelector('.spot.me .creature img')).not.toBeNull();
  expect(arena.querySelector('.spot.foe .creature img')).not.toBeNull();
  expect(text(preview.querySelector('.ball-preview-note'))).toBe([ballFx.ballFxNote('ub'), 'Por ser rara, con más partículas, un segundo anillo y brillo en el suelo.'].filter(Boolean).join(' '));
  expect(FakeResizeObserver.made).toHaveLength(1);
  const replay = button(preview, 'Repetir');
  runFrames();
  runFrames();
  await settle();
  expect(replay.disabled).toBe(true);
  expect(sfx.mock.calls.map(([kind]) => kind)).toEqual(['throw', 'switch']);
  expect(cues).toHaveBeenCalledWith(ballFx.ballSounds('ub'));
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await settle();
  expect(sfx.mock.calls.map(([kind]) => kind)).toEqual(['throw', 'switch', 'throw', 'switch']);
  expect(replay.disabled).toBe(false);
  fireEvent.click(replay);
  await settle();
  expect(replay.disabled).toBe(true);
  fireEvent.click(preview.querySelector('.info-close')!);
  await settle();
  expect(dialog.open).toBe(false);
  expect(FakeResizeObserver.made[0].disconnected).toBe(true);
  expect(stopCues).toHaveBeenCalled();
});

test('leaving the page with the ball preview open stops it too', async () => {
  const stopCues = vi.spyOn(music, 'stopCues');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  profileServer();
  signInAs(ashWithShop());
  const { main, navigate } = await mountPages('/perfil');
  fireEvent.click(main.querySelector('.shop-grid .shop-card .shop-try')!);
  await settle();
  navigate('/stats');
  await settle();
  expect(FakeResizeObserver.made[0].disconnected).toBe(true);
  expect(stopCues).toHaveBeenCalled();
});

test('buying from the ball preview swaps it for the purchase confirmation and stops the preview', async () => {
  const stopCues = vi.spyOn(music, 'stopCues');
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  fireEvent.click([...main.querySelectorAll('.shop-grid .shop-card')][2].querySelector('.shop-try')!);
  await settle();
  fireEvent.click(confirmDialog(main).querySelector('.confirm-actions .btn.primary')!);
  await settle();
  expect(confirmDialog(main).open).toBe(true);
  expect(confirmDialog(main).querySelector('.buy-confirm')).not.toBeNull();
  expect(FakeResizeObserver.made[0].disconnected).toBe(true);
  expect(stopCues).toHaveBeenCalled();
});
