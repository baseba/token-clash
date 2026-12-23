import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { forgetSession, rememberSession, setMe } from '../../auth/session.ts';
import { loadSprites } from '../../state/sprites.ts';
import { answering, KEY, mountAt, settle, trainer } from '../home/home.setup.tsx';
import type { Pokedex, PokedexEntry } from './pokedex.ts';
import { PokedexPage } from './PokedexPage.tsx';

const species = (id: number, name: string, extra: Partial<PokedexEntry> = {}): PokedexEntry => ({
  id,
  name,
  types: ['grass'],
  stats: [45, 49, 49, 65, 65, 45],
  genus: null,
  entry: null,
  height: null,
  weight: null,
  genderRate: null,
  abilities: [],
  owned: 1,
  shiny: false,
  levels: [12],
  family: [],
  forms: [],
  cosmeticForms: [],
  ...extra,
});

const SEED_LINE = [
  { id: 1, stage: 0, name: 'Bulbasaur' },
  { id: 2, stage: 1, name: 'Ivysaur' },
  { id: 3, stage: 2, name: null },
];

const POKEDEX: Pokedex = {
  total: 7,
  generations: [
    [1, 3],
    [4, 7],
  ],
  registered: 3,
  shinies: 1,
  entries: [
    species(1, 'Bulbasaur', {
      types: ['grass', 'poison'],
      genus: 'Pokémon Semilla',
      entry: 'Una rara semilla le fue plantada en el lomo al nacer.',
      height: 0.7,
      weight: 6.9,
      genderRate: 1,
      abilities: [
        { name: 'Espesura', hidden: false },
        { name: 'Clorofila', hidden: true },
      ],
      owned: 0,
      levels: [],
      family: SEED_LINE,
    }),
    species(2, 'Ivysaur', { types: ['grass', 'poison'], stats: [60, 62, 63, 80, 80, 60], genderRate: -1, owned: 2, shiny: true, levels: [36, 20], family: SEED_LINE }),
    species(4, 'Charmander', { types: ['fire'], stats: [39, 52, 43, 60, 50, 65], owned: 1, levels: [9] }),
  ],
};

const ALOLAN_IVYSAUR = { id: 10002, name: 'Ivysaur de Alola', types: ['ice', 'fairy'], sprite: 'ivysaur-alola' };

const WITH_FORMS: Pokedex = { ...POKEDEX, entries: POKEDEX.entries.map((entry) => (entry.id === 2 ? { ...entry, forms: [ALOLAN_IVYSAUR] } : entry)) };

const SEASONS = [
  { label: 'Forma Primavera', sprite: '4', types: ['fire'] },
  { label: 'Forma Verano', sprite: 'charmander-summer', types: ['fire'] },
];

const WITH_VARIANTS: Pokedex = { ...POKEDEX, entries: POKEDEX.entries.map((entry) => (entry.id === 4 ? { ...entry, cosmeticForms: SEASONS } : entry)) };

const SPRITES = { 'sprites/pokemon/': { ...Object.fromEntries([1, 2, 3, 4].map((id) => [id, [`${id}.png`, `shiny/${id}.png`]])), 'ivysaur-alola': ['10002.png', 'shiny/10002.png'], 'charmander-summer': ['4-summer.png', 'shiny/4-summer.png'], '2-female': ['female/2.png', 'shiny/female/2.png'] } };

const spriteOf = (img: Element | null | undefined) => img?.getAttribute('src')?.match(/sprites\/pokemon\/((?:shiny\/)?(?:female\/)?\d+(?:-[a-z]+)?)\.png$/)?.[1] ?? null;

beforeAll(async () => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  answering({ 'GET /upstream/sprites.json?v=dev': () => SPRITES, 'GET /animated/index.json?v=dev': () => ({}) });
  await loadSprites();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  forgetSession();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const signedIn = () => {
  setMe(trainer());
  rememberSession(KEY);
};

const pokedexServer = (pokedex: Pokedex = POKEDEX) => answering({ 'GET /api/me': () => ({ me: trainer() }), 'GET /api/pokedex': () => ({ pokedex }) });

async function mountPokedex() {
  const mounted = await mountAt('/', () => <PokedexPage />);
  await settle();
  const { main } = mounted;
  const tiles = () => [...main.querySelectorAll<HTMLElement>('.dex-grid > .dex-tile')];
  const tile = (name: string) => tiles().find((candidate) => candidate.querySelector('.dex-name')?.textContent === name)!;
  const dialog = () => main.querySelector<HTMLDialogElement>('dialog.dex-dlg')!;
  return {
    ...mounted,
    tiles,
    tile,
    dialog,
    names: () => tiles().map((candidate) => candidate.querySelector('.dex-name')?.textContent),
    count: () => main.querySelector('.dex-bar > span.muted.small')?.textContent,
    tabs: () => [...main.querySelectorAll<HTMLButtonElement>('.dex-gens > .dex-gen')],
    detail: () => dialog().querySelector<HTMLElement>('.dex-detail'),
    search: async (text: string) => {
      const input = main.querySelector<HTMLInputElement>('.dex-bar .search-field input')!;
      input.value = text;
      fireEvent.input(input);
      await settle();
    },
    show: async (value: string) => {
      const select = main.querySelector<HTMLSelectElement>('.dex-bar select')!;
      select.value = value;
      fireEvent.change(select);
      await settle();
    },
  };
}

test('signed out, the Pokédex asks for a save with the import card and never asks the server for a Pokédex', async () => {
  const sent = pokedexServer();
  const { main } = await mountPokedex();
  expect(document.title).toBe('Pokédex · Token Clash');
  expect(main.querySelector('section.card.banner h2')?.textContent).toBe('Tu Pokédex');
  expect(main.querySelector('section.card.banner p.muted')?.textContent).toBe('Importa tu save para ver qué Pokémon tienes registrados.');
  expect(main.querySelector('section.card.banner + .card h2')?.textContent).toBe('Trae tu equipo');
  expect(main.querySelector('#tpass')).not.toBeNull();
  expect(sent.map((request) => request.path)).not.toContain('/api/pokedex');
});

test('importing a save on the signed-out page opens the Pokédex on the spot', async () => {
  pokedexServer();
  const { main, names } = await mountPokedex();
  signedIn();
  await settle();
  await settle();
  expect(main.querySelector('.card.banner')).toBeNull();
  expect(main.querySelector('.dex-head h1')?.textContent).toBe('Pokédex');
  expect(names()).toEqual(['Bulbasaur', 'Ivysaur', '???']);
});

test('signed in, the page waits for the Pokédex behind its loading screen, then shows the registered count, the shinies and the progress', async () => {
  let answer!: (value: unknown) => void;
  answering({ 'GET /api/me': () => ({ me: trainer() }), 'GET /api/pokedex': () => new Promise((resolve) => (answer = resolve)) });
  signedIn();
  const { main } = await mountPokedex();
  expect(main.querySelector('.loading-screen .loading-text')?.textContent).toBe('Abriendo la Pokédex…');
  answer({ pokedex: POKEDEX });
  await settle();
  await settle();
  expect(main.querySelector('.loading-screen')).toBeNull();
  expect(main.querySelector('.dex-head p')?.textContent).toBe('3 de 7 registrados · 42.9%· 1 shiny');
  expect(main.querySelector('.dex-head p > b')?.textContent).toBe('3');
  expect(main.querySelector('.dex-head .nowrap svg.g-sparkle')).not.toBeNull();
  const progress = main.querySelector<HTMLElement>('.dex-shell .dex-progress')!;
  expect([progress.getAttribute('role'), progress.getAttribute('aria-valuemin'), progress.getAttribute('aria-valuemax'), progress.getAttribute('aria-valuenow')]).toEqual(['progressbar', '0', '7', '3']);
  expect(progress.querySelector('i')?.style.width).toBe('42.9%');
  expect(main.querySelectorAll('.dex-lights[aria-hidden="true"] > i').length).toBe(4);
});

test('a Pokédex that fails to load says so with the server message', async () => {
  answering({ 'GET /api/me': () => ({ me: trainer() }) });
  signedIn();
  const { main } = await mountPokedex();
  await settle();
  expect(main.querySelector('div.card.banner h2')?.textContent).toBe('No pude abrir la Pokédex');
  expect(main.querySelector('div.card.banner p.muted')?.textContent).toBe('No encontrado');
});

test('leaving before the Pokédex arrives drops the late answer without painting anything', async () => {
  let answer!: (value: unknown) => void;
  answering({ 'GET /api/me': () => ({ me: trainer() }), 'GET /api/pokedex': () => new Promise((resolve) => (answer = resolve)) });
  signedIn();
  const { view, main } = await mountPokedex();
  view.unmount();
  answer({ pokedex: POKEDEX });
  await settle();
  expect(main.querySelector('.dex-grid')).toBeNull();
});

test('the grid starts on the first generation with registered, evolution-only and unknown tiles', async () => {
  pokedexServer();
  signedIn();
  const { main, tiles, tile, tabs, count } = await mountPokedex();
  expect(tabs().map((tab) => [tab.textContent, tab.getAttribute('role'), tab.getAttribute('aria-selected')])).toEqual([
    ['Gen I2/3', 'tab', 'true'],
    ['Gen II1/4', 'tab', 'false'],
    ['Todas3/7', 'tab', 'false'],
  ]);
  expect(main.querySelector('.dex-gens')?.getAttribute('aria-label')).toBe('Generación');
  expect(tabs()[0].querySelector<HTMLElement>('.dex-gen-bar')?.style.width).toBe('66.6667%');
  expect(count()).toBe('2 de 3 registrados en la generación I');
  expect(tiles().map((candidate) => [candidate.tagName, candidate.className, candidate.getAttribute('aria-label')])).toEqual([
    ['BUTTON', 'dex-tile is-known by-evolution', 'N.º 0001 Bulbasaur'],
    ['BUTTON', 'dex-tile is-known', 'N.º 0002 Ivysaur'],
    ['DIV', 'dex-tile is-unknown', 'N.º 0003: sin registrar'],
  ]);
  const bulbasaur = tile('Bulbasaur');
  expect(bulbasaur.querySelector('.dex-have')?.textContent).toBe('Evolución');
  expect(bulbasaur.querySelector('.dex-have')?.getAttribute('data-tip')).toBe('Registrado porque uno de tus Pokémon evolucionó de esta especie');
  expect(bulbasaur.querySelector('.dex-shiny-badge')).toBeNull();
  expect(spriteOf(bulbasaur.querySelector('.dex-pic > img.dex-sprite'))).toBe('1');
  expect([...bulbasaur.querySelectorAll<HTMLElement>('.dex-types > i.dex-type')].map((dot) => dot.getAttribute('data-tip'))).toEqual(['Planta', 'Veneno']);
  const ivysaur = tile('Ivysaur');
  expect(ivysaur.querySelector('.dex-have')?.textContent).toBe('×2');
  expect(ivysaur.querySelector('.dex-have')?.getAttribute('data-tip')).toBe('Tienes 2');
  expect(ivysaur.querySelector('.dex-shiny-badge')?.getAttribute('data-tip')).toBe('Lo tienes shiny');
  const unknown = tiles()[2];
  expect([unknown.querySelector('.dex-num')?.textContent, unknown.querySelector('.dex-ball')?.getAttribute('aria-hidden'), unknown.querySelector('.dex-name')?.textContent]).toEqual(['N.º 0003', 'true', '???']);
});

test('the shiny switch on a tile is only on for species caught shiny, swaps the sprite in place, and is remembered without opening the detail', async () => {
  pokedexServer();
  signedIn();
  const first = await mountPokedex();
  const locked = first.tile('Bulbasaur').querySelector<HTMLInputElement>('.toggle-switch input')!;
  expect([locked.disabled, locked.getAttribute('role'), locked.getAttribute('aria-label')]).toEqual([true, 'switch', 'Ver a Bulbasaur shiny']);
  expect(first.tile('Bulbasaur').querySelector('.toggle-switch')?.className).toBe('toggle-switch is-off');
  expect(first.tile('Bulbasaur').querySelector('.toggle-switch')?.getAttribute('data-tip')).toBe('Aún no tienes este shiny');
  const toggle = first.tile('Ivysaur').querySelector<HTMLInputElement>('.toggle-switch input')!;
  expect(first.tile('Ivysaur').querySelector('.toggle-switch')?.getAttribute('data-tip')).toBe('Ver shiny');
  fireEvent.click(toggle);
  await settle();
  expect(toggle.checked).toBe(true);
  expect(first.tile('Ivysaur').className).toBe('dex-tile is-known is-shiny');
  expect(spriteOf(first.tile('Ivysaur').querySelector('img.dex-sprite'))).toBe('shiny/2');
  expect(first.dialog().open).toBe(false);
  expect(localStorage.getItem('tc_dex_shiny')).toBe('[2]');
  first.view.unmount();
  const again = await mountPokedex();
  expect(again.tile('Ivysaur').className).toBe('dex-tile is-known is-shiny');
  expect(again.tile('Ivysaur').querySelector<HTMLInputElement>('.toggle-switch input')?.checked).toBe(true);
});

test('generation tabs switch the grid and the count, and the chosen one is remembered, including all of them', async () => {
  pokedexServer();
  signedIn();
  const first = await mountPokedex();
  fireEvent.click(first.tabs()[1]);
  await settle();
  expect(first.tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
  expect(first.count()).toBe('1 de 4 registrados en la generación II');
  expect(first.names()).toEqual(['Charmander', '???', '???', '???']);
  fireEvent.click(first.tabs()[2]);
  await settle();
  expect(first.count()).toBe('3 de 7 registrados en total');
  expect(first.tiles().length).toBe(7);
  expect(localStorage.getItem('tc_dex_gen')).toBe('-1');
  first.view.unmount();
  const again = await mountPokedex();
  expect(again.tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
});

test('a remembered generation that no longer exists falls back to the first one', async () => {
  localStorage.setItem('tc_dex_gen', '9');
  pokedexServer();
  signedIn();
  const { count } = await mountPokedex();
  expect(count()).toBe('2 de 3 registrados en la generación I');
});

test('a trainer whose first species is from a later generation starts on that generation', async () => {
  pokedexServer({ ...POKEDEX, registered: 1, entries: [POKEDEX.entries[2]] });
  signedIn();
  const { count } = await mountPokedex();
  expect(count()).toBe('1 de 4 registrados en la generación II');
});

test('the show filter keeps registered, missing or shiny species, and an empty result says so', async () => {
  pokedexServer();
  signedIn();
  const { main, names, show, search } = await mountPokedex();
  expect([...main.querySelectorAll('.dex-bar select option')].map((option) => [option.getAttribute('value'), option.textContent])).toEqual([
    ['all', 'Todos'],
    ['have', 'Registrados'],
    ['missing', 'Me faltan'],
    ['shiny', 'Shiny'],
  ]);
  expect(main.querySelector('.dex-bar select')?.getAttribute('aria-label')).toBe('Mostrar');
  await show('have');
  expect(names()).toEqual(['Bulbasaur', 'Ivysaur']);
  await show('missing');
  expect(names()).toEqual(['???']);
  await show('shiny');
  expect(names()).toEqual(['Ivysaur']);
  await search('bulba');
  expect(main.querySelector('.dex-grid > p.muted')?.textContent).toBe('Nada coincide con el filtro.');
  expect(main.querySelector('.dex-bar > span.muted.small')?.textContent).toBe('0 en toda la Pokédex');
  await search('charm');
  await show('all');
  expect(names()).toEqual(['Charmander']);
});

test('search matches names and numbers written plainly, with # or with N.º', async () => {
  pokedexServer();
  signedIn();
  const { main, names, search } = await mountPokedex();
  const input = main.querySelector<HTMLInputElement>('.dex-bar .search-field input')!;
  expect([input.type, input.placeholder, input.getAttribute('aria-label')]).toEqual(['search', 'Buscar por nombre o número…', 'Buscar en la Pokédex']);
  await search('IVY');
  expect(names()).toEqual(['Ivysaur']);
  await search('#3');
  expect(names()).toEqual(['???']);
  await search('N.º 1');
  expect(names()).toEqual(['Bulbasaur']);
  await search('  ');
  expect(names()).toEqual(['Bulbasaur', 'Ivysaur', '???']);
});

test('a tile opens the detail with its facts, base stats and evolution line', async () => {
  pokedexServer();
  signedIn();
  const { tile, tiles, dialog, detail } = await mountPokedex();
  fireEvent.click(tiles()[2]);
  await settle();
  expect(dialog().open).toBe(false);
  fireEvent.click(tile('Bulbasaur'));
  await settle();
  expect(dialog().open).toBe(true);
  const card = detail()!;
  expect(card.querySelector('.dex-close')?.getAttribute('aria-label')).toBe('Cerrar');
  expect(card.querySelector('.dex-detail-top .dex-num')?.textContent).toBe('N.º 0001');
  expect(card.querySelector('.dex-detail-top h2')?.textContent).toBe('Bulbasaur');
  expect(card.querySelector('.dex-detail-top .dex-genus')?.textContent).toBe('Pokémon Semilla');
  expect([...card.querySelectorAll('.dex-detail-top .els .el')].map((chip) => chip.textContent)).toEqual(['Planta', 'Veneno']);
  expect(spriteOf(card.querySelector('.dex-stage > img.dex-big'))).toBe('1');
  expect(card.querySelector('.row.center .muted.small')?.textContent).toBe('Aún no lo tienes shiny');
  expect(card.querySelector('.row.center .toggle-switch input')?.hasAttribute('disabled')).toBe(true);
  expect(card.querySelector('blockquote.dex-entry')?.textContent).toBe('Una rara semilla le fue plantada en el lomo al nacer.');
  expect([...card.querySelectorAll('.dex-facts > div')].map((fact) => [fact.className, fact.querySelector('dt')?.textContent, fact.querySelector('dd')?.textContent])).toEqual([
    ['', 'Altura', '0,7 m'],
    ['', 'Peso', '6,9 kg'],
    ['', 'Género', '♂ 87,5% · ♀ 12,5%'],
    ['wide', 'Habilidades', 'Espesura · Clorofila (oculta)'],
  ]);
  expect(card.querySelector('.dex-facts small.muted')?.textContent).toBe(' (oculta)');
  expect(card.querySelector('.dex-owned')?.textContent).toBe('Registrado porque uno de tus Pokémon evolucionó de esta especie.');
  expect([...card.querySelectorAll('h3')].map((heading) => heading.textContent)).toEqual(['Stats base', 'Línea evolutiva']);
  expect([...card.querySelectorAll('.stat-bars > .stat-row')].map((row) => [row.className, row.querySelector('span')?.textContent, row.querySelector('b')?.textContent, row.querySelector('i')?.style.width ?? null])).toEqual([
    ['stat-row', 'PS', '45', '22.5%'],
    ['stat-row', 'Ataque', '49', '24.5%'],
    ['stat-row', 'Defensa', '49', '24.5%'],
    ['stat-row', 'At. esp.', '65', '32.5%'],
    ['stat-row', 'Def. esp.', '65', '32.5%'],
    ['stat-row', 'Velocidad', '45', '22.5%'],
    ['stat-row total', 'Total', '318', null],
  ]);
  const family = card.querySelector('.dex-family')!;
  expect([...family.children].map((child) => child.className)).toEqual(['dex-stage-group', 'dex-arrow', 'dex-stage-group', 'dex-arrow', 'dex-stage-group']);
  expect([...family.querySelectorAll('.dex-fam')].map((member) => [member.tagName, member.className, member.querySelector('small')?.textContent])).toEqual([
    ['BUTTON', 'dex-fam is-current', 'Bulbasaur'],
    ['BUTTON', 'dex-fam', 'Ivysaur'],
    ['DIV', 'dex-fam is-unknown', '???'],
  ]);
  expect(family.querySelector('.dex-fam.is-unknown .dex-ball.small')).not.toBeNull();
  expect([...family.querySelectorAll('img.dex-fam-pic')].map(spriteOf)).toEqual(['1', '2']);
});

test('the evolution line switches the open detail to another species, and the current one stays put', async () => {
  pokedexServer();
  signedIn();
  const { tile, dialog, detail } = await mountPokedex();
  fireEvent.click(tile('Bulbasaur'));
  await settle();
  fireEvent.click(detail()!.querySelector('.dex-fam.is-current')!);
  await settle();
  expect(detail()!.querySelector('h2')?.textContent).toBe('Bulbasaur');
  fireEvent.click([...detail()!.querySelectorAll('.dex-fam')][1]);
  await settle();
  const card = detail()!;
  expect(dialog().open).toBe(true);
  expect(card.querySelector('h2')?.textContent).toBe('Ivysaur');
  expect(card.querySelector('.dex-genus')).toBeNull();
  expect(card.querySelector('blockquote')).toBeNull();
  expect([...card.querySelectorAll('.dex-facts dd')].map((fact) => fact.textContent)).toEqual(['—', '—', 'Sin género', '']);
  expect(card.querySelector('.dex-owned')?.textContent).toBe('Tienes 2 ejemplares · Nv 36, Nv 20');
  expect([...card.querySelectorAll('.stat-row b')].map((stat) => stat.textContent)).toEqual(['60', '62', '63', '80', '80', '60', '405']);
  expect(spriteOf(card.querySelector('img.dex-big'))).toBe('2');
  expect(card.querySelector('.row.center .muted.small')?.textContent).toBe('Ver shiny');
  expect([...card.querySelectorAll('.dex-fam')].map((member) => member.className)).toEqual(['dex-fam', 'dex-fam is-current', 'dex-fam is-unknown']);
});

test('the shiny switch in the detail paints the stage, the big sprite, the evolution line and the grid behind it', async () => {
  pokedexServer();
  signedIn();
  const { tile, detail } = await mountPokedex();
  fireEvent.click(tile('Ivysaur'));
  await settle();
  const toggle = detail()!.querySelector<HTMLInputElement>('.row.center .toggle-switch input')!;
  expect(toggle.disabled).toBe(false);
  fireEvent.click(toggle);
  await settle();
  expect(detail()!.querySelector('.dex-stage')?.className).toBe('dex-stage is-shiny');
  expect(spriteOf(detail()!.querySelector('img.dex-big'))).toBe('shiny/2');
  expect([...detail()!.querySelectorAll('img.dex-fam-pic')].map(spriteOf)).toEqual(['1', 'shiny/2']);
  expect(tile('Ivysaur').className).toBe('dex-tile is-known is-shiny');
  expect(tile('Ivysaur').querySelector<HTMLInputElement>('.toggle-switch input')?.checked).toBe(true);
  fireEvent.click(toggle);
  await settle();
  expect(detail()!.querySelector('.dex-stage')?.className).toBe('dex-stage');
  expect(tile('Ivysaur').className).toBe('dex-tile is-known');
  expect(localStorage.getItem('tc_dex_shiny')).toBe('[]');
});

test('a species drawn apart by gender offers its female sprite in the detail, and the others do not', async () => {
  pokedexServer();
  signedIn();
  const { tile, detail } = await mountPokedex();
  fireEvent.click(tile('Ivysaur'));
  await settle();
  const genderToggle = detail()!.querySelector<HTMLButtonElement>('[aria-label^="Género de Ivysaur"]')!;
  expect(spriteOf(detail()!.querySelector('img.dex-big'))).toBe('2');
  fireEvent.click(genderToggle);
  await settle();
  expect(spriteOf(detail()!.querySelector('img.dex-big'))).toBe('female/2');
  fireEvent.click(genderToggle);
  await settle();
  expect(spriteOf(detail()!.querySelector('img.dex-big'))).toBe('2');
  fireEvent.click([...detail()!.querySelectorAll('.dex-fam')][0]);
  await settle();
  expect(detail()!.querySelector('.dex-detail-top h2')?.textContent).toBe('Bulbasaur');
  expect(detail()!.querySelector('[aria-label^="Género de Bulbasaur"]')).toBeNull();
});

test('the detail closes from its button, from a click on the backdrop, or from Escape, and a tile opens it again', async () => {
  pokedexServer();
  signedIn();
  const { tile, dialog, detail } = await mountPokedex();
  fireEvent.click(tile('Ivysaur'));
  await settle();
  fireEvent.click(detail()!.querySelector('.dex-close')!);
  await settle();
  expect(dialog().open).toBe(false);
  expect(detail()).toBeNull();
  fireEvent.click(tile('Bulbasaur'));
  await settle();
  fireEvent.click(detail()!);
  await settle();
  expect(dialog().open).toBe(true);
  fireEvent.click(dialog());
  await settle();
  expect(dialog().open).toBe(false);
  fireEvent.click(tile('Bulbasaur'));
  await settle();
  dialog().removeAttribute('open');
  dialog().dispatchEvent(new Event('close'));
  await settle();
  expect(detail()).toBeNull();
  fireEvent.click(tile('Bulbasaur'));
  await settle();
  expect([dialog().open, detail()?.querySelector('h2')?.textContent]).toEqual([true, 'Bulbasaur']);
});

test('a species with regional forms is marked on its tile, and the others are not', async () => {
  pokedexServer(WITH_FORMS);
  signedIn();
  const { tile } = await mountPokedex();
  const badge = tile('Ivysaur').querySelector('.dex-forms-badge');
  expect([badge?.textContent, badge?.getAttribute('data-tip')]).toEqual(['+1', 'Otras formas: Ivysaur de Alola']);
  expect(tile('Bulbasaur').querySelector('.dex-forms-badge')).toBeNull();
});

test('the detail lets you pick a regional form, which swaps the name, the types and the sprite but keeps the number', async () => {
  pokedexServer(WITH_FORMS);
  signedIn();
  const { tile, detail } = await mountPokedex();
  fireEvent.click(tile('Bulbasaur'));
  await settle();
  expect(detail()!.querySelector('.dex-forms')).toBeNull();
  fireEvent.click([...detail()!.querySelectorAll('.dex-fam')][1]);
  await settle();
  const card = detail()!;
  const picker = card.querySelector('.dex-forms')!;
  expect([picker.getAttribute('role'), picker.getAttribute('aria-label')]).toEqual(['group', 'Formas y variantes']);
  const options = () => [...card.querySelectorAll<HTMLButtonElement>('.dex-forms > button.dex-form')];
  expect(options().map((option) => [option.textContent, option.getAttribute('aria-pressed')])).toEqual([
    ['Ivysaur', 'true'],
    ['Ivysaur de Alola', 'false'],
  ]);
  expect(options().map((option) => spriteOf(option.querySelector('img.dex-fam-pic')))).toEqual(['2', '10002']);
  fireEvent.click(options()[1]);
  await settle();
  expect(options().map((option) => option.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  expect(card.querySelector('.dex-detail-top h2')?.textContent).toBe('Ivysaur de Alola');
  expect(card.querySelector('.dex-detail-top .dex-num')?.textContent).toBe('N.º 0002');
  expect([...card.querySelectorAll('.dex-detail-top .els .el')].map((chip) => chip.textContent)).toEqual(['Hielo', 'Hada']);
  expect(spriteOf(card.querySelector('.dex-stage > img.dex-big'))).toBe('10002');
  fireEvent.click(card.querySelector<HTMLInputElement>('.row.center .toggle-switch input')!);
  await settle();
  expect(spriteOf(card.querySelector('.dex-stage > img.dex-big'))).toBe('shiny/10002');
  fireEvent.click(options()[0]);
  await settle();
  expect([card.querySelector('.dex-detail-top h2')?.textContent, spriteOf(card.querySelector('.dex-stage > img.dex-big'))]).toEqual(['Ivysaur', 'shiny/2']);
});

test('a species with variants of the same form is marked on its tile, and its detail picks between them keeping name and types', async () => {
  pokedexServer(WITH_VARIANTS);
  signedIn();
  const { tile, detail, tabs } = await mountPokedex();
  fireEvent.click(tabs()[1]);
  await settle();
  const badge = tile('Charmander').querySelector('.dex-forms-badge');
  expect([badge?.textContent, badge?.getAttribute('data-tip')]).toEqual(['+1', 'Variantes: Forma Verano']);
  fireEvent.click(tile('Charmander'));
  await settle();
  const card = detail()!;
  const options = () => [...card.querySelectorAll<HTMLButtonElement>('.dex-forms > button.dex-form')];
  expect(options().map((option) => [option.textContent, option.getAttribute('aria-pressed'), spriteOf(option.querySelector('img.dex-fam-pic'))])).toEqual([
    ['Forma Primavera', 'true', '4'],
    ['Forma Verano', 'false', '4-summer'],
  ]);
  fireEvent.click(options()[1]);
  await settle();
  expect([card.querySelector('.dex-detail-top h2')?.textContent, [...card.querySelectorAll('.dex-detail-top .els .el')].map((chip) => chip.textContent), spriteOf(card.querySelector('.dex-stage > img.dex-big'))]).toEqual(['Charmander', ['Fuego'], '4-summer']);
});
