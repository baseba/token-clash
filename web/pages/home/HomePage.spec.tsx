import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { compact } from '../../lib/format.ts';
import { forgetSession, me, rememberSession, setMe } from '../../state/session.ts';
import { loadSprites } from '../../state/sprites.ts';
import { toastState } from '../../state/toast.ts';
import { HomePage } from './HomePage.tsx';
import { answering, FakeSocket, KEY, mountAt, settle, trainer } from './home.setup.tsx';

const onScreen = (phone: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query === '(max-width: 640px)' }));
const ACHIEVEMENTS = { 'GET /api/me/achievements': () => ({ sprites: [] }), 'GET /api/tower': () => ({ run: null }) };

beforeEach(() => {
  forgetSession();
  localStorage.clear();
  onScreen(false);
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mountHome = (url = '/') => mountAt(url, () => <HomePage />);

test('signed out, / is the landing: the hero with its three demo Pokémon, the access card, and the body marked signed out until the page goes', async () => {
  answering({
    'GET /upstream/sprites.json?v=dev': () => ({ 'sprites/pokemon/': { 1: ['1.png'], 4: ['4.png'], 7: ['7.png'] } }),
    'GET /animated/index.json?v=dev': () => ({}),
  });
  const { view, main } = await mountHome();
  expect(document.title).toBe('Token Clash');
  expect([...main.children].map((child) => child.className)).toEqual(['hero']);
  expect(main.querySelector('.hero h1')?.textContent).toBe('Tus tokens criaron Pokémon. Ahora a pelear.');
  expect(main.querySelector('.hero p.lead')?.textContent).toMatch(/^Sube el save de PokeTokenBar/);
  expect(main.querySelector('.hero > .access .access-tabs')).not.toBeNull();
  expect(document.body.classList.contains('signed-out')).toBe(true);
  await loadSprites();
  await settle();
  const demo = [...main.querySelectorAll<HTMLImageElement>('.hero-mons > div > .creature > img')];
  expect(demo.map((img) => img.getAttribute('src')?.match(/\/sprites\/pokemon\/(\d+)\.png$/)?.[1])).toEqual(['4', '7', '1']);
  view.unmount();
  expect(document.body.classList.contains('signed-out')).toBe(false);
});

test('the landing opens the fresh start steps with the install command for this server', async () => {
  answering({});
  const { main } = await mountHome();
  const toggle = main.querySelector<HTMLButtonElement>('.hero button.btn.ghost')!;
  const card = main.querySelector<HTMLElement>('.fresh-start')!;
  expect([toggle.textContent, toggle.getAttribute('aria-expanded'), card.hidden]).toEqual([' ¿Aún no tienes PokeTokenBar? Parte de cero', 'false', true]);
  fireEvent.click(toggle);
  await settle();
  expect([toggle.getAttribute('aria-expanded'), card.hidden]).toEqual(['true', false]);
  expect(card.querySelector('h2')?.textContent).toBe('Parte de cero con PokeTokenBar');
  expect(card.querySelector('code.install-command')?.textContent).toBe(`curl -fsSL ${location.origin}/poketokenbar/install.sh | bash -s ${location.origin}`);
  expect(card.querySelector('ol.steps[start="3"]')?.children.length).toBe(3);
});

test('logging in on the landing turns it into the home page on the spot, without the signed-out mark', async () => {
  onScreen(true);
  answering({ 'POST /api/login': () => ({ token: KEY, me: trainer() }), ...ACHIEVEMENTS });
  const { main } = await mountHome();
  (main.querySelector('#luser') as HTMLInputElement).value = 'Ash';
  (main.querySelector('#lpass') as HTMLInputElement).value = 'pikachu123';
  fireEvent.submit(main.querySelector('form.card')!);
  await settle();
  await settle();
  expect(main.querySelector('.hero')).toBeNull();
  expect(main.querySelector('h1')?.textContent).toBe('Hola, Ash');
  expect(document.body.classList.contains('signed-out')).toBe(false);
});

test('with a saved session the page waits for /api/me behind a loading screen instead of flashing the landing', async () => {
  let answer!: (value: unknown) => void;
  answering({ 'GET /api/me': () => new Promise((resolve) => (answer = resolve)), ...ACHIEVEMENTS });
  rememberSession(KEY);
  const { main } = await mountHome();
  expect(main.querySelector('.loading-screen .loading-text')?.textContent).toBe('Cargando…');
  expect(main.querySelector('.hero')).toBeNull();
  expect(document.body.classList.contains('signed-out')).toBe(false);
  answer({ me: trainer() });
  await settle();
  await settle();
  expect(main.querySelector('.loading-screen')).toBeNull();
  expect(main.querySelector('h1')?.textContent).toBe('Hola, Ash');
});

test('a saved session the server no longer knows ends on the landing', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Sesión vencida' }), { status: 401 })));
  rememberSession(KEY);
  const { main } = await mountHome();
  await settle();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
});

test('signed in, the home greets the trainer with their numbers and shows the team in party order with empty slots to fill', async () => {
  answering({ 'GET /api/me': () => ({ me: trainer() }), ...ACHIEVEMENTS });
  rememberSession(KEY);
  const { main, elsewhere } = await mountHome();
  await settle();
  expect(main.querySelector('section .row.between h1')?.textContent).toBe('Hola, Ash');
  const chips = [...main.querySelectorAll('section .row.between .row .chip')];
  expect(chips.map((chip) => [chip.querySelector('svg.glyph')?.getAttribute('class'), chip.textContent])).toEqual([
    ['glyph g-ball', ' 120 Pokémon'],
    ['glyph g-sparkle', ' 3 shiny'],
    ['glyph g-coin', ` ${compact(9_000_000)} tokens`],
  ]);
  expect(chips[2].getAttribute('data-tip')).toBe('Tokens totales según PokeTokenBar');
  expect(main.querySelector('.team-head h2')?.textContent).toBe('Tu equipo 2/6');
  const cells = [...main.querySelectorAll<HTMLAnchorElement>('.party-board .party-row > a.party-cell')];
  expect(cells.map((cell) => [cell.getAttribute('href'), cell.getAttribute('aria-label'), cell.querySelector('.name-plate b')?.textContent])).toEqual([
    ['/coleccion?p=6', 'Editar a Charizard', ' Charizard'],
    ['/coleccion?p=25', 'Editar a Pikachu', 'Pikachu♂'],
    ...Array.from({ length: 4 }, () => ['/coleccion', 'Agregar un Pokémon', '???']),
  ]);
  expect(cells[0].querySelector('.lead-tag')?.textContent).toBe('Líder');
  expect(cells[0].querySelector('.name-plate b svg.g-sparkle')?.getAttribute('aria-label')).toBe('Shiny');
  expect(cells[1].querySelector('.lead-tag')).toBeNull();
  expect(cells[2].hasAttribute('data-link')).toBe(true);
  expect(main.querySelector('.party-board p.hint')?.textContent).toBe('En cada pelea eliges 3 de estos 6. Toca uno para editar sus movimientos y su habilidad en Colección.');
  fireEvent.click(cells[1]);
  await settle();
  expect(elsewhere()).toBe('/coleccion?p=25');
});

test('a trainer without a password is asked to add one first, and "Ahora no" hides it for good on this browser', async () => {
  onScreen(true);
  setMe(trainer({ hasPassword: false }));
  rememberSession(KEY);
  answering({ 'GET /api/me': () => ({ me: me() }), ...ACHIEVEMENTS });
  const first = await mountHome();
  const nudge = first.main.querySelector('section.card.credentials-nudge')!;
  expect(nudge.querySelector('p b')?.textContent).toBe(' Tu cuenta solo vive en este navegador. ');
  expect(nudge.querySelector<HTMLAnchorElement>('a.btn.primary')?.getAttribute('href')).toBe('/perfil#cuenta');
  expect(first.main.querySelector('.install-nudge')).toBeNull();
  fireEvent.click(nudge.querySelector('button.ghost')!);
  await settle();
  expect(first.main.querySelector('.credentials-nudge')).toBeNull();
  expect(first.main.querySelector('.install-nudge')).toBeNull();
  first.view.unmount();
  const again = await mountHome();
  expect(again.main.querySelector('.credentials-nudge')).toBeNull();
  expect(again.main.querySelector('section.card.install-nudge .install-text b')?.textContent).toBe('Instala Token Clash');
});

test('a trainer with a password on a computer sees no nudge at all', async () => {
  setMe(trainer());
  rememberSession(KEY);
  answering({ 'GET /api/me': () => ({ me: me() }), ...ACHIEVEMENTS });
  const { main } = await mountHome();
  expect(main.querySelector('.credentials-nudge, .install-nudge')).toBeNull();
});

test('the install nudge on a phone explains how to install, and closing it keeps it closed across pages', async () => {
  onScreen(true);
  vi.stubGlobal('navigator', { ...navigator, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
  answering({});
  const first = await mountHome();
  const nudge = first.main.querySelector('section.card.install-nudge')!;
  expect(nudge.querySelector('.install-how')?.textContent).toBe('En Safari toca Compartir y luego Agregar a inicio.');
  fireEvent.click(nudge.querySelector('button.install-close')!);
  await settle();
  expect(first.main.querySelector('.install-nudge')).toBeNull();
  first.view.unmount();
  const again = await mountHome();
  expect(again.main.querySelector('.install-nudge')).toBeNull();
});

test('opening the home toasts the trainers unlocked since the last visit, and remembers them', async () => {
  localStorage.setItem('tc_unlocked_u1', 'youngster_m');
  setMe(trainer());
  rememberSession(KEY);
  answering({
    'GET /api/me': () => ({ me: me() }),
    'GET /api/tower': () => ({ run: null }),
    'GET /api/me/achievements': () => ({ sprites: [{ key: 'youngster_m', group: 'class', unlocked: true }, { key: 'lass_f', group: 'class', unlocked: true }, { key: 'red', group: 'starter', unlocked: true }, { key: 'blue', group: 'class', unlocked: false }] }),
  });
  await mountHome();
  await settle();
  const message = toastState().message as (string | Node)[];
  expect(message.map((part) => (typeof part === 'string' ? part : (part as Element).getAttribute('class')))).toEqual(['glyph g-unlock', ' Desbloqueaste a Lass ♀. Elígelo en tu perfil.']);
  expect(localStorage.getItem('tc_unlocked_u1')).toBe('youngster_m,lass_f');
});

test('a trainer without a password but with GitHub linked is not told the account lives only in this browser', async () => {
  setMe(trainer({ hasPassword: false, github: 'ash-ketchum' }));
  rememberSession(KEY);
  answering({ 'GET /api/me': () => ({ me: me() }), ...ACHIEVEMENTS });
  const { main } = await mountHome();
  expect(main.querySelector('.credentials-nudge')).toBeNull();
});
