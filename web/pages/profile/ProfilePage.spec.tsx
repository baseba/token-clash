import { flush } from 'solid-js';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { CONTRIBUTOR_TIP } from '../../trainer/ContributorBadge.tsx';
import { forgetSession, me } from '../../auth/session.ts';
import { restoreTheme, RETRO_KEY, THEME_KEY } from '../../theme/theme.ts';
import { toastState } from '../../state/toast.ts';
import { settle } from '../home/home.setup.tsx';
import { ashWithShop, fakeDialogs, item, mountPages, profileServer, SHOP, signInAs, stopFollowingLinks, stubMotion } from './profile.setup.tsx';

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
const shopCards = (main: HTMLElement) => [...main.querySelectorAll('.shop-grid > .shop-card')];
const cardNames = (main: HTMLElement) => shopCards(main).map((card) => text(card.querySelector('.shop-info b')));
const tab = (main: HTMLElement, label: string) => [...main.querySelectorAll<HTMLButtonElement>('.shop-tabs .seg-item')].find((button) => text(button) === label)!;
const pill = (main: HTMLElement, label: string) => [...main.querySelectorAll<HTMLButtonElement>('.pill-group .pill')].find((button) => text(button)?.startsWith(label))!;
const confirmDialog = (main: HTMLElement) => main.querySelector<HTMLDialogElement>('dialog.confirm-dlg')!;
const toastText = () => {
  const message = toastState().message;
  return (Array.isArray(message) ? message : [message]).map((part) => (typeof part === 'string' ? part : (part as Node).textContent)).join('');
};

beforeAll(fakeDialogs);
beforeEach(() => {
  forgetSession();
  localStorage.clear();
  restoreTheme();
  flush();
  stubMotion(false);
});
afterEach(() => {
  stopFollowingLinks();
  cleanup();
  vi.unstubAllGlobals();
});

test('signed out, /perfil shows the landing and never asks for the shop', async () => {
  const sent = profileServer();
  const { main } = await mountPages('/perfil');
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(document.title).toBe('Token Clash');
  expect(sent.map((request) => request.path)).not.toContain('/api/shop');
});

test('signed in, /perfil waits on the shop with its loading screen, then shows the profile titled Perfil', async () => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  profileServer({ routes: { 'GET /api/shop': async () => (await held, { shop: SHOP }) } });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  expect(text(main.querySelector('.loading-screen .loading-text'))).toBe('Abriendo tu perfil…');
  expect(document.title).toBe('Perfil · Token Clash');
  release();
  await settle();
  await settle();
  expect(main.querySelector('.loading-screen')).toBeNull();
  expect(text(main.querySelector('.profile-head h1'))).toBe('Ash');
});

test('a shop that fails to load shows why', async () => {
  profileServer({
    routes: {
      'GET /api/shop': () => {
        throw new Error('Se cayó la tienda');
      },
    },
  });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  expect(text(main.querySelector('.card.banner h2'))).toBe('No pude abrir tu perfil');
  expect(text(main.querySelector('.card.banner p.muted'))).toBe('Se cayó la tienda');
});

test('the head shows the avatar with its frame, the name, the skin title and the record, and the account button asks for a password when there is none', async () => {
  profileServer({ me: ashWithShop({ hasPassword: false, frame: 'bronze' }) });
  signInAs(ashWithShop({ hasPassword: false, frame: 'bronze' }));
  const { main } = await mountPages('/perfil');
  const head = main.querySelector('section.card.shop-head.profile-head')!;
  expect(head.querySelector('.profile-identity .avatar.avatar-lg.ring-bronze img.trainer-img')).not.toBeNull();
  expect(text(head.querySelector('.profile-name-line h1'))).toBe('Ash');
  expect(head.querySelector('.profile-name-line .chip.contributor')).toBeNull();
  expect(head.querySelector('.profile-meta .trainer-title.skin-title')?.getAttribute('data-tip')).toBe('Youngster ♂');
  expect(text(head.querySelector('.profile-meta .chip'))).toBe('3V · 1D');
  const account = head.querySelector<HTMLButtonElement>('button.account-open')!;
  expect(account.classList.contains('needs-password')).toBe(true);
  expect(account.getAttribute('aria-label')).toBe('Tu cuenta');
  expect(account.dataset.tip).toBe('Agrega una contraseña para entrar desde otros dispositivos');
  expect(text(account)).toBe('Cuenta, nombre y contraseña');
});

test('your own profile shows the contributor badge next to your name when you contributed code to the game', async () => {
  profileServer({ me: ashWithShop({ github: 'ash-ketchum', contributor: true }) });
  signInAs(ashWithShop({ github: 'ash-ketchum', contributor: true }));
  const { main } = await mountPages('/perfil');
  const badge = main.querySelector('.profile-head .profile-name-line .chip.contributor');
  expect(text(badge)).toBe('Contributor');
  expect(badge?.getAttribute('data-tip')).toBe(CONTRIBUTOR_TIP);
});

test('the theme picker offers classic and the nine regions as radios, each painted in its own theme, with classic checked', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const picker = main.querySelector('.theme-section [role="radiogroup"]')!;
  expect(picker.getAttribute('aria-label')).toBe('Tema');
  const radios = [...picker.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  expect(radios.map((radio) => [radio.dataset.theme, text(radio.querySelector('.theme-region')), text(radio.querySelector('.theme-games'))])).toEqual([
    ['classic', 'Clásico', 'Token Clash'],
    ['kanto', 'Kanto', 'Rojo y Azul'],
    ['johto', 'Johto', 'Oro y Plata'],
    ['hoenn', 'Hoenn', 'Rubí y Zafiro'],
    ['sinnoh', 'Sinnoh', 'Diamante y Perla'],
    ['unova', 'Teselia', 'Negro y Blanco'],
    ['kalos', 'Kalos', 'X e Y'],
    ['alola', 'Alola', 'Sol y Luna'],
    ['galar', 'Galar', 'Espada y Escudo'],
    ['paldea', 'Paldea', 'Escarlata y Púrpura'],
  ]);
  expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['true', ...Array(9).fill('false')]);
  expect(radios.map((radio) => radio.tabIndex)).toEqual([0, ...Array(9).fill(-1)]);
  expect(radios[3].querySelectorAll('.theme-swatches i')).toHaveLength(4);
});

test('clicking a theme paints the page with it at once, checks it and remembers it on this device', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const kalos = main.querySelector<HTMLButtonElement>('.theme-card[data-theme="kalos"]')!;
  fireEvent.click(kalos);
  await settle();
  expect(document.documentElement.dataset.theme).toBe('kalos');
  expect(localStorage.getItem(THEME_KEY)).toBe('kalos');
  expect(kalos.getAttribute('aria-checked')).toBe('true');
  expect(kalos.tabIndex).toBe(0);
  expect(main.querySelector('.theme-card[data-theme="classic"]')?.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(main.querySelector('.theme-card[data-theme="classic"]')!);
  await settle();
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  expect(localStorage.getItem(THEME_KEY)).toBeNull();
});

test('arrow keys, Home and End move the theme choice and the focus around the group, wrapping at the ends', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const radio = (theme: string) => main.querySelector<HTMLButtonElement>(`.theme-card[data-theme="${theme}"]`)!;
  fireEvent.keyDown(radio('classic'), { key: 'ArrowLeft' });
  await settle();
  expect(document.documentElement.dataset.theme).toBe('paldea');
  expect(document.activeElement).toBe(radio('paldea'));
  fireEvent.keyDown(radio('paldea'), { key: 'ArrowRight' });
  await settle();
  expect(document.activeElement).toBe(radio('classic'));
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  fireEvent.keyDown(radio('classic'), { key: 'ArrowDown' });
  await settle();
  expect(radio('kanto').getAttribute('aria-checked')).toBe('true');
  fireEvent.keyDown(radio('kanto'), { key: 'End' });
  await settle();
  expect(localStorage.getItem(THEME_KEY)).toBe('paldea');
  fireEvent.keyDown(radio('paldea'), { key: 'Home' });
  await settle();
  expect(document.activeElement).toBe(radio('classic'));
  fireEvent.keyDown(radio('classic'), { key: 'Enter' });
  await settle();
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
});

test('the retro switch under the themes turns retro mode on and off at once and remembers it on this device', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const retro = main.querySelector<HTMLInputElement>('.theme-section input[role="switch"]')!;
  expect(text(retro.closest('label'))).toBe('Modo retro');
  expect(retro.checked).toBe(false);
  fireEvent.click(retro);
  await settle();
  expect(retro.checked).toBe(true);
  expect(document.documentElement.hasAttribute('data-retro')).toBe(true);
  expect(localStorage.getItem(RETRO_KEY)).toBe('1');
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  fireEvent.click(retro);
  await settle();
  expect(retro.checked).toBe(false);
  expect(document.documentElement.hasAttribute('data-retro')).toBe(false);
  expect(localStorage.getItem(RETRO_KEY)).toBeNull();
});

test('the retro switch starts on when this device already chose retro mode', async () => {
  localStorage.setItem(RETRO_KEY, '1');
  restoreTheme();
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  expect(main.querySelector<HTMLInputElement>('.theme-section input[role="switch"]')?.checked).toBe(true);
});

test('the shop opens on Poké Balls with the free one first, the balance with its ledger and a link to recycling', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  expect(text(main.querySelector('.shop-title h2'))).toBe('Tienda');
  const coins = main.querySelector<HTMLElement>('.shop-balance .shop-coins')!;
  expect(text(coins)).toBe('500 M');
  expect(coins.dataset.tip).toBe('550 M de tu save (subido hace 5 min) + 50 M reciclados − 100 M gastados');
  expect(coins.dataset.tipNote).toBe('Crece cuando subes tu save o reciclas repetidos.');
  expect(main.querySelector('.shop-balance a.btn[href="/reciclaje"][data-link]')).not.toBeNull();
  expect([...main.querySelectorAll('.shop-tabs .seg-item')].map((button) => [text(button), button.getAttribute('aria-pressed')])).toEqual([
    ['Poké Balls', 'true'],
    ['Marcos de ventana', 'false'],
    ['Marcos de perfil', 'false'],
    ['Entrenadores', 'false'],
  ]);
  expect(cardNames(main)).toEqual(['Poké Ball', 'Super Ball', 'Ultra Ball', 'Master Ball']);
  expect(shopCards(main).map((card) => card.className)).toEqual(['shop-card state-owned', 'shop-card state-equipped is-equipped rarity-common', 'shop-card state-buy rarity-rare', 'shop-card state-buy rarity-legendary']);
  expect([...main.querySelectorAll('.pill-group .pill')].map((button) => [text(button), button.getAttribute('aria-pressed')])).toEqual([
    ['Todo4', 'true'],
    ['Obtenidos2', 'false'],
    ['No obtenidos2', 'false'],
  ]);
  expect(main.querySelector<HTMLElement>('.trainer-filters')!.hidden).toBe(true);
  expect(main.querySelector<HTMLButtonElement>('.shop-more')!.hidden).toBe(true);
});

test('each card offers what fits: equip what you own, buy what you can afford, and a disabled price with what is missing', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const [free, equipped, affordable, expensive] = shopCards(main);
  expect(text(free.querySelector('.shop-action > button:last-child'))).toBe('Equipar');
  expect(text(equipped.querySelector('.shop-action .ready-chip'))).toBe('Equipado');
  expect(text(affordable.querySelector('.shop-action .btn.primary'))).toBe('300 M');
  const tooMuch = expensive.querySelector<HTMLButtonElement>('.shop-action .btn.primary')!;
  expect(tooMuch.disabled).toBe(true);
  expect(tooMuch.dataset.tip).toBe('Te faltan 1500 M');
  expect(free.querySelector('.shop-ball img')?.getAttribute('src')).toBe('/anims/ui/pb.png?v=test');
  expect(free.querySelectorAll('.shop-ball img')[1]?.getAttribute('src')).toBe('/anims/ui/pb_open.png?v=test');
  expect(free.querySelector('.shop-try')?.getAttribute('aria-label')).toBe('Ver Poké Ball en combate');
  expect(free.querySelector('.tile-corner')?.getAttribute('data-tip')).toBe('Obtenido');
});

test('tabs, search, ownership and rarity filter the cards and keep the counts live', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  fireEvent.click(tab(main, 'Marcos de perfil'));
  await settle();
  expect(cardNames(main)).toEqual(['Sin marco', 'Marco de bronce', 'Marco de oro']);
  expect(main.querySelector('.shop-card .avatar.avatar-lg.ring-bronze')).not.toBeNull();
  fireEvent.click(pill(main, 'No obtenidos'));
  await settle();
  expect(cardNames(main)).toEqual(['Marco de oro']);
  expect(pill(main, 'No obtenidos').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(pill(main, 'Todo'));
  const search = main.querySelector<HTMLInputElement>('.shop-toolbar .search-field input[type="search"]')!;
  search.value = '  BRON ';
  fireEvent.input(search);
  await settle();
  expect(cardNames(main)).toEqual(['Marco de bronce']);
  expect([...main.querySelectorAll('.pill-count')].map(text)).toEqual(['1', '1', '0']);
  search.value = '';
  fireEvent.input(search);
  const rarity = main.querySelector<HTMLSelectElement>('select.rarity-select')!;
  expect([...rarity.options].map((option) => option.text)).toEqual(['Todas las rarezas', 'Gratis', 'Común', 'Raro', 'Épico', 'Legendario', 'Mítico']);
  rarity.value = 'epic';
  fireEvent.change(rarity);
  await settle();
  expect(cardNames(main)).toEqual(['Marco de oro']);
  fireEvent.click(tab(main, 'Marcos de ventana'));
  rarity.value = '';
  fireEvent.change(rarity);
  await settle();
  expect(cardNames(main)).toEqual(['Ventana normal', 'Ventana Grafito']);
  expect(main.querySelector('.shop-card .say-sample.win-theme.win-5')).not.toBeNull();
  rarity.value = 'mythic';
  fireEvent.change(rarity);
  await settle();
  expect(text(main.querySelector('.shop-grid > p.muted'))).toBe('No hay nada con ese filtro.');
});

test('trainers show as family tiles, 72 at a time, with their own category and gender filters', async () => {
  profileServer();
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  fireEvent.click(tab(main, 'Entrenadores'));
  await settle();
  const tiles = () => [...main.querySelectorAll('.trainer-tiles > .trainer-tile')];
  expect(main.querySelector('.shop-grid')).toBeNull();
  expect(tiles()).toHaveLength(72);
  const more = main.querySelector<HTMLButtonElement>('.shop-more')!;
  expect(more.hidden).toBe(false);
  expect(text(more)).toMatch(/^Ver más \(\d+\)$/);
  const total = 72 + Number(/\d+/.exec(text(more)!)![0]);
  fireEvent.click(more);
  await settle();
  expect(tiles()).toHaveLength(Math.min(total, 144));
  expect(main.querySelector<HTMLElement>('.trainer-filters')!.hidden).toBe(false);
  const [category, gender] = main.querySelectorAll<HTMLSelectElement>('.trainer-filters select');
  expect([...category.options].map((option) => option.value)).toEqual(['', 'class', 'shop', 'variant', 'gym', 'elite', 'champion', 'villain', 'special']);
  expect([...gender.options].map((option) => option.text)).toEqual(['Ambos géneros', '♂ Hombres', '♀ Mujeres']);
  category.value = 'champion';
  fireEvent.change(category);
  await settle();
  expect(tiles().map((tile) => text(tile.querySelector('.tile-name')))).toEqual(['Leon']);
  category.value = '';
  fireEvent.change(category);
  const search = main.querySelector<HTMLInputElement>('.shop-toolbar .search-field input')!;
  search.value = 'youngster';
  fireEvent.input(search);
  await settle();
  const youngster = tiles().find((tile) => text(tile.querySelector('.tile-name')) === 'Youngster')!;
  expect(youngster.className).toBe('trainer-tile state-equipped rarity-common');
  expect(youngster.getAttribute('aria-label')).toBe('Youngster: En uso');
  expect(text(youngster.querySelector('.tile-sub'))).toBe('En uso');
  expect(youngster.querySelector('.tile-colors')?.className).toBe('tile-colors');
  expect(text(youngster.querySelector('.tile-colors'))).toMatch(/^\d+\/\d+$/);
  gender.value = '♀';
  fireEvent.change(gender);
  await settle();
  expect(tiles().find((tile) => text(tile.querySelector('.tile-name')) === 'Youngster')?.querySelector('img')?.getAttribute('src')).toBe('/trainers/youngster_m.png?v=test');
});

test('buying asks first with the price and the balance after, then buys, plays the sound, updates the balance and says so', async () => {
  const bought = { ...SHOP, balance: 200_000_000, spent: 400_000_000, owned: [...SHOP.owned, 'ball:ub'], items: SHOP.items.map((entry) => (entry.id === 'ball:ub' ? { ...entry, owned: true } : entry)) };
  const sent = profileServer({ routes: { 'POST /api/shop/buy': () => ({ shop: bought }) } });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  fireEvent.click(shopCards(main)[2].querySelector('.shop-action .btn.primary')!);
  await settle();
  const dialog = confirmDialog(main);
  expect(dialog.open).toBe(true);
  expect(text(dialog.querySelector('.buy-head h2'))).toBe('Ultra Ball');
  expect(text(dialog.querySelector('.buy-head .rarity-tag.rarity-rare'))).toBe('Raro');
  expect([...dialog.querySelectorAll('.buy-summary dd')].map(text)).toEqual(['300 M', '200 M']);
  expect(dialog.querySelector('.shop-confirm-preview.kind-ball .shop-ball')).not.toBeNull();
  fireEvent.click([...dialog.querySelectorAll('button')].find((button) => text(button) === 'Comprar')!);
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/shop/buy', method: 'POST', body: { item: 'ball:ub' } });
  expect(dialog.open).toBe(false);
  expect(toastText()).toBe(' Compraste Ultra Ball');
  expect(text(main.querySelector('.shop-coins'))).toBe('200 M');
  expect(me()?.shop?.balance).toBe(200_000_000);
  expect(text(shopCards(main)[2].querySelector('.shop-action > button:last-child'))).toBe('Equipar');
});

test('a refused purchase says why and lets you try again', async () => {
  profileServer({
    routes: {
      'POST /api/shop/buy': () => {
        throw new Error('No te alcanza');
      },
    },
  });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  fireEvent.click(shopCards(main)[2].querySelector('.shop-action .btn.primary')!);
  await settle();
  const buy = [...confirmDialog(main).querySelectorAll<HTMLButtonElement>('button')].find((button) => text(button) === 'Comprar')!;
  fireEvent.click(buy);
  await settle();
  await settle();
  expect(toastText()).toBe('No te alcanza');
  expect(confirmDialog(main).open).toBe(true);
  expect(buy.disabled).toBe(false);
});

test('equipping a cosmetic sends it, marks it equipped and keeps the free one as null', async () => {
  const equippedFree = { ...SHOP, equipped: { ...SHOP.equipped, ball: null } };
  const sent = profileServer({ routes: { 'PUT /api/me/equip': () => ({ shop: equippedFree }) } });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  fireEvent.click(shopCards(main)[0].querySelector('.shop-action > button:last-child')!);
  await settle();
  await settle();
  expect(sent.at(-1)).toEqual({ path: '/api/me/equip', method: 'PUT', body: { kind: 'ball', key: null } });
  expect(toastText()).toBe('Equipaste Poké Ball');
  expect(me()?.shop?.equipped.ball).toBeNull();
});

test('a locked recolor that needs its original shows what it needs instead of a price', async () => {
  profileServer({ shop: { ...SHOP, items: [...SHOP.items, item('ball', 'lb', 'Lujo Ball', 'rare', 300_000_000, { requiresName: 'Hermanas misteriosas', available: false })] } });
  signInAs(ashWithShop());
  const { main } = await mountPages('/perfil');
  const locked = shopCards(main).find((card) => text(card.querySelector('.shop-info b')) === 'Lujo Ball')!;
  expect(locked.className).toContain('state-locked');
  const note = locked.querySelector<HTMLElement>('.shop-locked')!;
  expect(text(note)).toBe('Primero Hermanas misteriosas · 300 M');
  expect(note.dataset.tip).toBe('Desbloquea a Hermanas misteriosas para poder comprarla');
});

test('the profile page ignores a shop answer that arrives after leaving it', async () => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const sent = profileServer({ routes: { 'GET /api/shop': async () => (await held, { shop: SHOP }) } });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  signInAs(ashWithShop());
  const { main, navigate } = await mountPages('/perfil');
  navigate('/stats');
  await settle();
  release();
  await settle();
  await settle();
  expect(main.querySelector('.shop-section')).toBeNull();
  expect(sent.map((request) => request.path)).not.toContain('/api/me/achievements');
});
