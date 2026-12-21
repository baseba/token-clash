import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { App } from './App.tsx';
import { collectionServer, collector, makeDirty } from './pages/collection/collection.setup.tsx';
import { profileServer } from './pages/profile/profile.setup.tsx';
import { recyclingRoutes } from './pages/recycling/recycling.setup.tsx';
import { answering, FakeSocket } from './pages/home/home.setup.tsx';
import { statsServer } from './pages/stats/stats.setup.tsx';
import { ASH as TOUR_ASH, lobby, match, running, TOUR_ID } from './pages/room/tournament/tournament.setup.tsx';
import { challengeOf, lobbyOf, ROOM } from './pages/room/battle/battle.setup.tsx';
import { summaryData, towerServer } from './pages/tower/tower.setup.tsx';
import { forgetSession, rememberSession, setMe, type Me } from './auth/session.ts';

const signIn = (user: Me = ASH) => {
  rememberSession('abcdefghijklmnopqrstuvwxyz012345');
  setMe(user);
};
const ASH: Me = { id: 'u1', name: 'Ash', avatar: 'red', frame: null, wins: 3, losses: 1, hasPassword: true, rosterSize: 6, shinies: 1, totalTokens: 9_000_000, team: [], aiLevels: ['easy', 'mid'], roster: [] };

const currentURL = () => window.location.pathname + window.location.search + window.location.hash;
const settle = async () => {
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};
const popped = async (move: () => void) => {
  const done = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
  move();
  await done;
  await settle();
  await settle();
};
const poppedBack = () => popped(() => window.history.back());
const poppedForward = () => popped(() => window.history.forward());
const linkTo = (href: string, attributes: Record<string, string> = {}) => {
  const link = Object.assign(document.createElement('a'), { href });
  link.setAttribute('data-link', '');
  for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
  document.body.append(link);
  return link;
};
const followLink = (href: string) => {
  const link = linkTo(href);
  fireEvent.click(link);
  link.remove();
};

async function mountAt(url: string) {
  window.history.replaceState(null, '', url);
  const view = render(() => <App />);
  await settle();
  return { view };
}

beforeEach(() => {
  forgetSession();
  window.history.replaceState(null, '', '/');
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('the shell renders the route inside main#app, between the header with its room bar slot and the footer', async () => {
  const app = await mountAt('/');
  expect(app.view.container.querySelector('header.top + .room-bar-slot:empty + main#app:has(> .hero) + footer.credits')).not.toBeNull();
});

for (const url of ['/no-existe', '/no-existe?foo=1#bar', '/entrenador/ab', '/t/x', '/b/x']) {
  test(`an unknown route like ${url} is replaced by the bare home page, which renders the landing`, async () => {
    const before = window.history.length;
    const app = await mountAt(url);
    await settle();
    expect(currentURL()).toBe('/');
    expect(window.history.length).toBe(before);
    expect([...mainOf(app.view).children].map((child) => child.className)).toEqual(['hero']);
    expect(document.body.classList.contains('signed-out')).toBe(true);
  });
}

test('/equipo redirects to /coleccion keeping the query and the hash, replacing the history entry, and the Solid collection renders there', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const before = window.history.length;
  const app = await mountAt('/equipo?p=25#equipo');
  await settle();
  expect(currentURL()).toBe('/coleccion?p=25#equipo');
  expect(window.history.length).toBe(before);
  expect(mainOf(app.view).querySelector(':scope > .coll-page-head h1')?.textContent).toBe('Colección');
  expect(mainOf(app.view).querySelector('.mon-sheet.is-open .panel-side h2')?.textContent).toContain('Pikachu');
});

test('the /coleccion#poketokenbar that the PokeTokenBar update opens lands on its help topic, scrolled into view', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const scrolledInto: Element[] = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledInto.push(this);
  };
  const app = await mountAt('/coleccion#poketokenbar');
  await settle();
  expect(currentURL()).toBe('/ayuda#poketokenbar');
  const topic = mainOf(app.view).querySelector('section.help-topic#poketokenbar')!;
  expect(topic.querySelector('h3')?.textContent).toBe('¿Cómo instalo PokeTokenBar de Token Clash?');
  expect(scrolledInto.at(-1)).toBe(topic);
});

test('a data-link to a help topic scrolls to that topic instead of the top', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const scrolledInto: Element[] = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledInto.push(this);
  };
  const app = await mountAt('/ayuda');
  scrollTo.mockClear();
  fireEvent.click(mainOf(app.view).querySelector<HTMLAnchorElement>('.help-index a[href="/ayuda#modo-hacker"]')!);
  await settle();
  expect(currentURL()).toBe('/ayuda#modo-hacker');
  expect(scrolledInto.at(-1)?.id).toBe('modo-hacker');
  expect(scrollTo).not.toHaveBeenCalled();
});

test('/tienda redirects to /perfil keeping the query, and the Solid profile renders there', async () => {
  profileServer();
  signIn();
  const app = await mountAt('/tienda?compra=marco');
  await settle();
  expect(currentURL()).toBe('/perfil?compra=marco');
  expect(app.view.container.querySelector('main#app > section.card.shop-section')).not.toBeNull();
});

test('a data-link to another route goes through the router with one history entry and scrolls to the top', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const app = await mountAt('/coleccion?p=6');
  scrollTo.mockClear();
  const before = window.history.length;
  followLink('/equipo?p=7');
  await settle();
  await settle();
  expect(currentURL()).toBe('/coleccion?p=7');
  expect(window.history.length).toBe(before + 1);
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);
  expect(mainOf(app.view).querySelector(':scope > .coll-page-head')).not.toBeNull();
});

test('the browser back button from a collection with unsaved changes asks first and stays put when told to', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  window.history.replaceState(null, '', '/pokedex');
  window.history.pushState(null, '', '/coleccion?p=6');
  const app = await mountAt('/coleccion?p=6');
  await settle();
  await makeDirty(mainOf(app.view));
  await poppedBack();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=6');
  expect(mainOf(app.view).querySelector('.save-bar.dirty')).not.toBeNull();
});

test('a header tab with unsaved changes in the collection asks once, then navigates and marks the tab', async () => {
  collectionServer({ me: collector(), routes: recyclingRoutes() });
  signIn(collector());
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const app = await mountAt('/coleccion?p=6');
  await makeDirty(mainOf(app.view));
  const tab = (nav: string) => app.view.container.querySelector<HTMLAnchorElement>(`.nav a[data-nav="${nav}"]`)!;
  expect(tab('collection').getAttribute('aria-current')).toBe('page');
  fireEvent.click(tab('recycling'));
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/reciclaje');
  expect(mainOf(app.view).querySelector('.coll-page-head')).toBeNull();
  expect(tab('recycling').getAttribute('aria-current')).toBe('page');
  expect(tab('collection').hasAttribute('aria-current')).toBe(false);
});

test('going back onto a redirect with unsaved changes asks only once, not again on the redirect hop', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  window.history.replaceState(null, '', '/equipo?p=25');
  window.history.pushState(null, '', '/coleccion?p=6');
  const app = await mountAt('/coleccion?p=6');
  await makeDirty(mainOf(app.view));
  await poppedBack();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=25');
  expect(mainOf(app.view).querySelector('.save-bar.dirty')).toBeNull();
});

const mainOf = (view: { container: HTMLElement }) => view.container.querySelector<HTMLElement>('main#app')!;

test('/ is the Solid home page: the landing renders inside main#app and marks the body signed out', async () => {
  const app = await mountAt('/');
  const main = mainOf(app.view);
  expect(main.querySelector(':scope > .hero h1')?.textContent).toBe('Tus tokens criaron Pokémon. Ahora a pelear.');
  expect(document.body.classList.contains('signed-out')).toBe(true);
});

test('a data-link to an unknown route from the landing comes back to a clean landing at the bare home URL', async () => {
  const app = await mountAt('/');
  followLink('/b/x?foo=1#bar');
  await settle();
  await settle();
  expect(currentURL()).toBe('/');
  expect([...mainOf(app.view).children].map((child) => child.className)).toEqual(['hero']);
  expect(document.body.classList.contains('signed-out')).toBe(true);
});

test('the home tab from a collection with unsaved changes asks first, stays put when told to, and does not leak scroll-to-top onto the next selection', async () => {
  collectionServer({ me: collector() });
  signIn(collector());
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const scrollTo = vi.spyOn(window, 'scrollTo');
  const app = await mountAt('/coleccion?p=6');
  await makeDirty(mainOf(app.view));
  scrollTo.mockClear();
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="home"]')!);
  await settle();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(currentURL()).toBe('/coleccion?p=6');
  expect(mainOf(app.view).querySelector('.hero, .home')).toBeNull();
  expect(mainOf(app.view).querySelector('.save-bar.dirty')).not.toBeNull();
  confirm.mockReturnValue(true);
  fireEvent.click(mainOf(app.view).querySelector<HTMLElement>('.coll-card[aria-label="Editar a Squirtle"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/coleccion?p=7');
  expect(scrollTo).not.toHaveBeenCalled();
});

test('signed out, the collection tab sends the landing back home', async () => {
  const app = await mountAt('/');
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="collection"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/');
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();
});

test('signed out, /torre shows the landing, and signing in opens the Solid tower there', async () => {
  towerServer({ data: summaryData() });
  const app = await mountAt('/torre?piso=3');
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();
  signIn();
  await settle();
  await settle();
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect(mainOf(app.view).querySelector('.hero')).toBeNull();
  expect(mainOf(app.view).querySelector(':scope > section.tw-narrow > .card.tw-end h2')?.textContent).toBe('Caíste en el piso 4');
  expect(document.title).toBe('Torre · Token Clash');
});

test('signing out on /torre leaves the tower and shows the landing there', async () => {
  towerServer({ data: summaryData() });
  signIn();
  const app = await mountAt('/torre');
  await settle();
  expect(mainOf(app.view).querySelector('.tw-end')).not.toBeNull();
  forgetSession();
  await settle();
  expect([...mainOf(app.view).children].map((child) => child.className)).toEqual(['hero']);
});

test('swapping from one landing to another across logout, back and forward keeps body.signed-out and resets the title', async () => {
  towerServer({ data: summaryData() });
  signIn();
  const app = await mountAt('/torre');
  document.title = 'La Torre · Token Clash';
  forgetSession();
  await settle();
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="home"]')!);
  await settle();
  expect(document.body.classList.contains('signed-out')).toBe(true);
  expect(document.title).toBe('Token Clash');
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();

  await poppedBack();
  expect(currentURL()).toBe('/torre');
  expect(document.body.classList.contains('signed-out')).toBe(true);
  expect(document.title).toBe('Token Clash');
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();

  await poppedForward();
  expect(currentURL()).toBe('/');
  expect(document.body.classList.contains('signed-out')).toBe(true);
  expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();
});

const POKEDEX = {
  total: 3,
  generations: [[1, 3]],
  registered: 1,
  shinies: 0,
  entries: [{ id: 1, name: 'Bulbasaur', types: ['grass'], stats: [45, 49, 49, 65, 65, 45], genus: null, entry: null, height: null, weight: null, genderRate: null, abilities: [], owned: 1, shiny: false, levels: [5], family: [], forms: [], cosmeticForms: [] }],
};

const pokedexServer = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/me') return new Response(JSON.stringify({ me: ASH }));
      if (path === '/api/pokedex') return new Response(JSON.stringify({ pokedex: POKEDEX }));
      return new Response(JSON.stringify({ error: 'No encontrado' }), { status: 404 });
    }),
  );

test('/pokedex is a Solid page, and / and /pokedex swap with Back and Forward', async () => {
  const app = await mountAt('/');
  const main = mainOf(app.view);
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="pokedex"]')!);
  await settle();
  expect(currentURL()).toBe('/pokedex');
  expect(document.title).toBe('Pokédex · Token Clash');
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect(main.querySelector(':scope > section.card.banner h2')?.textContent).toBe('Tu Pokédex');
  expect(main.querySelector('.hero')).toBeNull();
  await poppedBack();
  expect(currentURL()).toBe('/');
  expect(main.querySelector('.card.banner')).toBeNull();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(document.body.classList.contains('signed-out')).toBe(true);
  await poppedForward();
  expect(currentURL()).toBe('/pokedex');
  expect(main.querySelector(':scope > section.card.banner h2')?.textContent).toBe('Tu Pokédex');
});

test('an unknown data-link from /pokedex lands on the home page, and Back returns to the pokedex', async () => {
  const app = await mountAt('/pokedex');
  const main = mainOf(app.view);
  expect(main.querySelector(':scope > section.card.banner h2')?.textContent).toBe('Tu Pokédex');
  followLink('/ruta-desconocida');
  await settle();
  await settle();
  expect(currentURL()).toBe('/');
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(main.querySelector('.card.banner')).toBeNull();
  await poppedBack();
  expect(currentURL()).toBe('/pokedex');
  expect(main.querySelector(':scope > section.card.banner h2')?.textContent).toBe('Tu Pokédex');
  expect(main.querySelector('.hero')).toBeNull();
});

test('clicking a nav link scrolls to the top, clicking the current URL scrolls without a history entry, and browser Back and Forward never scroll', async () => {
  pokedexServer();
  signIn();
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const app = await mountAt('/pokedex');
  await settle();
  const tab = (nav: string) => app.view.container.querySelector<HTMLAnchorElement>(`.nav a[data-nav="${nav}"]`)!;
  scrollTo.mockClear();

  fireEvent.click(tab('home'));
  await settle();
  expect(currentURL()).toBe('/');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);

  scrollTo.mockClear();
  const before = window.history.length;
  fireEvent.click(tab('home'));
  await settle();
  expect(currentURL()).toBe('/');
  expect(window.history.length).toBe(before);
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);

  scrollTo.mockClear();
  fireEvent.click(tab('pokedex'));
  await settle();
  expect(currentURL()).toBe('/pokedex');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);

  scrollTo.mockClear();
  await poppedBack();
  expect(currentURL()).toBe('/');
  await poppedForward();
  expect(currentURL()).toBe('/pokedex');
  expect(scrollTo).not.toHaveBeenCalled();
});

const clicksLeftToTheBrowser: [string, () => HTMLAnchorElement, MouseEventInit][] = [
  ['ctrl', () => linkTo('/stats'), { ctrlKey: true }],
  ['meta', () => linkTo('/stats'), { metaKey: true }],
  ['shift', () => linkTo('/stats'), { shiftKey: true }],
  ['alt', () => linkTo('/stats'), { altKey: true }],
  ['middle button', () => linkTo('/stats'), { button: 1 }],
  ['target _blank', () => linkTo('/stats', { target: '_blank' }), {}],
  ['target _BLANK', () => linkTo('/stats', { target: '_BLANK' }), {}],
  ['target _top', () => linkTo('/stats', { target: '_top' }), {}],
  ['download', () => linkTo('/stats', { download: '' }), {}],
  ['another origin', () => linkTo('https://elsewhere.test/stats'), {}],
  ['no data-link', () => Object.assign(document.body.appendChild(document.createElement('a')), { href: '/stats' }), {}],
];

for (const [name, makeLink, init] of clicksLeftToTheBrowser) {
  test(`a link click with ${name} is left to the browser: the router does not follow it`, async () => {
    const app = await mountAt('/');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const link = makeLink();
    let leftToBrowser = false;
    const stopBrowserNavigation = (event: Event) => {
      leftToBrowser = !event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener('click', stopBrowserNavigation);
    fireEvent.click(link, init);
    document.removeEventListener('click', stopBrowserNavigation);
    link.remove();
    await settle();
    expect(leftToBrowser).toBe(true);
    expect(currentURL()).toBe('/');
    expect(scrollTo).not.toHaveBeenCalled();
    expect(mainOf(app.view).querySelector(':scope > .hero')).not.toBeNull();
  });
}

test('a data-link click another handler already took is not followed', async () => {
  await mountAt('/');
  const link = linkTo('/stats');
  link.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(link);
  link.remove();
  await settle();
  expect(currentURL()).toBe('/');
});

const searchFor = async (main: HTMLElement, query: string) => {
  const input = main.querySelector<HTMLInputElement>('#trainer-search')!;
  input.value = query;
  fireEvent.input(input);
  await settle();
  await settle();
  return main.querySelector<HTMLAnchorElement>('#trainer-search-results a.trainer-result')!;
};

test('/stats and /entrenador/:id are Solid pages: search, rival links, Back and Forward swap them with /', async () => {
  statsServer();
  const app = await mountAt('/');
  const main = mainOf(app.view);
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="stats"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/stats');
  expect(document.title).toBe('Stats · Token Clash');
  expect(main.querySelector(':scope > section h1')?.textContent).toBe('Stats');
  expect(document.body.classList.contains('signed-out')).toBe(false);

  fireEvent.click(await searchFor(main, 'ash'));
  await settle();
  await settle();
  expect(currentURL()).toBe('/entrenador/ash01');
  expect(document.title).toBe('Ash · Token Clash');
  expect(main.querySelector('.trainer-head h1')?.textContent).toBe('Ash');

  fireEvent.click(main.querySelector<HTMLAnchorElement>('.recent-vs a.trainer-link[href="/entrenador/misty1"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/entrenador/misty1');
  expect(main.querySelector('.trainer-head h1')?.textContent).toBe('Misty');

  await poppedBack();
  expect(currentURL()).toBe('/entrenador/ash01');
  expect(main.querySelector('.trainer-head h1')?.textContent).toBe('Ash');
  await poppedBack();
  expect(currentURL()).toBe('/stats');
  expect(main.querySelector(':scope > section h1')?.textContent).toBe('Stats');
  await poppedBack();
  expect(currentURL()).toBe('/');
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(main.querySelector('.trainer-head, #trainer-search')).toBeNull();
  await poppedForward();
  expect(currentURL()).toBe('/stats');
  expect(main.querySelector(':scope > .hero')).toBeNull();
});

test('a link from the stats page to a profile scrolls to the top, and browser back does not', async () => {
  statsServer();
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const app = await mountAt('/stats');
  await settle();
  const main = mainOf(app.view);
  scrollTo.mockClear();

  fireEvent.click(await searchFor(main, 'mis'));
  await settle();
  expect(currentURL()).toBe('/entrenador/misty1');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);

  scrollTo.mockClear();
  await poppedBack();
  expect(currentURL()).toBe('/stats');
  expect(scrollTo).not.toHaveBeenCalled();
});

test('/perfil and /reciclaje are Solid pages: signed out each shows the landing, signing in shows the page itself', async () => {
  profileServer({ routes: recyclingRoutes() });
  const app = await mountAt('/perfil');
  const main = mainOf(app.view);
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(document.title).toBe('Token Clash');
  signIn();
  await settle();
  await settle();
  expect(document.title).toBe('Perfil · Token Clash');
  expect(document.body.classList.contains('signed-out')).toBe(false);
  expect(main.querySelector(':scope > section.card.profile-head h1')?.textContent).toBe('Ash');
  fireEvent.click(app.view.container.querySelector<HTMLAnchorElement>('.nav a[data-nav="recycling"]')!);
  await settle();
  await settle();
  expect(currentURL()).toBe('/reciclaje');
  expect(document.title).toBe('Reciclaje · Token Clash');
  expect(main.querySelector(':scope > section.card.recycle-stage .shredder')).not.toBeNull();
  forgetSession();
  await settle();
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
  expect(main.querySelector('.recycle-stage')).toBeNull();
  await poppedBack();
  expect(currentURL()).toBe('/perfil');
  expect(main.querySelector(':scope > .hero')).not.toBeNull();
});

test('nav links between /, /perfil and /reciclaje scroll to the top, and browser back does not', async () => {
  profileServer({ routes: { ...recyclingRoutes(), 'GET /api/me/achievements': () => ({ sprites: [] }), 'GET /api/tower': () => ({ run: null }), 'GET /api/challenges': () => ({ challenges: [] }) } });
  signIn();
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const app = await mountAt('/');
  await settle();
  const nav = (name: string) => app.view.container.querySelector<HTMLAnchorElement>(`.nav a[data-nav="${name}"]`)!;
  for (const [name, path] of [
    ['profile', '/perfil'],
    ['recycling', '/reciclaje'],
    ['home', '/'],
  ]) {
    scrollTo.mockClear();
    fireEvent.click(nav(name));
    await settle();
    expect(currentURL()).toBe(path);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  }
  scrollTo.mockClear();
  await poppedBack();
  expect(currentURL()).toBe('/reciclaje');
  expect(scrollTo).not.toHaveBeenCalled();
});

test('/t/:id renders the Solid tournament, and a link to an id the route does not accept lands on the home page and closes the room', async () => {
  answering({ 'GET /api/me': () => ({ me: TOUR_ASH }), [`GET /api/tournaments/${TOUR_ID}`]: () => ({ tournament: lobby() }) });
  vi.stubGlobal('WebSocket', FakeSocket);
  signIn(TOUR_ASH);
  const app = await mountAt(`/t/${TOUR_ID}`);
  await settle();
  expect(mainOf(app.view).querySelector(':scope > section.tour-head h1')?.textContent).toBe(' Torneo de 4');
  expect(document.querySelector('body > .chat-dock')).not.toBeNull();
  followLink('/t/x');
  await settle();
  await settle();
  expect(currentURL()).toBe('/');
  expect(document.querySelector('body > .chat-dock')).toBeNull();
  expect(mainOf(app.view).querySelector('.tour-head')).toBeNull();
});

test('/b/:id renders the Solid battle with its room bar between the header and main, and a link to an id the route does not accept lands on the home page and closes the room', async () => {
  answering({ 'GET /api/me': () => ({ me: TOUR_ASH }), [`GET /api/challenges/${ROOM}`]: () => ({ challenge: challengeOf() }) });
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  signIn(TOUR_ASH);
  const app = await mountAt(`/b/${ROOM}`);
  await settle();
  expect(document.title).toBe('Ash desafía · Token Clash');
  const room = FakeSocket.opened.at(-1)!;
  room.open();
  room.receive(lobbyOf());
  await settle();
  expect(mainOf(app.view).querySelector(':scope > section.card.duel-lobby h1')?.textContent).toBe('¡Sala completa!');
  expect(app.view.container.querySelector('header.top + .room-bar-slot:has(> .room-bar.is-playing:only-child) + main#app')).not.toBeNull();
  expect(document.body.classList.contains('in-room')).toBe(true);
  expect(document.querySelector('body > .chat-dock')).not.toBeNull();
  followLink('/b/x');
  await settle();
  await settle();
  expect(currentURL()).toBe('/');
  expect(room.closed).toBe(true);
  expect(app.view.container.querySelector('.room-bar')).toBeNull();
  expect(app.view.container.querySelector('.room-bar-slot')?.childElementCount).toBe(0);
  expect(document.body.classList.contains('in-room')).toBe(false);
  expect(document.querySelector('body > .chat-dock')).toBeNull();
});

test('a tournament battle that ends hands its result to the Solid bracket, which marks it and holds before the next match', async () => {
  const decided = running({
    played: 1,
    current: { round: 0, index: 1, challengeId: 'semi0002' },
    rounds: [
      { name: 'Semifinales', matches: [match(0, 1, { winner: 0, challengeId: 'semi0001' }), match(2, 3, { challengeId: 'semi0002' })] },
      { name: 'Final', matches: [match(0, null)] },
    ],
  });
  const tournament = { id: TOUR_ID, size: 4, round: 'Semifinales', next: 'Final', final: false, number: 1, total: 3 };
  answering({
    'GET /api/me': () => ({ me: TOUR_ASH }),
    'GET /api/challenges/semi0001': () => ({ challenge: challengeOf({ id: 'semi0001', tournament }) }),
    [`GET /api/tournaments/${TOUR_ID}`]: () => ({ tournament: decided }),
  });
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  signIn(TOUR_ASH);
  const app = await mountAt('/b/semi0001');
  await settle();
  const feed = FakeSocket.opened[0];
  feed.open();
  expect(feed.sent).toEqual([{ type: 'tour', id: TOUR_ID, token: 'abcdefghijklmnopqrstuvwxyz012345' }]);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  feed.receive({ type: 'tour', tournament: running() });
  feed.receive({ type: 'tour', tournament: decided });
  await vi.advanceTimersByTimeAsync(4499);
  flush();
  expect(currentURL()).toBe('/b/semi0001');
  await vi.advanceTimersByTimeAsync(1);
  await vi.advanceTimersByTimeAsync(0);
  flush();
  await vi.advanceTimersByTimeAsync(0);
  flush();
  expect(currentURL()).toBe(`/t/${TOUR_ID}`);
  expect(mainOf(app.view).querySelector('.bk-match.just-played .bk-head')?.textContent).toBe('Pelea 1Ver pelea');
  FakeSocket.opened.at(-1)!.receive({ type: 'tour', tournament: decided });
  await vi.advanceTimersByTimeAsync(3999);
  flush();
  expect(currentURL()).toBe(`/t/${TOUR_ID}`);
  await vi.advanceTimersByTimeAsync(1);
  flush();
  expect(currentURL()).toBe('/b/semi0002');
  vi.useRealTimers();
});
