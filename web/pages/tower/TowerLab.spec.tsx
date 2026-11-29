import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { music } from '../../state/audio.ts';
import { forgetSession } from '../../state/session.ts';
import { toastState } from '../../state/toast.ts';
import { settle } from '../home/home.setup.tsx';
import { buttonWith, click, dialogs, labRun, mountTower, openDialog, signInAsh, stopFollowingLinks, stubBrowser, text, towerRun, towerServer } from './tower.setup.tsx';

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

const pickBar = (main: HTMLElement) => main.querySelector('.tw-pick-bar')!;
const goButton = (main: HTMLElement) => pickBar(main).querySelector<HTMLButtonElement>(':scope > .btn.primary')!;
const cellOf = (main: HTMLElement, name: string) => main.querySelector<HTMLElement>(`.party-cell[aria-label="Ver la ficha de ${name}"]`)!;

async function chooseFromSheet(main: HTMLElement, name: string) {
  await click(cellOf(main, name));
  await click(openDialog().querySelector('.prep-info-action .btn')!);
}

test('the lab greets you with the professor, the rumor and the offers, and draws its map', async () => {
  towerServer({ data: { run: labRun({ twist: 'night' }), last: null, records: [] } });
  signInAsh();
  const play = vi.spyOn(music, 'play');
  const { main } = await mountTower();
  expect(play).toHaveBeenCalledWith('track:laboratory');
  const page = main.querySelector('section.tw-page.picking')!;
  expect(text(page.querySelector('.tw-top .tw-floor-pill'))).toBe('Laboratorio');
  expect(page.querySelector('.tw-top .tw-twist')?.getAttribute('aria-label')).toBe('Rumor: Noche cerrada');
  expect(page.querySelector('.tw-map')?.getAttribute('aria-label')).toBe('Laboratorio del Profesor Oak');
  expect(page.querySelector('.tw-map canvas.tw-map-canvas')).not.toBeNull();
  expect(text(page.querySelector('.tw-say .tw-speaker'))).toBe('Profesor Oak');
  expect(text(page.querySelector('.tw-say .tw-say-text'))).toContain('«Noche cerrada».');
  expect(page.querySelector('.tw-say')?.classList.contains('tw-talk-done')).toBe(true);
  expect(page.querySelector('.tw-pick')?.hasAttribute('hidden')).toBe(false);
  expect(text(page.querySelector('.tw-rumor .tw-rumor-chip'))).toBe('Rumor: Noche cerrada');
  expect(page.querySelectorAll('.party-row .party-cell').length).toBe(4);
  expect(text(goButton(main))).toBe('Elige 3 más');
  expect(goButton(main).disabled).toBe(true);
});

test('on a phone the lab waits for a tap on the speech before showing the offers', async () => {
  stubBrowser({ desk: false });
  towerServer({ data: { run: labRun(), last: null, records: [] } });
  signInAsh();
  const { main } = await mountTower();
  expect(main.querySelector('.tw-pick')?.hasAttribute('hidden')).toBe(true);
  expect(text(main.querySelector('.tw-tap-hint'))).toBe('Toca para seguir');
  await click(main.querySelector('.tw-say')!);
  expect(main.querySelector('.tw-pick')?.hasAttribute('hidden')).toBe(false);
  expect(main.querySelector('.tw-tap-hint')).toBeNull();
  expect(main.querySelector('section.tw-page')?.classList.contains('picking')).toBe(true);
  expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
});

test('the offer sheet shows the type defenses and the line, and picks or drops the starter in order', async () => {
  towerServer({ data: { run: labRun(), last: null, records: [] } });
  signInAsh();
  const { main } = await mountTower();
  await click(cellOf(main, 'Charmander'));
  const sheet = openDialog();
  expect(sheet.className).toBe('info-dlg');
  expect(sheet.getAttribute('aria-label')).toBe('Charmander');
  expect(text(sheet.querySelector('header p.muted.small'))).toBe('Nv 8 · tope del piso 12');
  expect(text(sheet.querySelector('.prep-matchup.tw-defense .tag-weak'))).toBe('Débil ante');
  expect(text(sheet.querySelector('.tw-evo-line'))).toContain('Nv 16');
  expect(text(sheet.querySelector('.prep-info-action .btn.primary'))).toBe('Elegir · 1º de 3');
  await click(sheet.querySelector('.prep-info-action .btn')!);
  expect(dialogs()).toEqual([]);
  expect(cellOf(main, 'Charmander').classList.contains('selected')).toBe(true);
  expect(text(cellOf(main, 'Charmander').querySelector('.slot-num'))).toBe('1');
  expect(pickBar(main).querySelector('.tw-chosen-slot')?.getAttribute('aria-label')).toBe('Quitar a Charmander');

  await click(cellOf(main, 'Charmander'));
  expect(text(openDialog().querySelector('.prep-info-action .btn'))).toBe('Quitar del equipo (1º)');
  await click(openDialog().querySelector('.prep-info-action .btn')!);
  expect(cellOf(main, 'Charmander').classList.contains('selected')).toBe(false);
});

test('a fourth starter is refused until you drop one from the chosen slots', async () => {
  towerServer({ data: { run: labRun(), last: null, records: [] } });
  signInAsh();
  const { main } = await mountTower();
  for (const name of ['Charmander', 'Squirtle', 'Bulbasaur']) await chooseFromSheet(main, name);
  expect(text(goButton(main))).toBe('¡Vamos!');
  expect(goButton(main).disabled).toBe(false);
  await click(cellOf(main, 'Pikachu'));
  const full = openDialog().querySelector<HTMLButtonElement>('.prep-info-action .btn')!;
  expect(text(full)).toBe('Ya elegiste 3: quita uno primero');
  expect(full.disabled).toBe(true);
  await click(openDialog().querySelector('.info-close')!);
  await click(pickBar(main).querySelector('.tw-chosen-slot')!);
  expect(text(goButton(main))).toBe('Elige 1 más');
  expect(toastState().visible).toBe(false);
});

test('starting the climb drafts the picked offers, remembers the stairs and opens the first floor', async () => {
  const sent = towerServer({ data: { run: labRun(), last: null, records: [] }, routes: { 'POST /api/tower/draft': () => ({ run: towerRun({ floor: 1, cleared: 0 }) }) } });
  signInAsh();
  const { main } = await mountTower();
  for (const name of ['Squirtle', 'Charmander', 'Bulbasaur']) await chooseFromSheet(main, name);
  await click(goButton(main));
  await settle();
  expect(sent.find((request) => request.path === '/api/tower/draft')?.body).toEqual({ offers: ['o2', 'o1', 'o3'] });
  expect(JSON.parse(localStorage.getItem('tower-entries')!)).toMatchObject({ run: 'run1', entries: { '1:fork': expect.anything(), '1:floor': expect.anything() } });
  expect(text(main.querySelector('.tw-foe-head h2'))).toBe('Joven Tomás');
});

test('cancelling from the lab asks before abandoning', async () => {
  towerServer({ data: { run: labRun(), last: null, records: [] } });
  signInAsh();
  const { main } = await mountTower();
  await click(buttonWith(main.querySelector('.tw-pick .tw-panel-head')!, 'Cancelar'));
  expect(openDialog().getAttribute('aria-label')).toBe('¿Abandonar la subida?');
});

test('a failed animated draft returns to picking so editing starters keeps ¡Vamos! in sync', async () => {
  const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query.includes('min-width'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
  towerServer({
    data: { run: labRun(), last: null, records: [] },
    routes: {
      'POST /api/tower/draft': () => {
        throw new Error('Error de red');
      },
    },
  });
  signInAsh();
  const { main } = await mountTower();
  for (const name of ['Squirtle', 'Charmander', 'Bulbasaur']) await chooseFromSheet(main, name);
  vi.useFakeTimers();
  try {
    fireEvent.click(goButton(main));
    await vi.advanceTimersByTimeAsync(4000);
    expect(goButton(main).disabled).toBe(false);
    expect(main.querySelector('section.tw-page')?.classList.contains('picking')).toBe(true);
    fireEvent.click(pickBar(main).querySelector('.tw-chosen-slot')!);
    await vi.advanceTimersByTimeAsync(0);
    expect(goButton(main).disabled).toBe(true);
    fireEvent.click(cellOf(main, 'Squirtle'));
    await vi.advanceTimersByTimeAsync(0);
    fireEvent.click(openDialog().querySelector('.prep-info-action .btn')!);
    await vi.advanceTimersByTimeAsync(0);
    expect(goButton(main).disabled).toBe(false);
  } finally {
    vi.useRealTimers();
    matchMedia.mockRestore();
  }
});
